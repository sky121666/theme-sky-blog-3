import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

function fixture(t, version, themeVersion = version) {
  const cwd = mkdtempSync(join(tmpdir(), 'sky-version-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const pkg = join(cwd, 'package.json');
  const yaml = join(cwd, 'theme.yaml');
  writeFileSync(pkg, JSON.stringify({ version }));
  writeFileSync(yaml, `metadata:\n  version: 42\nspec:\n  version: "${themeVersion}"\n`);
  return {
    run: (...args) => spawnSync(process.execPath, [join(import.meta.dirname, 'bump-dev-version.mjs'), ...args], { cwd, encoding: 'utf8' }),
    read: () => [readFileSync(pkg, 'utf8'), readFileSync(yaml, 'utf8')]
  };
}

for (const [from, to, ...args] of [
  ['1.0.0', '1.0.0-rc.1'],
  ['1.0.0-rc.1', '1.0.0-rc.2'],
  ['1.0.0-rc.9', '1.0.0-rc.10'],
  ['1.0.0', '1.0.0-beta.1', '--preid', 'beta'],
  ['1.0.0-beta.1', '1.0.0-beta.2']
]) {
  test(`${from} -> ${to}`, t => {
    const f = fixture(t, from);
    const result = f.run(...args);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(f.read(), [JSON.stringify({ version: to }), `metadata:\n  version: 42\nspec:\n  version: "${to}"\n`]);
  });
}

test('mismatch rejects both writes', t => {
  const f = fixture(t, '1.0.0', '1.0.1');
  const before = f.read();
  const result = f.run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /must match/);
  assert.deepEqual(f.read(), before);
});

test('dry run reports the bump without writing', t => {
  const f = fixture(t, '1.0.0');
  const before = f.read();
  const result = f.run('--dry-run');
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.includes('1.0.0 -> 1.0.0-rc.1'));
  assert.deepEqual(f.read(), before);
});
