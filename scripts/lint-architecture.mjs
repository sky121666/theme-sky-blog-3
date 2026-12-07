import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { validateModuleDependencies } from './lib/architecture-contracts.mjs';
const root = process.cwd();
function walk(dir, bucket = []) {
  if (!fs.existsSync(dir))
    return bucket;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, bucket);
      continue;
    }
    bucket.push(full);
  }
  return bucket;
}
function read(file) { return fs.readFileSync(file, 'utf8'); }
function fail(messages) {
  console.error('\n架构 lint 失败:\n');
  messages.forEach((message) => console.error(`- ${message}`));
  process.exit(1);
}
const sourceFiles = walk(path.join(root, 'src')).filter((file) => file.endsWith('.js') || file.endsWith('.ts'));
const failures = [];
const parsed = spawnSync(process.execPath, ['--experimental-vm-modules', '--disable-warning=ExperimentalWarning', '--input-type=module', '-e', `
  import fs from 'node:fs';
  import vm from 'node:vm';
  import { stripTypeScriptTypes } from 'node:module';
  const modules = process.argv.slice(1).map((file) => {
    try {
      const raw = fs.readFileSync(file, 'utf8');
      const code = file.endsWith('.ts') ? stripTypeScriptTypes(raw, { mode: 'transform' }) : raw;
      const module = new vm.SourceTextModule(code, { identifier: file });
      return { file, imports: module.dependencySpecifiers };
    } catch (error) {
      return { file, error: error.message };
    }
  });
  process.stdout.write(JSON.stringify(modules));
`, '--', ...sourceFiles.map((file) => path.relative(root, file).split(path.sep).join('/'))], {
  encoding: 'utf8', maxBuffer: 8 * 1024 * 1024
});
if (parsed.status !== 0)
  throw new Error(parsed.stderr || parsed.error?.message || 'JavaScript module parser failed');
const modules = JSON.parse(parsed.stdout);
for (const module of modules)
  if (module.error)
    failures.push(`${module.file}: ${module.error}`);
failures.push(...validateModuleDependencies(modules.filter((module) => !module.error), { exists: (file) => fs.existsSync(path.join(root, file)) }));
assert.equal(validateModuleDependencies([
  { file: 'src/shared/example.js', imports: ['../apps/reader/runtime.js'] }
], { exists: () => true }).length, 1, 'shared -> app boundary regression must fail');
assert.equal(validateModuleDependencies([
  { file: 'src/apps/reader/example.js', imports: ['./missing.js'] }
], { exists: () => false }).length, 1, 'missing side-effect import must fail');
assert.equal(validateModuleDependencies([{ file: 'src/shared/a.js', imports: ['./b.js'] },
{ file: 'src/shared/b.js', imports: ['./a.js'] }], { exists: () => true }).length, 1, 'static dependency cycle must fail');
assert.equal(validateModuleDependencies([
  { file: 'src/core/navigation/index.ts', imports: ['../../apps/reader/runtime.js'] }
], { exists: () => true }).length, 1, 'core -> app boundary regression must fail');
assert.equal(validateModuleDependencies([
  { file: 'src/shell/desktop-shell/runtime/desktop/shell.js', imports: ['../../../../console/settings.ts'] }
], { exists: () => true }).length, 1, 'frontend -> console ui-plugin boundary regression must fail');
for (const file of sourceFiles) {
  const content = read(file);
  if (/from\s+['"][^'"]*features\/[^'"]*\/runtime\//.test(content)) {
    failures.push(`${path.relative(root, file)} 仍然引用旧 features runtime`);
  }
  if (/from\s+['"][^'"]*runtime\/widgets\/renderers\//.test(content)) {
    failures.push(`${path.relative(root, file)} 仍然引用旧 widget renderers`);
  }
}
const requiredTemplateChecks = [{ file: 'templates/modules/shell/browser-window.html', patterns: ['window-frame :: shell(', 'window-titlebar :: shell(', 'data-window-content-root', 'data-window-content-variant="browser"'] }, {
  file: 'templates/modules/moments-app/window.html', patterns: ['window-frame :: shell(', 'window-titlebar :: shell(', 'data-window-content-root', 'data-window-content-variant="moments"']
}, {
  file: 'templates/modules/photos-app/window.html', patterns: ['window-frame :: shell(', 'window-titlebar :: shell(', 'data-window-content-root', 'data-window-content-variant="photos"']
}, {
  file: 'templates/modules/shell/window-titlebar.html', patterns: ['th:fragment="slots', 'th:fragment="titleStack']
}, {
  file: 'templates/modules/shell/window-titlebar-actions.html',
  patterns: ['th:fragment="themeToggle', 'th:fragment="refreshButton', 'th:fragment="shareMenu']
}, {
  file: 'templates/modules/shell/window-titlebar-leading.html',
  patterns: ['th:fragment="browserHistory', 'th:fragment="momentsBack', 'th:fragment="trafficLightsOnly']
}, {
  file: 'templates/modules/shell/window-frame.html',
  patterns: ['th:fragment="contentBody', 'data-window-content-root', 'data-window-content-variant']
}];
for (const check of requiredTemplateChecks) {
  const full = path.join(root, check.file);
  const content = read(full);
  for (const pattern of check.patterns) {
    if (!content.includes(pattern)) {
      failures.push(`${check.file} 缺少必要片段或协议: ${pattern}`);
    }
  }
}
const forbiddenSelectorChecks = [{ file: 'templates/modules/photos-app/window.html', patterns: ['data-photos-chrome-title', 'data-photos-chrome-subtitle'] }, {
  file: 'src/shell/desktop-shell/runtime/shared/page-app.js',
  patterns: ['data-photos-chrome-subtitle']
}, { file: 'src/features/photos-app/runtime/explorer.js', patterns: ['data-photos-chrome-title', 'data-photos-chrome-subtitle'] }, {
  file: 'src/apps/photos/runtime/explorer.js',
  patterns: ['data-photos-chrome-title', 'data-photos-chrome-subtitle']
}];
for (const check of forbiddenSelectorChecks) {
  const full = path.join(root, check.file);
  if (!fs.existsSync(full))
    continue;
  const content = read(full);
  for (const pattern of check.patterns) {
    if (content.includes(pattern)) {
      failures.push(`${check.file} 仍然保留旧私有标题选择器: ${pattern}`);
    }
  }
}
const styleFiles = walk(path.join(root, 'src')).filter((file) => file.endsWith('.css') || file.endsWith('.svelte'));
for (const file of styleFiles) {
  const rel = path.relative(root, file).split(path.sep).join('/');
  const content = read(file);
  if (/(?:transition|--[a-z0-9-]+-transition)\s*:\s*all\b/i.test(content)) {
    failures.push(`${rel} 禁止声明 transition: all（请指定明确的动画属性）`);
  }
  if (rel.startsWith('src/apps/') || rel.startsWith('src/widgets/')) {
    const backdropMatches = [...content.matchAll(/(?:-webkit-)?backdrop-filter\s*:\s*([^;}\n]+)/gi)];
    if (backdropMatches.some((m) => m[1].trim().toLowerCase() !== 'none')) {
      failures.push(`${rel} 禁止在业务样式中直接书写裸 backdrop-filter（请使用 src/design-system/materials 四级材质类）`);
    }
  }
}
if (failures.length) {
  fail(failures);
}
console.log(`架构 lint 通过：${modules.length} 个模块语法、静态导入存在性/分层/环依赖及模板契约（不含表达式类型检查）`);
