import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import test from 'node:test';

test('low resource mode serializes both pools and the nested Node test runner without losing suites', async (t) => {
  // A dry run must never print a real check's PASS banner or start a browser.
  t.mock.method(console, 'log', () => {});
  const env = { CI: process.env.CI, SKY_LOW_RESOURCE: process.env.SKY_LOW_RESOURCE, SKY_DISABLE_SHARED_BROWSER: process.env.SKY_DISABLE_SHARED_BROWSER };
  let active = 0;
  let peak = 0;
  const commands = [];
  const spawn = t.mock.method(childProcess, 'spawn', (_, args) => {
    commands.push(args);
    peak = Math.max(peak, ++active);
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() });
    setImmediate(() => {
      active--;
      child.emit('close', 0);
    });
    return child;
  });
  syncBuiltinESMExports();
  t.after(() => {
    spawn.mock.restore();
    syncBuiltinESMExports();
    for (const [name, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  process.env.SKY_DISABLE_SHARED_BROWSER = '1';
  async function schedule(mode) {
    commands.length = peak = 0;
    if (mode === undefined) delete process.env.SKY_LOW_RESOURCE;
    else process.env.SKY_LOW_RESOURCE = mode;
    await import(`./run-contracts-parallel.mjs?mode=${mode}&ci=${process.env.CI}`);
    assert.equal(active, 0);
    return commands.map(args => args.filter(arg => !arg.startsWith('--test-concurrency=')).join(' ')).sort();
  }
  delete process.env.CI;
  const normal = await schedule('0');
  assert.ok(peak > 1);
  assert.deepEqual(await schedule(), normal);
  assert.equal(peak, 1, 'local checks default to one task');
  process.env.CI = 'true';
  assert.deepEqual(await schedule(), normal);
  assert.ok(peak > 1, 'CI keeps concurrent scheduling');
  const serial = await schedule('1');
  assert.equal(peak, 1);
  assert.ok(commands.some(args => args.includes('--test-concurrency=1')));
  assert.deepEqual(serial, normal);
  const weather = commands.findIndex(args => args.includes('scripts/verify-weather-runtime.mjs'));
  const scrollbar = commands.findIndex(args => args.includes('scripts/verify-floating-scrollbar-handoff.mjs'));
  assert.ok(weather >= 0 && scrollbar > weather, 'the selectable browser engine must wait for Node-only scripts');
});
