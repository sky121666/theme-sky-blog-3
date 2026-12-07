import path from 'node:path';
const SHELL_SHARED_SERVICES = new Set(['src/shell/desktop-shell/runtime/shared/debug.js', 'src/shell/desktop-shell/runtime/shared/lazy-media.js']);
const INTEGRATION_IMPORTS = new Map([
  ['src/apps/auth/hydrate.js', new Set(['src/entries/auth.js'])], ['src/widgets/plugin/steam-summary/render.js', new Set(['src/apps/steam/model.js'])]
]);
const CODE_EXTENSIONS = ['.js', '.ts', '.mjs'];
function appScope(file) {
  const parts = file.split('/');
  return parts[2] === 'explorer' ? parts.slice(0, 4).join('/') : parts.slice(0, 3).join('/');
}
function isCodeTarget(target) { return CODE_EXTENSIONS.some((ext) => target.endsWith(ext)); }
function resolveRelativeTarget(fromFile, specifier, exists) {
  const raw = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier));
  if (exists(raw) && (path.posix.extname(raw) || isCodeTarget(raw))) {
    return raw;
  }
  if (!path.posix.extname(raw)) {
    for (const candidate of [
      `${raw}.ts`,
      `${raw}.js`,
      `${raw}/index.ts`,
      `${raw}/index.js`
    ]) {
      if (exists(candidate))
        return candidate;
    }
  }
  return raw;
}
export function analyzeLayerViolation(file, target) {
  if (!file.startsWith('src/console/') && target.startsWith('src/console/')) {
    return `${file}: frontend modules must not depend on console ui-plugin ${target}`;
  }
  if (file.startsWith('src/console/') && !(target.startsWith('src/console/') || target.startsWith('src/config-schema/') || target.startsWith('src/shared/'))) {
    return `${file}: console ui-plugin must not depend on visitor runtime ${target}`;
  }
  if ((file.startsWith('src/shared/') || file.startsWith('src/config-schema/')) && !(target.startsWith('src/shared/') || target.startsWith('src/config-schema/'))) {
    return `${file}: ${file.split('/')[1]} must not depend on ${target}`;
  }
  if (file.startsWith('src/design-system/') && !(target.startsWith('src/design-system/') || target.startsWith('src/shared/') || target.startsWith('src/config-schema/'))) {
    return `${file}: design-system must not depend on ${target}`;
  }
  if (file.startsWith('src/core/')) {
    const allowed = target.startsWith('src/core/') || target.startsWith('src/design-system/') || target.startsWith('src/config-schema/') || target.startsWith('src/shared/');
    if (!allowed) {
      return `${file}: core must not depend on ${target}`;
    }
  }
  if (file.startsWith('src/apps/')) {
    const allowed = target.startsWith(`${appScope(file)}/`) ||
      target.startsWith('src/apps/explorer/shared/') || target.startsWith('src/core/') || target.startsWith('src/design-system/') || target.startsWith('src/config-schema/') || target.startsWith('src/shared/') ||
      SHELL_SHARED_SERVICES.has(target) || INTEGRATION_IMPORTS.get(file)?.has(target);
    if (!allowed) {
      return `${file}: app implementation boundary crossed by ${target}`;
    }
  }
  if (file.startsWith('src/widgets/')) {
    const allowed = target.startsWith('src/widgets/') || target.startsWith('src/core/') || target.startsWith('src/design-system/') || target.startsWith('src/config-schema/') ||
      target.startsWith('src/shared/') || SHELL_SHARED_SERVICES.has(target) || INTEGRATION_IMPORTS.get(file)?.has(target);
    if (!allowed) {
      return `${file}: widget implementation boundary crossed by ${target}`;
    }
  }
  if (file.startsWith('src/shell-core/runtime/') && target.startsWith('src/apps/') && !target.endsWith('/manifest.js') && !target.endsWith('/manifest.ts')) {
    return `${file}: shell-core may import app manifests, not app implementation ${target}`;
  }
  if (file.startsWith('src/shell/') && target.startsWith('src/apps/')) {
    return `${file}: shell must consume app lifecycles, not ${target}`;
  }
  return null;
}
export function validateModuleDependencies(modules, { exists }) {
  const errors = [];
  const graph = new Map();
  for (const { file, imports } of modules) {
    const dependencies = [];
    for (const specifier of imports) {
      if (!specifier.startsWith('.'))
        continue;
      const cleanSpecifier = specifier.split('?')[0];
      const target = resolveRelativeTarget(file, cleanSpecifier, exists);
      if (!exists(target)) {
        errors.push(`${file}: missing import ${specifier}`);
        continue;
      }
      if (!isCodeTarget(target))
        continue;
      dependencies.push(target);
      const violation = analyzeLayerViolation(file, target);
      if (violation)
        errors.push(violation);
    }
    graph.set(file, dependencies);
  }
  const complete = new Set();
  const active = new Set();
  function visit(file, trail) {
    if (active.has(file)) {
      errors.push(`circular static import: ${[...trail.slice(trail.indexOf(file)), file].join(' -> ')}`);
      return;
    }
    if (complete.has(file))
      return;
    active.add(file);
    for (const target of graph.get(file) || [])
      visit(target, [...trail, file]);
    active.delete(file);
    complete.add(file);
  }
  for (const file of graph.keys())
    visit(file, []);
  return errors;
}
