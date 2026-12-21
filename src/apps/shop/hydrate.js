import { registerPageAppLifecycle } from '../../shared/page-app-bridge.js';
import { resolveShopAppProtocol } from './protocol.js';
import { hydrateShop } from './runtime.js';
import { hasOpenTopLayerOverlay } from '../../core/overlay/top-layer.js';

const cleanups = new WeakMap();
const showcaseStates = new WeakMap();

const SAFE_URL_RE = /^(?:https?:\/\/|\/(?!\/))/i;

function safeUrl(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  return SAFE_URL_RE.test(value) ? value : '';
}

// 展廊入口由 plugins.shop.enable_coverflow 控制：关闭时模板不渲染 toggle 与 stage。
// 这里再做一次防御性判定，避免残留的静态舞台在 Swup 局部切页时触发展示资源加载。
export function resolveShopShowcaseMode(root) {
  if (!root?.querySelector?.('[data-shop-coverflow-toggle]')) return 'off';
  if (!root.querySelector('[data-shop-cf-container]')) return 'off';
  return 'opt-in';
}

// 不引入新的数据接口：只复用普通推荐区已渲染的配置商品卡片。
// 其它区域（主推/精选/预览/最新）复用同一个 data-shop-home-product，必须排除，
// 否则样本数会被污染并在开关仍关闭时错误开启入口。
export function collectShopCoverFlowItems(root) {
  const featured = root?.querySelector?.('.shop-home-featured');
  const cards = Array.from(featured?.querySelectorAll?.('[data-shop-home-product]') || []);
  const items = [];
  const seen = new Set();
  cards.forEach((card) => {
    const id = String(card.dataset?.shopHomeProduct || '').trim();
    if (!id || seen.has(id)) return;
    const href = safeUrl(card.getAttribute?.('href'));
    const image = card.querySelector?.('img');
    const src = safeUrl(String(image?.getAttribute?.('data-src') || image?.getAttribute?.('src') || ''));
    const name = String(card.querySelector?.('.shop-product-name')?.textContent || card.getAttribute?.('aria-label') || '').trim();
    if (!href && !src) return;
    seen.add(id);
    items.push({ id, href, src, name });
  });
  return items;
}

// 与 CoverFlow 可见范围一致，远处的图片仅保留地址。
function hydrateShopCoverFlowImages(images, index, previous) {
  images[previous].loading = 'lazy';
  images[index].loading = 'eager';
  for (let i = Math.max(0, index - 5); i <= Math.min(images.length - 1, index + 5); i++) {
    const image = images[i];
    if (image.dataset.cfSrc && !image.hasAttribute('src')) image.src = image.dataset.cfSrc;
  }
}

function buildShopCoverFlowDom(stage, items, onExit, signal) {
  stage.replaceChildren();
  stage.setAttribute('data-coverflow-stage', '');
  stage.hidden = false;

  const viewport = document.createElement('div');
  viewport.className = 'photos-cf-viewport';

  const slides = [];
  const images = [];
  items.forEach((item, index) => {
    const slide = item.href ? document.createElement('a') : document.createElement('div');
    slide.className = 'shop-cf-item';
    slide.setAttribute('data-coverflow-item', '');
    slide.setAttribute('data-coverflow-index', String(index));
    slide.setAttribute('aria-label', item.name || `商品 ${index + 1}`);
    slide.setAttribute('title', item.name || `商品 ${index + 1}`);
    if (item.href) slide.setAttribute('href', item.href);
    // 非当前项不交给 Swup，避免误触离开当前页面；当前项保留完整购买链。
    if (index !== 0) slide.setAttribute('data-no-swup', '');

    const image = document.createElement('img');
    image.alt = '';
    image.decoding = 'async';
    image.draggable = false;
    images.push(image);
    image.loading = index === 0 ? 'eager' : 'lazy';
    if (item.src) {
      image.dataset.cfSrc = item.src;
      image.addEventListener('load', () => image.classList.add('is-loaded'), { once: true });
      image.addEventListener('error', () => {
        image.classList.add('is-broken');
        image.classList.remove('is-loaded');
      }, { once: true });
    }

    const caption = document.createElement('span');
    caption.className = 'shop-cf-caption';
    caption.textContent = item.name || '';

    slide.append(image, caption);
    viewport.append(slide);
    slides.push(slide);
  });

  const footer = document.createElement('div');
  footer.className = 'photos-cf-footer';
  const meta = document.createElement('div');
  meta.className = 'photos-cf-meta';
  const titleEl = document.createElement('span');
  titleEl.className = 'photos-cf-title';
  titleEl.textContent = items[0]?.name || '';
  const counterEl = document.createElement('span');
  counterEl.className = 'photos-cf-counter';
  counterEl.textContent = `1 / ${items.length}`;
  meta.append(titleEl, counterEl);

  const controls = document.createElement('div');
  controls.className = 'photos-cf-controls';
  const exitBtn = document.createElement('button');
  exitBtn.type = 'button';
  exitBtn.className = 'photos-cf-btn';
  exitBtn.setAttribute('data-shop-coverflow-exit', '');
  exitBtn.setAttribute('aria-label', '退出商品展廊');
  exitBtn.append(Object.assign(document.createElement('span'), { textContent: '退出' }));
  exitBtn.addEventListener('click', () => onExit({ restoreFocus: true }), { signal });
  controls.append(exitBtn);

  footer.append(meta, controls);
  stage.append(viewport, footer);
  return { slides, images, titleEl, counterEl, exitBtn };
}

function attachShopCoverFlow(root, state) {
  const toggleBtn = root.querySelector('[data-shop-coverflow-toggle]');
  const stage = root.querySelector('[data-shop-cf-container]');
  const carousel = root.querySelector('.shop-home-featured');
  if (!toggleBtn || !stage || !carousel) return;

  let isOpen = false;
  let openSeq = 0;
  let items = [];
  let ui = null;
  let handle = null;

  // 单点维护显隐与按钮状态，避免关闭/失败/重复切换时普通推荐区与展廊同时展示。
  const setPresentation = (open) => {
    stage.hidden = !open;
    carousel.hidden = open;
    toggleBtn.classList.toggle('is-active', open);
    toggleBtn.setAttribute('aria-pressed', open ? 'true' : 'false');
    toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  const close = ({ restoreFocus = false } = {}) => {
    openSeq += 1;
    state.stageAc?.abort();
    state.stageAc = null;
    handle = null;
    ui = null;
    items = [];
    if (isOpen || !stage.hidden || !carousel.hidden) {
      stage.removeAttribute('data-coverflow-stage');
      stage.replaceChildren();
    }
    isOpen = false;
    setPresentation(false);
    if (restoreFocus && toggleBtn.isConnected) toggleBtn.focus({ preventScroll: true });
  };
  state.close = close;

  // 只有两张及以上有效商品才提供入口；样本不足时保持普通推荐区且不初始化展廊。
  items = collectShopCoverFlowItems(root);
  if (items.length < 2) {
    toggleBtn.hidden = true;
    setPresentation(false);
    return;
  }
  toggleBtn.hidden = false;

  const open = async () => {
    if (isOpen) {
      close({ restoreFocus: true });
      return;
    }
    const nextItems = collectShopCoverFlowItems(root);
    if (nextItems.length < 2) return;
    const seq = ++openSeq;
    const ac = new AbortController();
    state.stageAc?.abort();
    state.stageAc = ac;
    isOpen = true;
    items = nextItems;
    setPresentation(true);
    const stale = () => ac.signal.aborted || state.lifecycleAc.signal.aborted || seq !== openSeq;

    root.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !isOpen || event.defaultPrevented || stale()) return;
      if (typeof document !== 'undefined' && hasOpenTopLayerOverlay(document)) return;
      event.preventDefault();
      close({ restoreFocus: true });
    }, { signal: ac.signal });

    try {
      // The launcher is inside the hidden carousel. Keep Escape available while loading.
      stage.focus({ preventScroll: true });
      const [mod] = await Promise.all([
        import('../../core/showcase/coverflow.ts'),
        typeof document !== 'undefined' ? import('../../core/showcase/coverflow.css') : null
      ]);
      if (stale()) return;
      ui = buildShopCoverFlowDom(stage, items, close, ac.signal);
      let selected = 0;
      const onChange = (index) => {
        const item = items[index];
        if (!item || !ui) return;
        hydrateShopCoverFlowImages(ui.images, index, selected);
        ui.titleEl.textContent = item.name || '';
        ui.counterEl.textContent = `${index + 1} / ${items.length}`;
        if (selected !== index) {
          ui.slides[selected].toggleAttribute('data-no-swup', true);
          ui.slides[index].toggleAttribute('data-no-swup', false);
          selected = index;
        }
      };
      // 复用既有 Cover Flow 组件，不引入新 API、架构或交易流程。
      handle = mod.mountCoverFlowStage(stage, { signal: ac.signal, initialIndex: 0, wheelCooldownMs: 120, onChange });

      // Core 只处理键盘/滚轮/手势；侧卡点击在这里只居中，不沿用商品链接。
      // 中心卡、带修饰键或非主键点击保留原生导航（新标签页/上下文菜单）。
      ui.slides.forEach((slide, index) => {
        slide.addEventListener('click', (event) => {
          if (!handle || stale()) return;
          if (event.defaultPrevented || event.button !== 0) return;
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          if (index === handle.getActiveIndex()) return;
          event.preventDefault();
          event.stopPropagation();
          handle.setActiveIndex(index);
        }, { signal: ac.signal });
      });
    } catch (error) {
      if (error?.name === 'AbortError' || stale()) return;
      close({ restoreFocus: stage.contains(document.activeElement) });
    }
  };

  toggleBtn.addEventListener('click', () => { void open(); }, { signal: state.lifecycleAc.signal });
}

function cleanupShowcase(root) {
  const prev = showcaseStates.get(root);
  if (!prev) return;
  prev.close?.({ restoreFocus: false });
  prev.lifecycleAc?.abort();
  showcaseStates.delete(root);
}

registerPageAppLifecycle('shop', {
  resolveProtocol: resolveShopAppProtocol,
  hydrate(root) {
    cleanups.get(root)?.();
    cleanupShowcase(root);
    cleanups.set(root, hydrateShop(root));

    const showcaseMode = resolveShopShowcaseMode(root);
    if (showcaseMode === 'opt-in') {
      const state = { lifecycleAc: new AbortController(), stageAc: null, close: null };
      showcaseStates.set(root, state);
      attachShopCoverFlow(root, state);
    }
  },
  dispose(root) {
    cleanupShowcase(root);
    cleanups.get(root)?.();
    cleanups.delete(root);
  },
  getDocumentState(root, context) {
    const app = root?.matches?.('[data-app-root="shop"]') ? root : root?.querySelector('[data-app-root="shop"]');
    const chromeTitle = app?.querySelector('.shop-page-title')?.textContent.trim() || app?.dataset.shopChromeTitle || '商店';
    const siteTitle = app?.dataset.shopSiteTitle || '';
    return {
      title: siteTitle ? `${chromeTitle} - ${siteTitle}` : (context.documentTitle || chromeTitle),
      windowTitle: chromeTitle, windowSubtitle: '', windowVariant: 'shop'
    };
  }
});
