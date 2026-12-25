import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const ROOT_GROUPS = [
  'verify:halo:228',
  'verify:commerce',
  'verify:audit-repairs',
  'verify:config-schema',
  'verify:v1-architecture',
  'verify:properties',
  'verify:experience',
  'verify:plugins:polish',
  'verify:build-identity',
  'verify:release-package:tests',
  'verify:startup',
  'verify:desktop-dock',
  'verify:mobile-focus',
  'verify:widget-data-fixes',
  'verify:theme-settings',
  'verify:settings-model',
  'verify:settings-assets',
  'verify:theme-config-client',
  'verify:swup-navigation',
  'verify:repair-contracts',
  'verify:core-page-regressions',
  'verify:auth-password-contract',
  'verify:plugin-inventory',
  'verify:douban-adaptation',
  'verify:docsme-toc',
  'verify:docsme-tables',
  'verify:docsme-links',
  'verify:photos-pagination',
  'verify:waterfall-lifecycle',
  'verify:steam-adaptation',
  'verify:links',
  'verify:plugin-runtime',
  'verify:plugin-shell-integration',
  'verify:comment-integration',
  'verify:plugin-contract-markers',
  'verify:reader-comment-anchor',
  'verify:framework-hardening'
];

const EXTRA_COMMANDS = [
  'node scripts/verify-weather-runtime.mjs',
  'node scripts/verify-theme-build-styles.test.mjs',
  'node scripts/verify-shell-bootstrap-contract.mjs',
  'node scripts/verify-window-lifecycle.mjs',
  'node scripts/verify-media-performance-contract.mjs',
  'node scripts/verify-lazy-comment-lifecycle.mjs',
  'node scripts/verify-shell-resource-lifecycle.mjs',
  'node --test scripts/verify-contract-scheduling.test.mjs',
  'node --test scripts/verify-plugin-history.test.mjs',
  'node scripts/verify-pnpm-supply-chain-policy.mjs',
  'node --test scripts/verify-pnpm-supply-chain-policy.test.mjs',
  'node scripts/verify-widgets-config-schema.mjs',
  'node scripts/verify-widget-bangumis.mjs',
  'node scripts/verify-widget-photos.mjs',
  'node scripts/verify-widget-steam.mjs',
  'node --test scripts/verify-ncm-and-plugin-parity.test.mjs',
  'node --test scripts/verify-conditional-plugin-navigation.test.mjs scripts/verify-seo-head-navigation.test.mjs',
  'node --test scripts/verify-liquid-glass-010.test.mjs',
  'node --test scripts/verify-motion-and-ncm-menubar.test.mjs',
  'node --test scripts/verify-opt-in-showcases.test.mjs',
  'node --test scripts/verify-halo-228-auth-and-acl.test.mjs',
  'node --test scripts/verify-rich-text-lazy-media.test.mjs',
  'node --test scripts/verify-vite-import-versioning.test.mjs'
];

function expandGroup(name, seen = new Set()) {
  if (seen.has(name)) return [];
  seen.add(name);
  const raw = pkg.scripts?.[name];
  if (!raw) throw new Error(`Missing package.json script: ${name}`);
  const out = [];
  for (const part of raw.split('&&').map((s) => s.trim()).filter(Boolean)) {
    const sub = part.match(/^pnpm run (\S+)$/);
    if (sub) out.push(...expandGroup(sub[1], seen));
    else out.push(part);
  }
  return out;
}

const commands = new Set([...ROOT_GROUPS.flatMap((g) => expandGroup(g)), ...EXTRA_COMMANDS]);
const pureTestFiles = new Set();
const standaloneTasks = [];

function usesPlaywright(fileRel) {
  const full = path.join(root, fileRel);
  return fs.existsSync(full) && /\b(?:from\s+|import\(\s*)['"]playwright['"]/.test(fs.readFileSync(full, 'utf8'));
}

for (const cmd of commands) {
  const testMatch = cmd.match(/^node --test (.+)$/);
  if (testMatch) {
    for (const file of testMatch[1].trim().split(/\s+/)) {
      if (usesPlaywright(file)) {
        standaloneTasks.push({ label: `node --test ${file}`, args: ['--test', file], heavy: true });
      } else {
        pureTestFiles.add(file);
      }
    }
  } else {
    const tokens = cmd.replace(/^node\s+/, '').trim().split(/\s+/);
    standaloneTasks.push({ label: cmd, args: tokens, heavy: usesPlaywright(tokens[0]) });
  }
}

const scriptCount = standaloneTasks.length;
const lowResource = process.env.SKY_LOW_RESOURCE === undefined
  ? !process.env.CI || process.env.CI === 'false'
  : process.env.SKY_LOW_RESOURCE === '1';
const cpuConcurrency = lowResource ? 1 : Math.max(4, Math.min(8, os.availableParallelism()));
if (pureTestFiles.size) {
  standaloneTasks.unshift({
    label: `node --test (${pureTestFiles.size} pure unit/property suites)`,
    args: ['--test', `--test-concurrency=${cpuConcurrency}`, ...pureTestFiles],
    heavy: false
  });
}

const lightTasks = standaloneTasks.filter((t) => !t.heavy);
const heavyTasks = standaloneTasks.filter((t) => t.heavy);
const preloadUrl = pathToFileURL(path.join(root, 'scripts/lib/shared-chromium-preload.mjs')).href;

let browserServer = null;
let sharedWsEndpoint = '';
async function runBrowserTasks() {
  if (heavyTasks.length > 1 && process.env.SKY_DISABLE_SHARED_BROWSER !== '1') {
    try {
      const { chromium } = await import('playwright');
      browserServer = await chromium.launchServer({ headless: true });
      sharedWsEndpoint = browserServer.wsEndpoint();
    } catch {
      sharedWsEndpoint = '';
    }
  }
  return runPool(heavyTasks, sharedWsEndpoint || lowResource ? cpuConcurrency : 4);
}

function runTask(task) {
  return new Promise((resolve) => {
    const start = performance.now();
    const args = task.heavy && sharedWsEndpoint ? ['--import', preloadUrl, ...task.args] : task.args;
    const env = task.heavy && sharedWsEndpoint
      ? { ...process.env, SKY_PW_WS_ENDPOINT: sharedWsEndpoint }
      : process.env;
    const child = spawn(process.execPath, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (code) => {
      resolve({ task, code: code ?? 1, stdout, stderr, ms: Math.round(performance.now() - start) });
    });
  });
}

async function runPool(tasks, limit) {
  const failures = [];
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (index < tasks.length) {
      const result = await runTask(tasks[index++]);
      if (result.code !== 0) {
        failures.push(result);
        return;
      }
    }
  });
  await Promise.all(workers);
  return failures;
}

const t0 = performance.now();
try {
  // Start Chromium only after the Node suites finish on resource-constrained machines.
  const light = runPool(lightTasks, cpuConcurrency);
  const [lightFailures, heavyFailures] = lowResource
    ? [await light, await runBrowserTasks()]
    : await Promise.all([light, runBrowserTasks()]);

  const failures = [...lightFailures, ...heavyFailures];
  if (failures.length > 0) {
    for (const f of failures) {
      console.error(`\n[FAIL] ${f.task.label} (${f.ms}ms, exit ${f.code})`);
      if (f.stdout) console.error(f.stdout.trim());
      if (f.stderr) console.error(f.stderr.trim());
    }
    process.exitCode = 1;
  } else {
    const mode = sharedWsEndpoint ? `shared Chromium (${cpuConcurrency} ${lowResource ? 'worker' : 'workers'})` : 'isolated Chromium';
    console.log(
      `[verify:contracts] PASS — ${pureTestFiles.size} test suites + ${scriptCount} contract scripts in ${Math.round(performance.now() - t0)}ms [${mode}${lowResource ? ', serial' : ''}]`
    );
  }
} finally {
  if (browserServer) {
    await browserServer.close().catch(() => {});
  }
}
