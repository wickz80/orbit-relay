import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DIRECTIONS, LEVELS, replay, start, step, timeMs } from '../public/engine.mjs';

function nextInput(game) {
  const queue = [[game.player, -1]];
  const seen = new Set([game.player]);
  for (const [cell, first] of queue) {
    if (game.remaining.has(cell)) return 9 + first;
    for (const [direction, [dx, dy]] of DIRECTIONS.entries()) {
      const next = cell + dx + dy * game.size;
      if (!game.open.has(next) || seen.has(next)) continue;
      seen.add(next);
      queue.push([next, first < 0 ? direction : first]);
    }
  }
  throw new Error('No reachable signal');
}

function completeRun(initialDelay = 0) {
  const game = start();
  let inputs = '';
  while (!game.done && !game.expired) {
    const command = game.ticks < initialDelay ? 0 : nextInput(game);
    step(game, command);
    inputs += command.toString(13);
  }
  assert.equal(game.index, LEVELS.length - 1);
  assert.equal(game.done, true);
  return { inputs, ms: timeMs(game) };
}

async function availablePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  return port;
}

test('a completed five-level run beats slower scores and survives a server restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'orbit-relay-test-'));
  const port = await availablePort();
  const origin = 'http://127.0.0.1:' + port;
  let processHandle;
  async function launch() {
    processHandle = spawn(process.execPath, ['server.mjs'], {
      env: { ...process.env, PORT: String(port), DATA_DIR: dir }, stdio: 'inherit',
    });
    for (let i = 0; i < 50; i++) {
      try {
        if ((await fetch(origin + '/healthz')).ok) return;
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    throw new Error('Server did not start');
  }
  async function stop() {
    if (!processHandle || processHandle.exitCode !== null) return;
    const stopped = once(processHandle, 'exit');
    processHandle.kill();
    await stopped;
  }
  const submit = inputs => fetch(origin + '/api/record', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ inputs }),
  });

  try {
    const fastest = completeRun();
    const slower = completeRun(40);
    assert.equal(replay(fastest.inputs), fastest.ms);
    assert.equal(replay(fastest.inputs + '0'), null);
    await launch();
    assert.equal((await (await fetch(origin + '/api/record')).json()).best, null);
    assert.equal((await submit('1234')).status, 422);
    assert.equal((await (await submit(slower.inputs)).json()).newRecord, true);
    const record = await (await submit(fastest.inputs)).json();
    assert.equal(record.newRecord, true);
    assert.equal(record.best.ms, fastest.ms);
    assert.equal((await (await submit(slower.inputs)).json()).newRecord, false);
    await stop();
    await launch();
    assert.deepEqual(await (await fetch(origin + '/api/record')).json(), { best: record.best });
  } finally {
    await stop();
    await rm(dir, { recursive: true, force: true });
  }
});
