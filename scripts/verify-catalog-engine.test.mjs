import test from 'node:test';
import assert from 'node:assert/strict';
test('aborts in-flight page-2 load when filter changes so stale items never append into filtered catalog and bounds stagger to 8 items', async () => {
  const { createCatalogController } = await import('../src/core/catalog/index.ts');
  const appendedBatches = [];
  let page2Aborted = false;
  let resolvePage2;
  const controller = createCatalogController({
    initialPage: 1, initialHasNext: true, fetchPage: async ({ page, filter, signal }) => {
      if (page === 2 && !filter.keyword) {
        signal.addEventListener('abort', () => { page2Aborted = true; });
        await new Promise((res) => { resolvePage2 = res; });
        return {
          items: Array.from({ length: 10 }, (_, i) => ({ id: `stale-${i}` })),
          hasNext: false
        };
      }
      return {
        items: Array.from({ length: 10 }, (_, i) => ({ id: `macos-${i}` })),
        hasNext: false
      };
    }, onAppendItems: (items, meta) => { appendedBatches.push({ items, meta }); }
  });
  const pendingPage2 = controller.loadNextPage();
  await controller.applyFilter({ keyword: 'macos' });
  resolvePage2?.();
  await pendingPage2;
  assert.equal(page2Aborted, true, 'in-flight page-2 AbortSignal must abort when filter changes');
  assert.equal(appendedBatches.length, 1, 'stale page-2 batch must never append after filter generation bump');
  assert.equal(appendedBatches[0].items[0].id, 'macos-0');
  assert.deepEqual(appendedBatches[0].meta.staggerDelaysMs, [0, 20, 40, 60, 80, 100, 120, 140, 0, 0], 'stagger delays must cap strictly at first 8 items (20ms step)');
  controller.destroy();
});
test('transitions cleanly across no-results and recoverable error StatePlaceholders', async () => {
  const { createCatalogController } = await import('../src/core/catalog/index.ts');
  let shouldFail = true;
  const states = [];
  const controller = createCatalogController({
    initialPage: 1, initialHasNext: true, fetchPage: async ({ filter }) => {
      if (shouldFail)
        throw new Error('HTTP 503');
      if (filter.keyword === 'nonexistent')
        return { items: [], hasNext: false };
      return { items: [{ id: 'ok-1' }], hasNext: false };
    }, onStateChange: (s) => states.push(s.kind)
  });
  await controller.loadNextPage();
  assert.equal(controller.getState().kind, 'error');
  shouldFail = false;
  await controller.retry();
  assert.equal(controller.getState().kind, 'ready');
  await controller.applyFilter({ keyword: 'nonexistent' });
  assert.equal(controller.getState().kind, 'no-results');
  await controller.clearFilter();
  assert.equal(controller.getState().kind, 'ready');
  controller.destroy();
});
