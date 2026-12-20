import { homedir, release } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";

export default async function skydive(omp: ExtensionAPI) {
  if (process.platform === "linux" && !/microsoft/i.test(release())) return;
  // Sync can copy the extension or symlink it, so resolve the installed skill at runtime.
  const modulePath = join(homedir(), "agent-config", "skills", "skydive", "session.mjs");
  const { createSession } = await import(pathToFileURL(modulePath).href);
  let session = createSession();
  let owner: string | undefined;
  function reset() {
    session.close();
    session = createSession();
    owner = undefined;
  }
  omp.on("session_switch", reset);
  omp.on("session_shutdown", reset);
  omp.registerTool({
    name: "skydive_run",
    label: "Skydive",
    description: "Use the skydive skill first. Hand one authorized desktop task to ChatGPT Skydive. Never retry an uncertain submission.",
    loadMode: "essential",
    parameters: omp.zod.object({ task: omp.zod.string().min(1).max(800) }),
    async execute(_id, { task }, signal, _update, ctx) {
      const current = ctx.sessionManager.getSessionId();
      if (owner !== undefined && owner !== current) reset();
      owner = current;
      const result = await session.run(task, signal);
      return { content: [{ type: "text", text: JSON.stringify(result) }], details: result };
    },
  });
}
