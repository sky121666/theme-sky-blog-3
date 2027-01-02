import { initLazyImages } from '../shared/lazy-media.js';

function enhanceDoubanShowcaseLazy(body, isActive) {
  void import('../../../../widgets/plugin/douban-showcase/runtime.js')
    .then((mod) => {
      if (isActive()) mod.enhanceDoubanShowcaseWidgets?.(body);
    })
    .catch(() => {});
}

/** Own only the enhanced nodes inside one currently visible preview body. */
export function createWidgetPreviewLifecycle(body, {
  enhance = null,
  loadImages = initLazyImages
} = {}) {
  let sections = new Set();
  let disposed = false;

  const isActive = () => !disposed && body.isConnected && body.dataset.widgetPreviewVisible === 'true';

  function clear() {
    for (const section of sections) section.__doubanShowcaseCleanup?.();
    sections.clear();
  }

  function sync() {
    if (!isActive()) {
      clear();
      return;
    }
    const nextSections = new Set(body.querySelectorAll('[data-douban-showcase]'));
    for (const section of sections) {
      if (!nextSections.has(section)) section.__doubanShowcaseCleanup?.();
    }
    sections = nextSections;
    loadImages(body);
    if (sections.size) {
      if (typeof enhance === 'function') enhance(body);
      else enhanceDoubanShowcaseLazy(body, isActive);
    }
  }

  function dispose() {
    disposed = true;
    clear();
  }

  return { sync, clear, dispose };
}
