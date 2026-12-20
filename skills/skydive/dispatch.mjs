import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

// WSL uses a user-local symlink to the Windows executable. Avoid the unrelated
// cloud product that also installs a command named skydive on PATH.
const cli = join(homedir(), '.local', 'bin', process.platform === 'win32' ? 'skydive-omp.exe' : 'skydive');

function invoke(...args) {
  return new Promise(resolve => {
    const timeout = args[0] === 'run' ? 120000 : 15000;
    execFile(cli, args, { timeout, windowsHide: true }, (error, stdout) => {
      // The CLI also returns structured JSON with nonzero exit codes.
      try {
        const reply = JSON.parse(stdout);
        if (typeof reply?.state === 'string') return resolve(reply);
      } catch {
        // No usable receipt. Whether we can fall back depends on what we invoked.
      }
      resolve({ state: error?.code || 'invalid_reply' });
    });
  });
}

export async function dispatch(task, windowsHelper, signal) {
  if (task !== undefined && (typeof task !== 'string' || !task.trim() || task !== task.trim() ||
      /[\p{Cc}\u2028\u2029]/u.test(task) || task.length > 800 || task.startsWith('-'))) {
    return { route: 'fallback', reason: 'invalid_task' };
  }
  let call = invoke;
  let status = await invoke('status');
  if (signal?.aborted) return { route: 'fallback', reason: 'cancelled' };
  if (task !== undefined && windowsHelper && status.state === 'access_denied' &&
      status.result_store === true && status.ui_access === true && !status.draft) {
    call = windowsHelper;
    status = await call('status');
  }
  if (['active', 'working', 'busy'].includes(status.state)) return { route: 'busy' };
  if (status.draft) return { route: 'busy', reason: 'draft_present' };
  if (status.ready !== true || status.result_store !== true) {
    return { route: 'fallback', reason: status.state };
  }
  if (task === undefined) return { route: 'ready' };
  if (signal?.aborted) return { route: 'fallback', reason: 'cancelled' };

  // Once run starts, an error or timeout doesn't mean Skydive stopped.
  const reply = await call('run', task);
  // No key was posted. A focus change or user draft is a handoff, not
  // permission to compete for the keyboard with a different driver.
  if (reply.state === 'not_sent') {
    if (reply.draft) return { route: 'busy', reason: 'draft_present', stoppedAt: reply.reason, id: reply.id };
    return { route: 'busy', reason: reply.reason, id: reply.id };
  }
  if (reply.state === 'result' && reply.source === 'skydive_task_title' &&
      reply.request_matched === true && reply.id && typeof reply.text === 'string') {
    return { route: 'verify', id: reply.id, text: reply.text };
  }
  return { route: 'check_original', id: reply.id, reason: reply.draft ? 'draft_present' : reply.state };
}

if (import.meta.main) {
  if (process.argv.length > 3) throw new Error('Pass one quoted task or no arguments for a readiness check');
  console.log(JSON.stringify(await dispatch(process.argv[2])));
}
