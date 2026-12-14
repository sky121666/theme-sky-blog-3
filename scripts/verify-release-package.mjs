import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const root = process.cwd();
const forbiddenSegments = new Set([
  '.git', '.agents', 'node_modules', '.codex', '.superpowers', '.playwright-cli',
  '.playwright-mcp', 'output', 'screenshots', 'design-qa.md'
]);
const developmentOnlyPrefixes = ['templates/assets/images/shop-demo', 'docs', 'scripts', 'src', 'ui-plugin/vite.config.ts'];
const runtimeConfigFiles = ['theme.yaml', 'settings.yaml', 'annotation-setting.yaml', 'theme-setting.yaml'];
const requiredEntries = ['LICENSE', 'THIRD_PARTY_NOTICES.md', 'theme.yaml', 'settings.yaml', 'annotation-setting.yaml',
  'templates/layout.html', 'templates/assets/asset-manifest.json', 'templates/assets/licenses/THIRD_PARTY_NOTICES.md', 'ui-plugin/dist/ui-plugin.json'];
function assert(condition, message) {
  if (!condition)
    throw new Error(message);
}
function parseYamlScalar(value) {
  const input = value.trim();
  if (input.startsWith('"')) {
    try {
      return JSON.parse(input);
    }
    catch {
      throw new Error(`无法解析 theme.yaml 字符串: ${input}`);
    }
  }
  if (input.startsWith("'") && input.endsWith("'")) {
    return input.slice(1, -1).replace(/''/g, "'");
  }
  return input.replace(/\s+#.*$/, '').trim();
}
function readThemeIdentity(yaml) {
  let section = '';
  let name = '';
  let version = '';
  for (const line of yaml.split(/\r?\n/)) {
    const topLevel = line.match(/^([A-Za-z][A-Za-z0-9_-]*):(?:\s|$)/);
    if (topLevel) {
      section = topLevel[1];
      continue;
    }
    const field = line.match(/^\s+([A-Za-z][A-Za-z0-9_-]*):\s*(.+?)\s*$/);
    if (!field)
      continue;
    if (section === 'metadata' && field[1] === 'name')
      name = parseYamlScalar(field[2]);
    if (section === 'spec' && field[1] === 'version')
      version = parseYamlScalar(field[2]);
  }
  assert(name, 'theme.yaml 缺少 metadata.name');
  assert(version, 'theme.yaml 缺少 spec.version');
  return { name, version };
}
const maxBuffer = 64 * 1024 * 1024;
function runUnzip(args, encoding = 'utf8') {
  const result = spawnSync('unzip', args, { cwd: root, encoding, maxBuffer });
  if (result.error) {
    throw new Error(`无法执行 unzip: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const detail = Buffer.isBuffer(result.stderr)
      ? result.stderr.toString('utf8')
      : String(result.stderr || result.stdout || '');
    throw new Error(`unzip ${args[0]} 失败 (exit ${result.status}): ${detail.trim().slice(0, 500)}`);
  }
  return result.stdout;
}
function readZipEntries(zipPath) { return String(runUnzip(['-Z1', zipPath])).split(/\r?\n/).filter(Boolean); }
// Info-ZIP streams selected files in archive order. Only use that stream when
// its independent size listing agrees with every entry name, in the same order.
function readZipBatch(zipPath, entries) {
  const names = entries.filter(entry => !entry.endsWith('/'));
  if (names.some(name => /[*?\[]/.test(name)) || Buffer.byteLength(names.join('\0')) > 64 * 1024) return null;
  let rows;
  try {
    rows = runUnzip(['-lqq', zipPath]).split(/\r?\n/).filter(Boolean);
  } catch {
    return null;
  }
  if (rows.length !== entries.length) return null;
  const ranges = new Map();
  let total = 0;
  for (const [index, entry] of entries.entries()) {
    const row = rows[index].match(/^\s*(\d+)\s+\S+\s+\S+\s+(.+)$/);
    if (!row || row[2] !== entry) return null;
    if (entry.endsWith('/')) continue;
    const start = total;
    total += Number(row[1]);
    if (total > maxBuffer) return null;
    ranges.set(entry, [start, total]);
  }
  const bytes = runUnzip(['-p', zipPath, ...names], null);
  assert(bytes.length === total, 'ZIP 批量读取长度与清单不符');
  return entry => bytes.subarray(...ranges.get(entry));
}
function verifyEntryPaths(entries) {
  const seen = new Set();
  const seenCaseInsensitive = new Set();
  for (const entry of entries) {
    assert(!entry.includes('\\'), `ZIP 条目包含反斜杠: ${entry}`);
    assert(!entry.startsWith('/') && !/^[A-Za-z]:/.test(entry), `ZIP 条目使用绝对路径: ${entry}`);
    const segments = entry.split('/').filter(Boolean);
    assert(!segments.includes('.') && !segments.includes('..'), `ZIP 条目包含路径穿越片段: ${entry}`);
    const normalized = entry.replace(/\/+$/, '');
    assert(!seen.has(normalized), `ZIP 包含重复条目: ${normalized}`);
    seen.add(normalized);
    const folded = normalized.toLowerCase();
    assert(!seenCaseInsensitive.has(folded), `ZIP 包含大小写冲突条目: ${normalized}`);
    seenCaseInsensitive.add(folded);
    assert(!developmentOnlyPrefixes.some((prefix) => folded === prefix || folded.startsWith(`${prefix}/`)), `ZIP 包含开发专用路径: ${entry}`);
    for (const segment of segments) {
      const lower = segment.toLowerCase();
      const envFile = (lower === '.env' || lower.startsWith('.env.')) && segment !== '.env.example';
      assert(!envFile && !forbiddenSegments.has(lower) && !/^theme-settings-.*\.png$/i.test(segment), `ZIP 包含禁止路径 ${segment}: ${entry}`);
    }
  }
}
function verifyRequiredEntries(entries) {
  const entrySet = new Set(entries);
  for (const entry of requiredEntries) {
    assert(entrySet.has(entry), `ZIP 缺少必需文件: ${entry}`);
  }
  assert(entries.some((entry) => entry.startsWith('templates/') && !entry.endsWith('/')), 'ZIP 缺少 templates 文件');
}
function collectRuntimeFiles() {
  const files = new Map();
  const visit = (entry) => {
    const localPath = path.join(root, entry);
    const folded = entry.toLowerCase();
    if (path.basename(entry) === '.DS_Store'
      || developmentOnlyPrefixes.some((prefix) => folded === prefix || folded.startsWith(`${prefix}/`)))
      return;
    const stat = fs.statSync(localPath);
    if (stat.isDirectory()) {
      for (const child of fs.readdirSync(localPath).sort())
        visit(`${entry}/${child}`);
    }
    else if (stat.isFile()) {
      files.set(entry, localPath);
    }
  };
  visit('templates');
  if (fs.existsSync(path.join(root, 'ui-plugin/dist'))) {
    visit('ui-plugin/dist');
  }
  for (const entry of runtimeConfigFiles) {
    if (fs.existsSync(path.join(root, entry)))
      visit(entry);
  }
  return files;
}
const noticeEntries = new Set(['THIRD_PARTY_NOTICES.md', 'templates/assets/licenses/THIRD_PARTY_NOTICES.md']);
const sensitivePatterns = [
  ['本机路径', /\/(?:Users|home)\/[^/\s"'<>]+\/|[a-zA-Z]:[\\/]+[Uu]sers[\\/]+/],
  ['私有 IP', /(?<![\d.])(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}(?!\d)/],
  ['私钥', /BEGIN (?:[A-Z0-9-]+ )*PRIVATE KEY/i],
  ['令牌', /ghp_|github_pat_|sk-[A-Za-z0-9]{20,}/],
  ['FIVEEE_PAT', /FIVEEE_PAT[ \t]*=[ \t]*\S/]
];
function verifyText(entry, bytes) {
  if (noticeEntries.has(entry)) return;
  // Detect binary data by content so renamed text and SVG are still inspected.
  const bom = bytes.length >= 2 ? bytes.readUInt16LE() : 0;
  const encoding = bom === 0xfeff ? 'utf-16le' : bom === 0xfffe ? 'utf-16be' : 'utf-8';
  if (encoding === 'utf-8' && bytes.subarray(0, 8192).includes(0)) return;
  const text = new TextDecoder(encoding).decode(bytes);
  for (const [kind, pattern] of sensitivePatterns) {
    assert(!pattern.test(text), 'ZIP 文本包含敏感信息 (' + kind + '): ' + entry);
  }
}
function verifyEmbeddedFiles(zipPath, entries, localFiles) {
  const entrySet = new Set(entries);
  for (const entry of entries) {
    if ((entry.startsWith('templates/') || entry.startsWith('ui-plugin/dist/') || runtimeConfigFiles.includes(entry)) && !entry.endsWith('/')) {
      assert(localFiles.has(entry), `ZIP 包含工作区不存在的运行文件: ${entry}`);
    }
  }
  for (const entry of localFiles.keys()) {
    assert(entrySet.has(entry), `ZIP 缺少运行文件: ${entry}`);
  }
  const readEntry = readZipBatch(zipPath, entries)
    ?? (entry => runUnzip(['-p', zipPath, entry], null));
  for (const entry of entries) {
    if (entry.endsWith('/')) continue;
    const embedded = readEntry(entry);
    verifyText(entry, embedded);
    if (localFiles.has(entry)) {
      const local = fs.readFileSync(localFiles.get(entry));
      assert(embedded.equals(local), `ZIP 内 ${entry} 与工作区文件不一致`);
    }
  }
}
function main() {
  const inputPath = process.argv[2];
  assert(inputPath, '用法: node scripts/verify-release-package.mjs <theme.zip>');
  const zipPath = path.resolve(root, inputPath);
  assert(path.extname(zipPath).toLowerCase() === '.zip', `发布包必须是 ZIP: ${zipPath}`);
  assert(fs.existsSync(zipPath), `发布包不存在: ${zipPath}`);
  assert(fs.statSync(zipPath).isFile(), `发布包不是文件: ${zipPath}`);
  assert(fs.statSync(zipPath).size > 0, `发布包为空: ${zipPath}`);
  const themePath = path.join(root, 'theme.yaml');
  const packageJsonPath = path.join(root, 'package.json');
  const licensePath = path.join(root, 'LICENSE');
  const noticePath = path.join(root, 'THIRD_PARTY_NOTICES.md');
  const packagedNoticePath = path.join(root, 'templates/assets/licenses/THIRD_PARTY_NOTICES.md');
  for (const requiredPath of [themePath, packageJsonPath, licensePath, noticePath, packagedNoticePath]) {
    assert(fs.existsSync(requiredPath), `工作区缺少发布校验文件: ${path.relative(root, requiredPath)}`);
  }
  const themeYaml = fs.readFileSync(themePath, 'utf8');
  const identity = readThemeIdentity(themeYaml);
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  assert(packageJson.version === identity.version, `package.json ${packageJson.version} 与主题版本 ${identity.version} 不一致`);
  const releaseTag = String(process.env.RELEASE_TAG || '').trim();
  if (releaseTag) {
    const tagVersion = releaseTag.startsWith('v') ? releaseTag.slice(1) : releaseTag;
    assert(tagVersion === identity.version, `Release tag ${releaseTag} 与主题版本 ${identity.version} 不一致`);
  }
  const expectedFileName = `${identity.name}-${identity.version}.zip`;
  assert(path.basename(zipPath) === expectedFileName, `发布包文件名应为 ${expectedFileName}`);
  const entries = readZipEntries(zipPath);
  assert(entries.length > 0, 'ZIP 没有任何条目');
  verifyEntryPaths(entries);
  verifyRequiredEntries(entries);
  verifyEmbeddedFiles(zipPath, entries, new Map([...collectRuntimeFiles(),
  ['LICENSE', licensePath], ['THIRD_PARTY_NOTICES.md', noticePath], ['templates/assets/licenses/THIRD_PARTY_NOTICES.md', packagedNoticePath]]));
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');
  console.log('发布包供应链校验通过');
  console.log(`- 文件: ${path.relative(root, zipPath)}`);
  console.log(`- 版本: ${identity.version}`);
  console.log(`- 条目: ${entries.length}`);
  console.log(`- 大小: ${fs.statSync(zipPath).size} bytes`);
  console.log(`- SHA-256: ${sha256}`);
}
try {
  main();
}
catch (error) {
  console.error(`verify-release-package failed: ${error.message}`);
  process.exitCode = 1;
}
