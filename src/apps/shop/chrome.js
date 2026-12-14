const chromeCleanups = new WeakMap();
const headingSelector = '.shop-page-title, .shop-product-title, .shop-entry__title';
export function hydrateShopChrome(root) {
  const app = root?.matches?.('[data-app-root="shop"]') ? root : root?.querySelector('[data-app-root="shop"]');
  if (!app)
    return () => { };
  chromeCleanups.get(app)?.();
  const win = app.ownerDocument.defaultView;
  const controller = new win.AbortController();
  let frame = 0;
  let disposed = false;
  let main, bar, title, heading, restoreReturn;
  let dirty = true;
  const sizes = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(schedule) : null;
  const structure = new win.MutationObserver(refresh);

  function bind() {
    dirty = false;
    structure.disconnect();
    const nextMain = app.querySelector('.shop-main');
    const nextBar = app.querySelector('[data-shop-titlebar]');
    const nextTitle = nextBar?.querySelector('[data-shop-titlebar-title]');
    const nextHeading = nextMain?.querySelector(headingSelector);
    if (main !== nextMain || bar !== nextBar || title !== nextTitle) {
      main?.removeEventListener('scroll', schedule);
      restoreReturn?.();
      restoreReturn = null;
      if (nextMain && nextBar && nextTitle) {
        nextMain.addEventListener('scroll', schedule, { passive: true });
        const link = app.dataset.shopScene === 'product' && nextMain.querySelector('[data-shop-return]');
        if (link) {
          const parent = link.parentNode, sibling = link.nextSibling;
          // A cloned live bar can still contain a copy of the previous return.
          nextBar.querySelector('[data-shop-return]')?.remove();
          nextBar.append(link);
          nextBar.dataset.hasReturn = 'true';
          restoreReturn = () => {
            parent.insertBefore(link, sibling?.parentNode === parent ? sibling : null);
            delete nextBar.dataset.hasReturn;
          };
        }
      }
    }
    for (const [previous, current] of [[main, nextMain], [bar, nextBar], [heading, nextHeading]]) {
      if (previous === current)
        continue;
      if (previous)
        sizes?.unobserve(previous);
      if (current)
        sizes?.observe(current);
    }
    main = nextMain;
    bar = nextBar;
    title = nextTitle;
    heading = nextHeading;

    // Only watch direct children along the title path, including late component mounts.
    const watch = node => node && structure.observe(node, { childList: true });
    watch(app);
    watch(app.querySelector('.shop-app-shell'));
    watch(bar);
    watch(main);
    if (heading) {
      for (let parent = heading.parentElement; parent && parent !== main; parent = parent.parentElement)
        watch(parent);
      structure.observe(heading, { childList: true, characterData: true, subtree: true });
    }
    else {
      main?.querySelectorAll('.shop-main-header, .shop-product-layout, .shop-product-purchase, shop-page-cart, shop-page-checkout, shop-page-payments, .shop-entry, .shop-entry__header').forEach(watch);
    }
  }

  function render() {
    frame = 0;
    if (disposed || !app.isConnected)
      return;
    if (dirty)
      bind();
    if (!main || !bar || !title)
      return;
    const label = heading?.textContent.trim() || app.dataset.shopChromeTitle || '';
    const top = main.scrollTop;
    const scrolled = top > 0;
    let visible = false;
    if (scrolled && label) {
      const barHeight = bar.getBoundingClientRect().height;
      visible = heading
        ? heading.getBoundingClientRect().bottom <= main.getBoundingClientRect().top + barHeight
        : top >= barHeight;
    }
    if (title.textContent !== label)
      title.textContent = label;
    if (bar.dataset.scrolled !== String(scrolled))
      bar.dataset.scrolled = String(scrolled);
    if (bar.dataset.titleVisible !== String(visible))
      bar.dataset.titleVisible = String(visible);
  }
  function schedule() {
    if (!disposed && !frame)
      frame = win.requestAnimationFrame(render);
  }
  function refresh() {
    dirty = true;
    schedule();
  }
  win.addEventListener('resize', refresh, { passive: true, signal: controller.signal });
  app.ownerDocument.addEventListener('sky:visit:ready', (event) => {
    if (event.detail?.appId === 'shop')
      refresh();
  }, { signal: controller.signal });
  render();
  const cleanup = () => {
    if (disposed)
      return;
    disposed = true;
    controller.abort();
    main?.removeEventListener('scroll', schedule);
    structure.disconnect();
    sizes?.disconnect();
    win.cancelAnimationFrame(frame);
    frame = 0;
    restoreReturn?.();
    if (chromeCleanups.get(app) === cleanup)
      chromeCleanups.delete(app);
  };
  chromeCleanups.set(app, cleanup);
  return cleanup;
}
