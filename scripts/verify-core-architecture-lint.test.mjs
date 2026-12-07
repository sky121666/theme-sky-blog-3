import test from 'node:test';
import assert from 'node:assert/strict';
import * as contracts from './lib/architecture-contracts.mjs';
test('forbids src/core/*.ts from importing shell, shell-core, apps, widgets, or console while allowing shared, config-schema, design-system, and sibling core modules', () => {
  assert.equal(typeof contracts.analyzeLayerViolation, 'function', 'analyzeLayerViolation must be exported');
  assert.equal(contracts.analyzeLayerViolation('src/core/navigation/index.ts', 'src/shared/url.js'), null);
  assert.equal(contracts.analyzeLayerViolation('src/core/navigation/index.ts', 'src/core/navigation/policy.ts'), null);
  assert.equal(contracts.analyzeLayerViolation('src/core/navigation/index.ts', 'src/config-schema/index.ts'), null);
  assert.equal(contracts.analyzeLayerViolation('src/core/navigation/index.ts', 'src/design-system/primitives/index.ts'), null);
  assert.match(contracts.analyzeLayerViolation('src/core/navigation/index.ts', 'src/apps/shop/runtime.js') ?? '', /core.*apps/i);
  assert.match(contracts.analyzeLayerViolation('src/core/navigation/index.ts', 'src/shell/desktop-shell/runtime/desktop/window.js') ?? '', /core.*shell/i);
  assert.match(contracts.analyzeLayerViolation('src/core/navigation/index.ts', 'src/widgets/registry.js') ?? '', /core.*widgets/i);
  assert.match(contracts.analyzeLayerViolation('src/core/navigation/index.ts', 'src/console/settings.ts') ?? '', /core.*console/i);
});
test('allows apps, widgets, shell, and shell-core to consume src/core/** and detects .ts static dependency cycles', () => {
  const validErrors = contracts.validateModuleDependencies([
    { file: 'src/core/navigation/types.ts', imports: [] }, { file: 'src/core/navigation/index.ts', imports: ['./types.ts'] }, { file: 'src/apps/docsme/runtime.js', imports: ['../../core/navigation/index.ts'] },
    { file: 'src/widgets/system/author/render.js', imports: ['../../../core/navigation/index.ts'] }, { file: 'src/shell/desktop-shell/runtime/desktop/shell.js', imports: ['../../../../core/navigation/index.ts'] }
  ], { exists: () => true });
  assert.deepEqual(validErrors, []);
  const cycleErrors = contracts.validateModuleDependencies([{ file: 'src/core/navigation/a.ts', imports: ['./b.ts'] }, { file: 'src/core/navigation/b.ts', imports: ['./a.ts'] }], { exists: () => true });
  assert.equal(cycleErrors.length, 1);
  assert.match(cycleErrors[0], /circular static import/i);
});
