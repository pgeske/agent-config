import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const handyPaste = join(repoRoot, "dotfiles", "handy", "bin", "handy-paste");

async function writeStub(dir: string, name: string, body: string) {
  const filePath = join(dir, name);
  await writeFile(filePath, `#!/usr/bin/env bash\nset -euo pipefail\n${body}\n`);
  await chmod(filePath, 0o755);
}

async function setupHarness(options: { tmuxPanes?: string; hsExitCode?: number } = {}) {
  const root = await mkdtemp(join(tmpdir(), "agent-config-handy-paste-"));
  const binDir = join(root, "bin");
  const logFile = join(root, "calls.log");
  const clipboardFile = join(root, "clipboard.txt");
  const bufferFile = join(root, "tmux-buffer.txt");
  const panesFile = join(root, "tmux-panes.txt");
  const modeFile = join(root, "state", "mode");

  await mkdir(binDir, { recursive: true });
  await mkdir(dirname(modeFile), { recursive: true });
  await writeFile(panesFile, options.tmuxPanes ?? "");

  await writeStub(
    binDir,
    "tmux",
    `
printf 'tmux:%s\\n' "$*" >> ${JSON.stringify(logFile)}
if [[ "$*" == *"list-panes"* ]]; then
  cat ${JSON.stringify(panesFile)}
  exit 0
fi
if [[ "$*" == *"load-buffer"* ]]; then
  cat > ${JSON.stringify(bufferFile)}
  exit 0
fi
exit 0
`,
  );

  await writeStub(
    binDir,
    "pbcopy",
    `
printf 'pbcopy\\n' >> ${JSON.stringify(logFile)}
cat > ${JSON.stringify(clipboardFile)}
`,
  );

  await writeStub(
    binDir,
    "hs",
    `
printf 'hs:%s\\n' "$*" >> ${JSON.stringify(logFile)}
exit ${options.hsExitCode ?? 0}
`,
  );

  await writeStub(
    binDir,
    "osascript",
    `
printf 'osascript:%s\\n' "$*" >> ${JSON.stringify(logFile)}
`,
  );

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${binDir}:/usr/bin:/bin`,
    HANDY_PASTE_MODE_FILE: modeFile,
    HANDY_PASTE_ENTER_DELAY: "0",
    HANDY_PASTE_CLIPBOARD_DELAY: "0",
  };

  async function run(text: string) {
    // Run via PATH starting with binDir; override PATH inside script by placing stubs first.
    await execFileAsync("bash", [handyPaste, text], {
      env: { ...env, PATH: `${binDir}:/usr/bin:/bin` },
    });
  }

  async function readLog(): Promise<string[]> {
    try {
      const content = await readFile(logFile, "utf8");
      return content.trim().split("\n").filter(Boolean);
    } catch {
      return [];
    }
  }

  return {
    root,
    modeFile,
    clipboardFile,
    bufferFile,
    run,
    readLog,
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}

test("default mode pastes into the active attached Relay omp pane and presses Enter", async () => {
  const panes = [
    "1\t0\t1\t0\t%10\tomp",
    "1\t1\t1\t0\t%11\tomp",
    "0\t1\t1\t0\t%12\tomp",
  ].join("\n") + "\n";

  const h = await setupHarness({ tmuxPanes: panes });
  try {
    await h.run("hello from dictation");

    assert.equal(await readFile(h.bufferFile, "utf8"), "hello from dictation");
    const calls = await h.readLog();
    assert.ok(calls.some((line) => line.includes("paste-buffer -p -d -b handy-dictation-") && line.endsWith("-t %11")));
    assert.ok(calls.some((line) => line === "tmux:-L relay send-keys -t %11 Enter"));
    assert.ok(!calls.some((line) => line.startsWith("pbcopy")));
  } finally {
    await h.cleanup();
  }
});

test("relay mode exits tmux copy-mode before pasting and handles sibling omp pane in active window", async () => {
  const panes = [
    "1\t1\t1\t0\t%20\tzsh",
    "1\t1\t0\t1\t%21\tomp",
  ].join("\n") + "\n";

  const h = await setupHarness({ tmuxPanes: panes });
  try {
    await h.run("fix the build");

    const calls = await h.readLog();
    const cancelIdx = calls.findIndex((line) => line === "tmux:-L relay send-keys -X -t %21 cancel");
    const pasteIdx = calls.findIndex((line) => line.includes("paste-buffer") && line.endsWith("-t %21"));
    const enterIdx = calls.findIndex((line) => line === "tmux:-L relay send-keys -t %21 Enter");
    assert.ok(cancelIdx >= 0, "should exit copy-mode first");
    assert.ok(pasteIdx > cancelIdx, "should paste after exiting copy-mode");
    assert.ok(enterIdx > pasteIdx, "should press Enter after pasting");
  } finally {
    await h.cleanup();
  }
});

test("cursor mode consumes the mode file, pastes without Enter, and resets to relay mode next run", async () => {
  const panes = "1\t1\t1\t0\t%11\tomp\n";
  const h = await setupHarness({ tmuxPanes: panes });
  try {
    await writeFile(h.modeFile, "cursor\n");
    await h.run("paste at cursor only");

    assert.equal(await readFile(h.clipboardFile, "utf8"), "paste at cursor only");
    const firstCalls = await h.readLog();
    assert.ok(firstCalls.includes("pbcopy"));
    assert.ok(firstCalls.some((line) => line.startsWith("hs:-c hs.eventtap.keyStroke")));
    assert.ok(!firstCalls.some((line) => line.startsWith("tmux:")));

    // Next invocation must automatically return to relay mode.
    await h.run("back to relay");
    assert.equal(await readFile(h.bufferFile, "utf8"), "back to relay");
    const allCalls = await h.readLog();
    assert.ok(allCalls.some((line) => line === "tmux:-L relay send-keys -t %11 Enter"));
  } finally {
    await h.cleanup();
  }
});

test("cursor mode falls back to osascript when Hammerspoon CLI is unavailable", async () => {
  const h = await setupHarness({ hsExitCode: 1 });
  try {
    await writeFile(h.modeFile, "cursor\n");
    await h.run("fallback paste");

    const calls = await h.readLog();
    assert.ok(calls.some((line) => line.startsWith("osascript:")));
  } finally {
    await h.cleanup();
  }
});

test("falls back to cursor paste without Enter when no active Relay omp pane exists", async () => {
  const panes = "1\t1\t1\t0\t%30\tzsh\n";
  const h = await setupHarness({ tmuxPanes: panes });
  try {
    await h.run("no omp running");

    assert.equal(await readFile(h.clipboardFile, "utf8"), "no omp running");
    const calls = await h.readLog();
    assert.ok(calls.includes("pbcopy"));
    assert.ok(!calls.some((line) => line.includes("Enter")));
  } finally {
    await h.cleanup();
  }
});

test("empty or whitespace-only transcripts are ignored without sending Enter", async () => {
  const panes = "1\t1\t1\t0\t%11\tomp\n";
  const h = await setupHarness({ tmuxPanes: panes });
  try {
    await h.run("   \n\t  ");
    assert.deepEqual(await h.readLog(), []);
  } finally {
    await h.cleanup();
  }
});
