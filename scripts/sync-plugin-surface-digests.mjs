import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const skillsDir = process.env.HALO_PLUGIN_SKILLS_DIR
  || '/Users/sky/.config/magpie/library/plugins/halo-plugin-skills';
const scannerScript = path.join(skillsDir, 'skills/halo-theme-plugin-contract/scripts/scan-theme-stamps.py');
const surfacesPath = path.join(root, 'docs/plugin-surfaces.json');

function parseArgs(argv) {
  const opts = {
    mode: 'check',
    checkId: '',
    dryRun: false,
    includeUnrelated: false
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') opts.mode = 'check';
    else if (arg === '--apply') opts.mode = 'apply';
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--include-unrelated') opts.includeUnrelated = true;
    else if (arg === '--check-id') {
      opts.checkId = String(argv[i + 1] || '').trim();
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

function getChangedFiles() {
  const diff = execFileSync('git', ['diff', '--name-only', 'HEAD'], { cwd: root, encoding: 'utf8' });
  const untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  return new Set(
    `${diff}\n${untracked}`
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('templates/assets/'))
  );
}

function runScanner() {
  if (!fs.existsSync(scannerScript)) {
    throw new Error(`scan-theme-stamps.py not found: ${scannerScript} (set HALO_PLUGIN_SKILLS_DIR)`);
  }
  const stdout = execFileSync('python3', [scannerScript, '--theme-dir', root, '--require-mapping'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  });
  return JSON.parse(stdout);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.mode === 'apply' && !opts.checkId) {
    throw new Error('--apply requires --check-id <id> referencing an entry in docs/plugin-surfaces.json checks');
  }

  const changedFiles = getChangedFiles();
  const scan = runScanner();
  const surfaces = JSON.parse(fs.readFileSync(surfacesPath, 'utf8'));
  if (opts.mode === 'apply' && !Object.hasOwn(surfaces.checks || {}, opts.checkId)) {
    throw new Error(`check-id "${opts.checkId}" does not exist in docs/plugin-surfaces.json checks`);
  }

  const staleRows = (scan.matrix || []).filter((row) => row.mapping?.checkStatus === 'stale');
  const touchedStale = [];
  const unrelatedStale = [];
  for (const row of staleRows) {
    const files = row.mapping?.files || [];
    const hitFiles = files.filter((file) => changedFiles.has(file));
    const entry = {
      plugin: row.plugin,
      surface: row.surface,
      digest: row.mapping?.digest,
      hitFiles,
      files
    };
    if (hitFiles.length > 0) touchedStale.push(entry);
    else unrelatedStale.push(entry);
  }

  if (opts.mode === 'check') {
    console.log(JSON.stringify({
      ok: touchedStale.length === 0,
      changedFileCount: changedFiles.size,
      staleTotal: staleRows.length,
      touchedStale,
      unrelatedStale
    }, null, 2));
    if (touchedStale.length > 0) process.exitCode = 1;
    return;
  }

  const targets = opts.includeUnrelated ? [...touchedStale, ...unrelatedStale] : touchedStale;
  const targetMap = new Map(targets.map((entry) => [`${entry.plugin}\0${entry.surface}`, entry]));
  const updated = [];
  for (const binding of surfaces.bindings || []) {
    const key = `${binding.plugin}\0${binding.surface}`;
    const target = targetMap.get(key);
    if (!target) continue;
    const oldDigest = binding.checkedDigest;
    if (!opts.dryRun) {
      binding.checkedDigest = target.digest;
      binding.checks = Array.isArray(binding.checks) ? binding.checks : [];
      if (!binding.checks.includes(opts.checkId)) binding.checks.push(opts.checkId);
    }
    updated.push({
      plugin: binding.plugin,
      surface: binding.surface,
      oldDigest: String(oldDigest || '').slice(0, 8),
      newDigest: String(target.digest || '').slice(0, 8),
      hitFiles: target.hitFiles
    });
  }

  if (!opts.dryRun && updated.length > 0) {
    fs.writeFileSync(surfacesPath, `${JSON.stringify(surfaces, null, 2)}\n`, 'utf8');
  }

  console.log(JSON.stringify({
    ok: true,
    dryRun: opts.dryRun,
    checkId: opts.checkId,
    includeUnrelated: opts.includeUnrelated,
    updatedCount: updated.length,
    skippedUnrelatedCount: opts.includeUnrelated ? 0 : unrelatedStale.length,
    updated,
    skippedUnrelated: opts.includeUnrelated ? [] : unrelatedStale.map((e) => `${e.plugin}/${e.surface}`)
  }, null, 2));
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
