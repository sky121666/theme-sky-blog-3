import test from 'node:test';
import assert from 'node:assert/strict';
test('protects diagonal cursor trajectory toward submenu inside 180ms grace window and releases on away/timeout', async () => {
  const { isPointerInsideSafeTriangle } = await import('../src/core/overlay/safe-polygon.ts');
  const submenu = { left: 220, top: 80, right: 400, bottom: 260 };
  assert.equal(isPointerInsideSafeTriangle({ x: 140, y: 100 }, { x: 185, y: 145 }, submenu, 90, 180), true);
  assert.equal(isPointerInsideSafeTriangle({ x: 140, y: 100 }, { x: 140, y: 210 }, submenu, 90, 180), false);
  assert.equal(isPointerInsideSafeTriangle({ x: 140, y: 100 }, { x: 185, y: 145 }, submenu, 240, 180), false);
});
test('flips bottom-overflowing menu upward and updates transformOrigin to matching trigger corner', async () => {
  const { computeAnchoredPosition } = await import('../src/core/overlay/positioning.ts');
  const pos = computeAnchoredPosition({
    triggerRect: { left: 900, top: 720, width: 80, height: 32, right: 980, bottom: 752 }, floatingSize: { width: 200, height: 220 }, viewport: { width: 1024, height: 768 }, preferredPlacement: 'bottom-start'
  });
  assert.equal(pos.placement, 'top-end');
  assert.equal(pos.transformOrigin, '100% 100%');
});
test('shares 0ms hover delay within warmWindowMs and pops only topmost LIFO overlay on Escape while restoring focus', async () => {
  const { createHoverDelayGroup } = await import('../src/core/overlay/hover-group.ts');
  const { createOverlayStack } = await import('../src/core/overlay/stack.ts');
  let clock = 1000;
  const group = createHoverDelayGroup({ openDelayMs: 280, warmWindowMs: 320, now: () => clock });
  assert.equal(group.resolveDelay(), 280);
  group.notifyOpened();
  clock += 100;
  group.notifyClosed();
  clock += 150;
  assert.equal(group.resolveDelay(), 0, 'warm hover group must open adjacent menu/tooltip in 0ms');
  clock += 400;
  assert.equal(group.resolveDelay(), 280, 'expired warm window restores initial delay');
  const closedIds = [];
  let focusedId = '';
  const trigger1 = { focus() { focusedId = 'trigger-1'; } };
  const trigger2 = { focus() { focusedId = 'trigger-2'; } };
  const stack = createOverlayStack();
  const h1 = stack.open({
    id: 'parent-menu', triggerEl: trigger1,
    onClose: () => closedIds.push('parent-menu')
  });
  const h2 = stack.open({ id: 'child-popconfirm', triggerEl: trigger2, onClose: () => closedIds.push('child-popconfirm') });
  assert.equal(stack.size(), 2);
  assert.equal(stack.handleEscape(), true);
  assert.deepEqual(closedIds, ['child-popconfirm']);
  assert.equal(focusedId, 'trigger-2');
  assert.equal(h2.isOpen(), false);
  assert.equal(h1.isOpen(), true);
  assert.equal(stack.handleEscape(), true);
  assert.deepEqual(closedIds, ['child-popconfirm', 'parent-menu']);
  assert.equal(focusedId, 'trigger-1');
  assert.equal(stack.size(), 0);
});
