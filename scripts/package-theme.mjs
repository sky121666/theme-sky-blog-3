import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseThemeIdentity } from './lib/theme-identity.mjs';

const root = process.cwd();

const FORBIDDEN_SEGMENTS = new Set([
  '.git',
  '.github',
  '.idea',
  '.agents',
  '.codex',
  '.superpowers',
  '.playwright-cli',
  '.playwright-mcp',
  'node_modules',
  'output',
  'screenshots',
  'design-qa.md',
  '.ds_store'
]);

const FORBIDDEN_PREFIXES = [
  'templates/assets/images/shop-demo',
  'docs',
  'scripts',
  'src',
  'dist',
  'ui-plugin/vite.config.ts'
];

const ESSENTIAL_DIRS = ['templates', 'ui-plugin/dist', 'i18n'];

const ESSENTIAL_ROOT_FILES = [
  'README.md',
  'LICENSE',
  'theme.yaml',
  'settings.yaml',
  'annotation-setting.yaml',
  'theme-setting.yaml',
  'screenshot.png',
  'screenshot.jpeg',
  'screenshot.jpg',
  'screenshot.webp'
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function isIgnoredEntry(relPath) {
  const normalized = relPath.split(path.sep).join('/');
  const folded = normalized.toLowerCase();
  if (FORBIDDEN_PREFIXES.some((prefix) => folded === prefix || folded.startsWith(`${prefix}/`))) {
    return true;
  }
  const segments = normalized.split('/').filter(Boolean);
  for (const segment of segments) {
    const lower = segment.toLowerCase();
    const isEnv = (lower === '.env' || lower.startsWith('.env.')) && segment !== '.env.example';
    if (isEnv || FORBIDDEN_SEGMENTS.has(lower) || /^theme-settings-.*\.png$/i.test(segment)) {
      return true;
    }
  }
  return false;
}

function collectFiles() {
  const files = [];

  const visit = (relPath) => {
    const normalized = relPath.split(path.sep).join('/');
    assert(!normalized.startsWith('/') && !normalized.split('/').includes('..'), `非法路径: ${normalized}`);
    if (isIgnoredEntry(normalized)) return;

    const absPath = path.join(root, normalized);
    const stat = fs.lstatSync(absPath);
    if (stat.isSymbolicLink()) {
      throw new Error(`发布包拒绝符号链接: ${normalized}`);
    }
    if (stat.isDirectory()) {
      for (const child of fs.readdirSync(absPath).sort()) {
        visit(`${normalized}/${child}`);
      }
    } else if (stat.isFile()) {
      files.push(normalized);
    }
  };

  for (const file of ESSENTIAL_ROOT_FILES) {
    if (fs.existsSync(path.join(root, file))) {
      visit(file);
    }
  }
  for (const dir of ESSENTIAL_DIRS) {
    if (fs.existsSync(path.join(root, dir))) {
      visit(dir);
    }
  }

  files.sort();
  return files;
}

function main() {
  const themeYamlPath = path.join(root, 'theme.yaml');
  assert(fs.existsSync(themeYamlPath), '缺少 theme.yaml');
  const packageJsonPath = path.join(root, 'package.json');
  assert(fs.existsSync(packageJsonPath), '缺少 package.json');

  const identity = parseThemeIdentity(fs.readFileSync(themeYamlPath, 'utf8'));
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  assert(
    packageJson.version === identity.version,
    `package.json 版本 ${packageJson.version} 与 theme.yaml 版本 ${identity.version} 不一致`
  );

  const files = collectFiles();
  assert(files.length > 0, '未收集到任何可打包的主题文件');

  const distDir = path.join(root, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  const zipFileName = `${identity.name}-${identity.version}.zip`;
  const zipFilePath = path.join(distDir, zipFileName);
  if (fs.existsSync(zipFilePath)) {
    fs.rmSync(zipFilePath);
  }

  const result = spawnSync('zip', ['-q', '-9', '-X', '-@', zipFilePath], {
    cwd: root,
    input: `${files.join('\n')}\n`,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  });
  if (result.error) {
    throw new Error(`无法执行 zip: ${result.error.message}`);
  }
  assert(result.status === 0, `zip 打包失败 (exit ${result.status}): ${(result.stderr || result.stdout || '').trim()}`);

  const sizeMb = (fs.statSync(zipFilePath).size / 1024 / 1024).toFixed(2);
  console.log(`Packaged successfully: ${path.relative(root, zipFilePath)}`);
  console.log(`Theme version: ${identity.version}`);
  console.log(`Entries: ${files.length}, Size: ${sizeMb} MB`);
}

try {
  main();
} catch (error) {
  console.error(`package-theme failed: ${error.message}`);
  process.exitCode = 1;
}
