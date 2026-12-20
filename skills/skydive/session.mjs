import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { dispatch } from './dispatch.mjs';

const idleMs = 15 * 60_000;

function launch() {
  const powershell = process.platform === 'win32'
    ? 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
    : '/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe';
  const script = readFileSync(new URL('./windows.ps1', import.meta.url), 'utf8');
  return spawn(powershell, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
}

// Each extension instance owns its child by private stdio, not a reusable
// session name, localhost port or on-disk token. Closing stdin releases it.
export function createSession(start = launch, lifetime = idleMs) {
  let child, lines, timer, active;

  function close() {
    clearTimeout(timer);
    active?.abort();
    child?.stdin.end();
    child = lines = undefined;
  }

  async function receive(timeout) {
    const stream = lines;
    let deadline;
    try {
      const line = await Promise.race([
        stream.next(),
        new Promise((_, reject) => { deadline = setTimeout(() => reject(new Error('timeout')), timeout); }),
      ]);
      if (line.done || stream !== lines) throw new Error('disconnected');
      const reply = JSON.parse(line.value);
      if (!reply?.state) throw new Error('missing state');
      return reply;
    } finally { clearTimeout(deadline); }
  }

  async function invoke(command, task) {
    try {
      if (!child) {
        // Never start a new helper between the preflight and the actual task.
        if (command !== 'status') return { state: 'disconnected' };
        child = start();
        const current = child;
        const disconnected = () => { if (child === current) close(); };
        child.once('error', disconnected);
        child.stdin.on('error', disconnected);
        child.once('exit', disconnected);
        lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
        const hello = await receive(135_000);
        if (hello.state !== 'connected') { close(); return hello; }
      }
      const request = command === 'status' ? 'status' : `run ${Buffer.from(task).toString('base64')}`;
      child.stdin.write(request + '\n');
      const reply = await receive(command === 'status' ? 15_000 : 120_000);
      // A failed focus check can leave the prompt typed but not submitted.
      // Inspect only; never send Enter or replay a task to recover a receipt.
      if (command === 'run' && ['not_sent', 'unconfirmed'].includes(reply.state) && child && !active.signal.aborted) {
        child.stdin.write('status\n');
        const status = await receive(15_000).catch(() => {
          close();
          return null;
        });
        if (status?.draft) reply.draft = true;
      }
      if (reply.state === 'helper_unavailable') close();
      return reply;
    } catch {
      close();
      return { state: 'helper_unavailable' };
    }
  }

  async function run(task, signal) {
    if (active) return { route: 'busy' };
    if (signal?.aborted) return { route: 'fallback', reason: 'cancelled' };
    active = new AbortController();
    clearTimeout(timer);
    signal?.addEventListener('abort', close, { once: true });
    try {
      return await dispatch(task, invoke, active.signal);
    } finally {
      signal?.removeEventListener('abort', close);
      active = undefined;
      if (child) timer = setTimeout(close, lifetime).unref();
    }
  }
  return { run, close };
}
