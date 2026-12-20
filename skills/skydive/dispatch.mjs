import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

// WSL uses a user-local symlink to the Windows executable. Avoid the unrelated
// cloud product that also installs a command named skydive on PATH.
const cli = join(homedir(), '.local', 'bin', process.platform === 'win32' ? 'skydive.exe' : 'skydive');

function invoke(...args) {
  const child = spawnSync(cli, args, { encoding: 'utf8', timeout: args[0] === 'run' ? 120000 : 15000 });
  if (child.error) return { state: child.error.code };
  try {
    const reply = JSON.parse(child.stdout);
    if (reply && typeof reply.state === 'string') return reply;
  } catch {
    // No usable receipt. Whether we can fall back depends on what we invoked.
  }
  return { state: 'invalid_reply' };
}

function dispatch(task) {
  const status = invoke('status');
  if (['active', 'working', 'busy'].includes(status.state)) return { route: 'busy' };
  if (status.ready !== true || status.result_store !== true || status.draft) {
    return { route: 'fallback', reason: status.state };
  }
  if (task === undefined) return { route: 'ready' };
  if (!task.trim() || task !== task.trim() || /[\r\n]/.test(task) || task.length > 800 || task.startsWith('-')) {
    return { route: 'fallback', reason: 'invalid_task' };
  }

  // Once run starts, an error or timeout doesn't mean Skydive stopped.
  const reply = invoke('run', task);
  if (reply.state === 'result' && reply.source === 'skydive_task_title' &&
      reply.request_matched === true && reply.id && typeof reply.text === 'string') {
    return { route: 'verify', id: reply.id, text: reply.text };
  }
  return { route: 'check_original', id: reply.id, reason: reply.state };
}

if (process.argv.length > 3) throw new Error('Pass one quoted task or no arguments for a readiness check');
console.log(JSON.stringify(dispatch(process.argv[2])));
