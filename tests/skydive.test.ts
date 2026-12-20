import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const dispatch = fileURLToPath(new URL("../skills/skydive/dispatch.mjs", import.meta.url));

test("Skydive falls back only before dispatch and never retries an uncertain task", { skip: process.platform === "win32" }, t => {
  const home = mkdtempSync(join(tmpdir(), "skydive-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const bin = join(home, ".local", "bin");
  mkdirSync(bin, { recursive: true });
  const task = "Read the label 'A & B'";
  const ready = { state: "idle", ready: true, result_store: true };
  const result = { state: "result", id: "ZK123456", text: "A & B", source: "skydive_task_title", request_matched: true };
  function run(status: object, reply: object = result, args = [task]) {
    const env = { ...process.env, HOME: home, STATUS: JSON.stringify(status), REPLY: JSON.stringify(reply) };
    return JSON.parse(execFileSync(process.execPath, [dispatch, ...args], { env, encoding: "utf8" }));
  }
  assert.equal(run(ready).route, "fallback");
  writeFileSync(join(bin, "skydive"), `#!/bin/sh
if [ "$1" = status ]; then echo "$STATUS"; exit; fi
printf '%s:%s\\n' "$1" "$2" >> "$HOME/calls"
echo "$REPLY"
`, { mode: 0o755 });
  assert.equal(run(ready, result, []).route, "ready");
  assert.equal(run({ state: "access_denied" }).route, "fallback");
  assert.equal(run({ ...ready, result_store: false }).route, "fallback");
  assert.deepEqual(run({ ...ready, draft: true }), { route: "busy", reason: "draft_present" });
  assert.equal(run({ state: "working" }).route, "busy");
  assert.equal(run(ready, result, ["--url"]).route, "fallback");
  assert.deepEqual(run(ready), { route: "verify", id: result.id, text: result.text });
  assert.equal(run(ready, { ...result, request_matched: false }).route, "check_original");
  assert.deepEqual(run(ready, { state: "timeout", id: result.id }), { route: "check_original", id: result.id, reason: "timeout" });
  assert.equal(readFileSync(join(home, "calls"), "utf8"), `run:${task}\n`.repeat(3));
});
