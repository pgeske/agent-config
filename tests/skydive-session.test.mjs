import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';

// Resolve the CLI inside an isolated home; never contact a real desktop or UAC.
const home = mkdtempSync(join(tmpdir(), 'skydive-session-'));
process.env.HOME = home;
process.env.USERPROFILE = home;
const { createSession } = await import('../skills/skydive/session.mjs');
const bin = join(home, '.local', 'bin');
mkdirSync(bin, { recursive: true });
writeFileSync(join(bin, 'skydive'), `#!/bin/sh
echo '{"state":"access_denied","result_store":true,"ui_access":true}'
`, { mode: 0o755 });

function fakeHelper(mode = 'ready') {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.tasks = [];
  const reply = data => child.stdout.write(JSON.stringify(data) + '\n');
  reply({ state: mode === 'denied' ? 'helper_unavailable' : 'connected' });
  child.stdin.on('data', line => {
    if (line.toString() === 'status\n') {
      if (mode === 'busy') reply({ state: 'active', ready: false });
      else if (['draft', 'changed'].includes(mode) && child.tasks.length) reply({ state: 'idle', draft: true, ready: false });
      else reply({ state: 'idle', ready: true, result_store: true });
      return;
    }
    const task = Buffer.from(line.toString().slice(4), 'base64').toString();
    child.tasks.push(task);
    if (mode === 'disconnect') child.stdout.end();
    else if (mode === 'draft') reply({ state: 'unconfirmed', id: 'ZK123456' });
    else if (mode === 'changed') reply({ state: 'not_sent', reason: 'focus_lost', id: 'ZK123456' });
    else if (mode === 'blocked') reply({ state: 'not_sent', reason: 'keyboard_unavailable', id: 'ZK123456' });
    else reply({ state: 'result', id: 'ZK123456', request_matched: true, source: 'skydive_task_title', text: task });
  });
  child.stdin.on('finish', () => child.stdout.end());
  return child;
}

test('each OMP session owns one helper until close or idle expiry', { skip: process.platform === 'win32', timeout: 5000 }, async () => {
  const children = [];
  function start() {
    const child = fakeHelper();
    children.push(child);
    return child;
  }
  const first = createSession(start);
  const second = createSession(start, 50);
  const task = `Read the label "A & B"; $HOME`;
  const running = first.run(task);
  assert.equal((await first.run('concurrent')).route, 'busy');
  assert.equal((await running).text, task);
  assert.equal((await first.run('again')).route, 'verify');
  assert.equal(children.length, 1);
  assert.deepEqual(children[0].tasks, [task, 'again']);
  await second.run('other');
  assert.equal(children.length, 2);
  first.close();
  assert.ok(children[0].stdin.writableEnded);
  assert.ok(!children[1].stdin.writableEnded);
  const deadline = setTimeout(() => assert.fail('idle helper did not close'), 2000);
  await once(children[1].stdin, 'finish');
  clearTimeout(deadline);
  await second.run('after idle');
  assert.equal(children.length, 3);
  second.close();
});

test('only fall back before sending; never replay on lost receipt', { skip: process.platform === 'win32' }, async () => {
  const denied = fakeHelper('denied');
  const session = createSession(() => denied);
  assert.equal((await session.run('cancel', AbortSignal.abort())).reason, 'cancelled');
  assert.equal((await session.run('test')).route, 'fallback');
  assert.deepEqual(denied.tasks, []);
  const busy = fakeHelper('busy');
  const occupied = createSession(() => busy);
  assert.equal((await occupied.run('test')).route, 'busy');
  assert.deepEqual(busy.tasks, []);
  occupied.close();
  const lost = fakeHelper('disconnect');
  assert.equal((await createSession(() => lost).run('test')).route, 'check_original');
  assert.deepEqual(lost.tasks, ['test']);
});

test('a stranded draft keeps the original ticket and blocks the next task', { skip: process.platform === 'win32' }, async () => {
  const helper = fakeHelper('draft');
  const session = createSession(() => helper);
  assert.deepEqual(await session.run('first'), { route: 'check_original', id: 'ZK123456', reason: 'draft_present' });
  assert.deepEqual(await session.run('second'), { route: 'busy', reason: 'draft_present' });
  assert.deepEqual(helper.tasks, ['first']);
  session.close();
});

test('a failed keyboard check never switches drivers or repeats input', { skip: process.platform === 'win32' }, async () => {
  for (const mode of ['blocked', 'changed']) {
    const helper = fakeHelper(mode);
    const session = createSession(() => helper);
    const reason = mode === 'changed' ? { reason: 'draft_present', stoppedAt: 'focus_lost' } : { reason: 'keyboard_unavailable' };
    assert.deepEqual(await session.run('one'), { route: 'busy', id: 'ZK123456', ...reason });
    assert.deepEqual(helper.tasks, ['one']);
    session.close();
  }
});

test.after(() => rmSync(home, { recursive: true, force: true }));
