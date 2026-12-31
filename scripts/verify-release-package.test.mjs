import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { computeBuildRevision } from './lib/build-identity.mjs';
const repo = path.resolve(import.meta.dirname, '..');
const scripts = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).scripts;
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-release-package-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (name, content) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), content);
  };
  const run = (command, args) => spawnSync(command, args, {
    cwd: root, encoding: 'utf8',
    env: { ...process.env, RELEASE_TAG: '', PATH: `${path.join(repo, 'node_modules/.bin')}${path.delimiter}${process.env.PATH}` }
  });
  write('package.json', JSON.stringify({ version: '1.2.3', type: 'module', scripts: { package: scripts.package } }));
  write('theme.yaml', 'apiVersion: theme.halo.run/v1alpha1\nkind: Theme\nmetadata:\n  name: theme-package-fixture\nspec:\n  version: 1.2.3\n');
  write('settings.yaml', 'kind: Setting\n');
  write('annotation-setting.yaml', 'kind: AnnotationSetting\n');
  write('LICENSE', 'fixture license\n');
  write('THIRD_PARTY_NOTICES.md', 'fixture notices\n');
  write('templates/assets/licenses/THIRD_PARTY_NOTICES.md', 'fixture notices\n');
  write('templates/layout.html', '<main>fixture</main>\n');
  write('templates/index.html', '<main>home</main>\n');
  write('templates/assets/js/shell-core/index.js', 'export const shell = 1;\n');
  write('templates/assets/js/chunks/shared.js', 'export const shared = 1;\n');
  write('templates/assets/css/shell-core/index.css', 'body { color: black; }\n');
  write('templates/assets/images/runtime.png', 'fixture runtime bytes');
  write('ui-plugin/dist/ui-plugin.json', '{"format":"esm","entry":"./main.fixture.js"}\n');
  write('ui-plugin/dist/main.fixture.js', 'export default { components: {} };\n');
  write('ui-plugin/vite.config.ts', 'export default {};\n');
  write('src/app.js', 'export const source = 1;\n');
  for (const name of ['lib/build-identity.mjs', 'lib/theme-identity.mjs', 'verify-current-build.mjs', 'package-theme.mjs', 'finalize-theme-package.mjs', 'verify-release-package.mjs']) {
    write(`scripts/${name}`, fs.readFileSync(path.join(repo, 'scripts', name)));
  }
  const revision = computeBuildRevision(root);
  write('templates/assets/asset-manifest.json', JSON.stringify({
    __meta: { version: '1.2.3', revision, query: `v=1.2.3&r=${revision}` },
    'shell-core': { js: ['/themes/theme-package-fixture/assets/js/shell-core/index.js'], css: ['/themes/theme-package-fixture/assets/css/shell-core/index.css'] }
  }));
  const zip = path.join(root, 'dist/theme-package-fixture-1.2.3.zip');
  const pack = () => run(process.env.SHELL || '/bin/sh', ['-c', scripts.package]);
  const verify = () => run(process.execPath, ['scripts/verify-release-package.mjs', zip]);
  const updateZip = (entry) => run('zip', ['-q', '-X', zip, entry]);
  return { root, zip, write, run, pack, verify, updateZip };
}
function passed(result) { assert.equal(result.status, 0, result.stderr || result.stdout || result.error?.message); }
test('packages current runtime files and excludes development materials', (t) => {
  const f = fixture(t);
  f.write('docs/demo.png', 'development image');
  f.write('scripts/fixtures/images/test.png', 'test image');
  f.write('templates/assets/images/shop-demo/old.png', 'legacy development image');
  passed(f.pack());
  const listing = f.run('unzip', ['-Z1', f.zip]);
  passed(listing);
  assert.match(listing.stdout, /templates\/assets\/images\/runtime\.png/);
  assert.match(listing.stdout, /ui-plugin\/dist\/ui-plugin\.json/);
  assert.doesNotMatch(listing.stdout, /(?:^docs\/|^scripts\/|^src\/|^ui-plugin\/vite\.config\.ts$|\/shop-demo\/)/m);
  passed(f.verify());
});
test('rejects stale source before overwriting an existing package', (t) => {
  const f = fixture(t);
  passed(f.pack());
  const previous = fs.readFileSync(f.zip);
  f.write('src/app.js', 'export const source = 2;\n');
  const result = f.pack();
  assert.notEqual(result.status, 0, 'stale source must not be packaged');
  assert.match(result.stderr + result.stdout, /stale/i);
  assert.deepEqual(fs.readFileSync(f.zip), previous, 'failed preflight preserves the previous package');
});
test('finalizer independently rejects source changes made after packaging', (t) => {
  const f = fixture(t);
  passed(f.pack());
  const previous = fs.readFileSync(f.zip);
  f.write('src/app.js', 'export const source = 2;\n');
  const result = f.run(process.execPath, ['scripts/finalize-theme-package.mjs']);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /stale/i);
  assert.deepEqual(fs.readFileSync(f.zip), previous);
});
// Every corruption case starts from identical, verified ZIP bytes in its own temp directory.
let cleanZip;
function mutationFixture(t) {
  const f = fixture(t);
  if (!cleanZip) {
    passed(f.pack());
    cleanZip = fs.readFileSync(f.zip);
  } else {
    fs.mkdirSync(path.dirname(f.zip), { recursive: true });
    fs.writeFileSync(f.zip, cleanZip, { flag: 'wx' });
  }
  return f;
}
test('rejects leftover runtime files absent from the current workspace', async (t) => {
  for (const entry of ['templates/assets/js/chunks/obsolete.js', 'theme-setting.yaml']) {
    await t.test(entry, (t) => {
      const f = mutationFixture(t);
      f.write(entry, 'obsolete bytes');
      passed(f.updateZip(entry));
      fs.unlinkSync(path.join(f.root, entry));
      const result = f.verify();
      assert.notEqual(result.status, 0, `an extra runtime file ${entry} must fail`);
      assert.ok((result.stderr + result.stdout).includes(entry));
    });
  }
});
test('rejects packages missing runtime entries', async (t) => {
  for (const entry of ['settings.yaml', 'annotation-setting.yaml', 'templates/index.html', 'templates/assets/asset-manifest.json', 'templates/assets/js/shell-core/index.js', 'templates/assets/js/chunks/shared.js', 'templates/assets/css/shell-core/index.css']) {
    await t.test(entry, (t) => {
      const f = mutationFixture(t);
      passed(f.run('zip', ['-q', '-d', f.zip, entry]));
      const result = f.verify();
      assert.notEqual(result.status, 0, `missing ${entry} must fail`);
      assert.ok((result.stderr + result.stdout).includes(entry));
    });
  }
});
test('rejects old or altered runtime bytes even when the version is unchanged', async (t) => {
  for (const entry of ['settings.yaml', 'templates/assets/asset-manifest.json', 'templates/assets/js/shell-core/index.js', 'templates/assets/js/chunks/shared.js', 'templates/assets/css/shell-core/index.css', 'templates/assets/images/runtime.png']) {
    await t.test(entry, (t) => {
      const f = mutationFixture(t);
      const original = fs.readFileSync(path.join(f.root, entry));
      f.write(entry, 'different package bytes');
      passed(f.updateZip(entry));
      f.write(entry, original);
      const result = f.verify();
      assert.notEqual(result.status, 0, `changed ${entry} must fail`);
      assert.ok((result.stderr + result.stdout).includes(entry));
    });
  }
});
test('rejects development assets injected after packaging', async (t) => {
  for (const entry of ['docs/demo.png', 'scripts/fixtures/images/test.png', 'templates/assets/images/shop-demo/old.png', 'src/console/settings.ts', 'ui-plugin/vite.config.ts']) {
    await t.test(entry, (t) => {
      const f = mutationFixture(t);
      f.write(entry, 'development image');
      passed(f.updateZip(entry));
      const result = f.verify();
      assert.notEqual(result.status, 0, `development asset ${entry} must fail`);
      assert.ok((result.stderr + result.stdout).includes(entry));
    });
  }
});
test('matches each file even when adjacent files have the same combined bytes', (t) => {
  const f = mutationFixture(t);
  const first = 'templates/part one.txt', second = 'templates/part two.txt';
  f.write(first, 'abc');
  f.write(second, 'de');
  passed(f.updateZip(first));
  passed(f.updateZip(second));
  passed(f.verify());
  f.write(first, 'ab');
  f.write(second, 'cde');
  const result = f.verify();
  assert.notEqual(result.status, 0);
  assert.ok(result.stderr.includes(first));
});
test('checks equal-length binary changes after an empty file', (t) => {
  const f = mutationFixture(t);
  const empty = 'templates/empty.txt', image = 'templates/assets/images/binary.png';
  f.write(empty, '');
  f.write(image, Buffer.from([0, 255, 13, 10]));
  passed(f.updateZip(empty));
  passed(f.updateZip(image));
  passed(f.verify());
  f.write(image, Buffer.from([0, 254, 13, 10]));
  const result = f.verify();
  assert.notEqual(result.status, 0);
  assert.ok(result.stderr.includes(image));
});

const privateEntries = [
  '.env', '.env.production', '.env.yaml', '.codex/config.toml', '.superpowers/state.json',
  '.playwright-cli/log', '.playwright-mcp/log', 'output/report.json', 'screenshots/debug.png',
  'design-qa.md', 'theme-settings-preview.png'
];
test('CLI excludes local materials even inside essential paths', (t) => {
  const f = fixture(t);
  for (const entry of privateEntries) {
    f.write(entry, 'local fixture');
    f.write('i18n/' + entry, 'local fixture');
  }
  passed(f.pack());
  const listing = f.run('unzip', ['-Z1', f.zip]);
  passed(listing);
  for (const entry of privateEntries) assert.ok(!listing.stdout.includes(entry), entry);
});
test('rejects private paths injected after packaging', async (t) => {
  for (const entry of [...privateEntries, 'i18n/.ENV.staging', 'i18n/.CODEX/config.toml']) {
    await t.test(entry, (t) => {
      const f = mutationFixture(t);
      f.write(entry, 'local fixture');
      passed(f.updateZip(entry));
      const result = f.verify();
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /禁止路径/);
    });
  }
});
test('rejects sensitive text in extra ZIP entries without echoing the match', async (t) => {
  const samples = {
    mac: ['', 'Users', 'alice', ''].join('/'),
    linux: ['', 'home', 'fixture', ''].join('/'),
    windows: ['C:', 'Users', 'fixture'].join('\\'),
    lan: [192, 168, 1, 10].join('.'),
    private10: [10, 0, 0, 1].join('.'),
    private16: [172, 16, 0, 1].join('.'),
    private31: [172, 31, 0, 1].join('.'),
    key: ['-----BEGIN', 'RSA', 'PRIVATE KEY-----'].join(' '),
    pat: 'ghp' + '_fixture',
    github: 'github' + '_pat_fixture',
    api: 'sk-' + 'a'.repeat(20),
    halo: 'FIVEEE_PAT' + '=fixture'
  };
  for (const [name, sample] of Object.entries(samples)) {
    await t.test(name, (t) => {
      const f = mutationFixture(t);
      f.write('extra.txt', 'prefix\n' + sample);
      passed(f.updateZip('extra.txt'));
      const result = f.verify();
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /敏感信息.*extra\.txt/);
      assert.ok(!result.stderr.includes(sample));
    });
  }
});
test('allows a clean example env and addresses outside the private ranges', (t) => {
  const f = mutationFixture(t);
  f.write('.env.example', 'FIVEEE_PAT' + '=\n# 172.15.0.1 172.32.0.1\n# /apis/api.console.halo.run/v1alpha1/users/-\n');
  passed(f.updateZip('.env.example'));
  passed(f.verify());
});
