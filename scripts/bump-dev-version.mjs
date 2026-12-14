import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  'dry-run': { type: 'boolean' },
  preid: { type: 'string' }
} });

function nextVersion(version) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-zA-Z-]+)\.(0|[1-9]\d*))?$/.exec(version);
  if (!match) throw new Error(`Expected X.Y.Z or X.Y.Z-id.N, got ${version}`);
  const [, major, minor, patch, currentId, serial] = match;
  const id = values.preid ?? currentId ?? 'rc';
  if (!/^[\da-zA-Z-]+$/.test(id) || /^0\d+$/.test(id) || (currentId && id !== currentId))
    throw new Error('Invalid preid or unexpected change of prerelease identifier');
  return `${major}.${minor}.${patch}-${id}.${BigInt(serial ?? 0) + 1n}`;
}

const lock = '.bump-dev-version.lock';
function bump() {
  const pkg = readFileSync('package.json', 'utf8');
  const theme = readFileSync('theme.yaml', 'utf8');
  const { version } = JSON.parse(pkg);
  const spec = theme.match(/^spec:[ \t]*\r?\n(?:[ \t].*(?:\r?\n|$)|\r?\n)*/m);
  const fields = [...(spec?.[0] ?? '').matchAll(/^  version:[ \t]*(["']?)([^"'\s#]+)\1[ \t]*(?:#.*)?$/gm)];
  if (fields.length !== 1 || fields[0][2] !== version)
    throw new Error('package.json version and theme.yaml spec.version must match');
  const next = nextVersion(version);
  const updated = pkg.replace(/("version"\s*:\s*")[^"]+"/, `$1${next}"`);
  if (JSON.parse(updated).version !== next) throw new Error('Cannot update package.json version');
  const field = fields[0];
  const offset = spec.index + field.index + field[0].indexOf(version);
  const yaml = theme.slice(0, offset) + next + theme.slice(offset + version.length);
  if (!values['dry-run']) {
    // Stage both files on the same filesystem and restore the first if the second rename fails.
    writeFileSync(`${lock}/original`, pkg);
    writeFileSync(`${lock}/package.json`, updated);
    writeFileSync(`${lock}/theme.yaml`, yaml);
    renameSync(`${lock}/package.json`, 'package.json');
    try {
      renameSync(`${lock}/theme.yaml`, 'theme.yaml');
    } catch (error) {
      renameSync(`${lock}/original`, 'package.json');
      throw error;
    }
  }
  console.log(`${values['dry-run'] ? '[dry-run] ' : ''}${version} -> ${next}`);
}

if (values['dry-run']) {
  bump();
} else {
  mkdirSync(lock);
  try {
    bump();
  } finally {
    rmSync(lock, { recursive: true });
  }
}
