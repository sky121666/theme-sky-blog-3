import test from 'node:test';
import assert from 'node:assert/strict';
const { isPrivateCacheControl } = await import('../src/core/navigation/preload.ts');
const { PHOTOS_SHARED_TRANSITION_NAME, PHOTOS_SHARED_TRANSITION_CLASS, setDocumentNavigationBusyState } = await import('../src/core/navigation/transitions.ts');
const { createPluginLifecycleManager } = await import('../src/core/navigation/plugin-lifecycle.ts');
test('isPrivateCacheControl detects private and no-store cache headers', () => {
  assert.equal(isPrivateCacheControl('public, max-age=300'), false);
  assert.equal(isPrivateCacheControl('private, max-age=0'), true);
  assert.equal(isPrivateCacheControl('no-store, must-revalidate'), true);
  assert.equal(isPrivateCacheControl(null), false);
});
test('setDocumentNavigationBusyState toggles data-swup-busy and data-swup-scope cleanly', () => {
  const fakeDoc = { documentElement: { dataset: {} } };
  setDocumentNavigationBusyState(true, 'content', fakeDoc);
  assert.equal(fakeDoc.documentElement.dataset.swupBusy, 'true');
  assert.equal(fakeDoc.documentElement.dataset.swupScope, 'content');
  setDocumentNavigationBusyState(false, undefined, fakeDoc);
  assert.equal('swupBusy' in fakeDoc.documentElement.dataset, false);
  assert.equal('swupScope' in fakeDoc.documentElement.dataset, false);
  assert.equal(PHOTOS_SHARED_TRANSITION_NAME, 'photos-active-photo');
  assert.equal(PHOTOS_SHARED_TRANSITION_CLASS, 'photos-shared-view-transition');
});
test('createPluginLifecycleManager manages per-visit AbortSignal sessions cleanly', () => {
  const manager = createPluginLifecycleManager();
  const s1 = manager.beginPageSession();
  assert.equal(s1.aborted, false);
  assert.equal(manager.getCurrentSignal(), s1);
  const s2 = manager.beginPageSession();
  assert.equal(s1.aborted, true);
  assert.equal(s2.aborted, false);
  manager.abortCurrentSession();
  assert.equal(s2.aborted, true);
});
