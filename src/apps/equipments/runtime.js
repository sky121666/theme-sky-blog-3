import { withRequestDeadline } from '../../shared/request-deadline.js';
import { createCatalogController } from '../../core/catalog/index.ts';
import { warnApiCall } from '../../shell/desktop-shell/runtime/shared/debug.js';

function readPaginationPage(doc, html, requestUrl, response) {
  const requested = new URL(requestUrl, window.location.href);
  const received = new URL(response.url || '', window.location.href);
  requested.searchParams.sort();
  received.searchParams.sort();
  const body = doc.body;
  const app = body?.querySelector('[data-app-root="equipments"]');
  const scroller = app?.querySelector('.equipments-stage-scroller');
  const trigger = scroller?.querySelector('[data-equipments-loadmore]');
  const empty = app?.querySelector('.equipments-empty [class*="lucide--archive-x"]');
  if (response.redirected || !response.url
    || requested.origin !== received.origin || requested.pathname !== received.pathname
    || requested.search !== received.search
    || !/<\/body>\s*<\/html>\s*$/i.test(html)
    || body?.dataset.errorPage !== 'false'
    || body.dataset.pageMode !== 'browser-equipments'
    || body.dataset.appId !== 'equipments' || body.dataset.windowVariant !== 'equipments'
    || !app?.querySelector('[data-app-props="equipments"]')
    || (!scroller && !empty)
    || (scroller && (!trigger || !trigger.querySelector('[data-equipments-scroll-sentinel]')))) {
    throw new Error('装备分页响应与请求地址或页面协议不符');
  }
  const cards = Array.from(scroller?.querySelectorAll(':scope > [data-equipment-card]') || []);
  if (scroller && !cards.length) throw new Error('装备分页响应缺少条目');
  return cards;
}

function nearestStageCard(cards, scroller) {
  const center = scroller.scrollTop + scroller.clientHeight / 2;
  const delta = card => card.offsetTop + card.offsetHeight / 2 - center;
  // The theme stacks direct children in normal block flow. Keep the original
  // scan for custom grid/flex layouts where DOM order need not match height.
  const style = getComputedStyle(scroller);
  if (style.display !== 'block' || style.writingMode !== 'horizontal-tb' || style.columnCount !== 'auto' || style.columnWidth !== 'auto') {
    let nearest = 0;
    let distance = Infinity;
    cards.forEach((card, index) => {
      const gap = Math.abs(delta(card));
      if (gap < distance) { distance = gap; nearest = index; }
    });
    return nearest;
  }

  // Find the first center at or below the viewport midpoint. Read live
  // geometry so height changes never invalidate a table of cached offsets.
  let low = 0, high = cards.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (delta(cards[mid]) < 0) low = mid + 1;
    else high = mid;
  }
  if (low === 0) return 0;
  if (low === cards.length || -delta(cards[low - 1]) <= delta(cards[low])) return low - 1;
  return low;
}

export function registerEquipmentsExplorer(Alpine) {
  Alpine.data('equipmentsExplorer', () => ({
    nextUrl: '',
    hasMore: false,
    loading: false,
    loadError: false,
    currentIndex: 0,
    itemCount: 0,
    _stageCards: null,
    _stageScroller: null,
    _stageTargetIndex: null,
    _stageInputHandler: null,
    _stageScrollHandler: null,
    _stageScrollFrame: null,
    _observer: null,
    _fallbackScrollHandler: null,
    _catalog: null,
    _paginationGeneration: 0,
    _destroyed: false,

    init() {
      this._destroyed = false;
      this.readPaginationState();
      const generation = this._paginationGeneration;
      this.$nextTick(() => {
        if (this._destroyed || generation !== this._paginationGeneration) return;
        this.readCards();
        this.installStageNavigation();
        this.installInfiniteLoader();
      });
    },

    destroy() {
      this._destroyed = true;
      this._paginationGeneration += 1;
      this._catalog?.destroy();
      this._catalog = null;
      this.loading = false;
      this._observer?.disconnect();
      this._observer = null;
      this.removeScrollFallback();
      const scroller = this._stageScroller;
      if (scroller && this._stageScrollHandler) scroller.removeEventListener('scroll', this._stageScrollHandler);
      if (scroller && this._stageInputHandler) {
        for (const event of ['wheel', 'pointerdown', 'keydown']) scroller.removeEventListener(event, this._stageInputHandler);
      }
      if (this._stageScrollFrame != null) cancelAnimationFrame(this._stageScrollFrame);
      this._stageCards = null;
      this._stageScroller = null;
      this._stageTargetIndex = null;
      this._stageInputHandler = null;
      this._stageScrollHandler = null;
      this._stageScrollFrame = null;
    },

    readCards() {
      this._stageScroller = this.$root.querySelector('.equipments-stage-scroller');
      this._stageCards = this._stageScroller?.querySelectorAll(':scope > [data-equipment-card]');
      this.itemCount = this._stageCards?.length ?? 0;
      this.currentIndex = Math.min(this.currentIndex, Math.max(0, this.itemCount - 1));
    },

    installStageNavigation() {
      const scroller = this._stageScroller;
      if (!scroller || this._stageScrollHandler) return;
      const onScroll = () => {
        if (this._stageScrollHandler !== onScroll || this._stageScrollFrame != null) return;
        this._stageScrollFrame = requestAnimationFrame(() => {
          if (this._stageScrollHandler !== onScroll || this._destroyed) return;
          this._stageScrollFrame = null;
          const nearest = nearestStageCard(this._stageCards, scroller);
          // A second button press starts at its previous destination, even mid-scroll.
          if (this._stageTargetIndex !== null && nearest !== this._stageTargetIndex) return;
          this._stageTargetIndex = null;
          this.currentIndex = nearest;
        });
      };
      this._stageScrollHandler = onScroll;
      scroller.addEventListener('scroll', this._stageScrollHandler, { passive: true });
      this._stageInputHandler = () => { this._stageTargetIndex = null; this._stageScrollHandler(); };
      for (const event of ['wheel', 'pointerdown', 'keydown']) scroller.addEventListener(event, this._stageInputHandler, { passive: true });
    },

    async stepEquipment(direction) {
      if (this._destroyed || this.loading) return;
      const next = this.currentIndex + direction;
      if (next < 0) return;
      if (next >= this.itemCount && this.hasMore) {
        const owner = this._stageScrollHandler;
        await this.loadNext();
        if (owner !== this._stageScrollHandler) return;
      }
      if (this._destroyed || next >= this.itemCount) return;
      const card = this._stageCards?.[next];
      const scroller = this._stageScroller;
      if (!card || !scroller) return;
      this._stageTargetIndex = next;
      this.currentIndex = next;
      scroller.scrollTo({ top: card.offsetTop, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    },

    readPaginationState() {
      const trigger = this.$root.querySelector('[data-equipments-loadmore]');
      this.nextUrl = trigger?.dataset.nextUrl || '';
      this.hasMore = Boolean(this.nextUrl);
      this.loadError = false;
      this._catalog?.destroy();
      this._catalog = null;
    },

    _ensureCatalogController() {
      if (this._catalog && this._catalog.getState().hasNext === this.hasMore) {
        return this._catalog;
      }
      this._catalog?.destroy();
      let pendingDoc = null;
      let pendingRequestUrl = '';
      let pendingGeneration = 0;
      const ownerRoot = this.$root;
      const isCurrent = () => !this._destroyed
        && pendingGeneration === this._paginationGeneration
        && this.$root === ownerRoot
        && this.nextUrl === pendingRequestUrl;

      this._catalog = createCatalogController({
        initialPage: 1,
        initialHasNext: this.hasMore,
        fetchPage: async ({ signal }) => {
          pendingRequestUrl = this.nextUrl;
          pendingGeneration = ++this._paginationGeneration;
          pendingDoc = null;
          const requestUrl = pendingRequestUrl;
          try {
            const { response, html } = await withRequestDeadline(async (deadlineSignal) => {
              const res = await fetch(requestUrl, {
                headers: { 'X-Requested-With': 'XMLHttpRequest' },
                signal: deadlineSignal
              });
              if (res.status !== 200) {
                throw new Error(`HTTP ${res.status}`);
              }
              return { response: res, html: await res.text() };
            }, { signal });
            if (!isCurrent()) {
              return { items: [], hasNext: this.hasMore };
            }
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const cards = readPaginationPage(doc, html, requestUrl, response);
            pendingDoc = doc;
            const nextTrigger = doc.querySelector?.('[data-equipments-loadmore]')
              ?? doc.body?.querySelector?.('[data-equipments-loadmore]')
              ?? null;
            return { items: cards, hasNext: Boolean(nextTrigger?.dataset?.nextUrl) };
          } catch (error) {
            if (error?.name !== 'AbortError' && isCurrent()) {
              warnApiCall('equipments', '装备下一页加载失败', {
                url: requestUrl,
                message: error?.message || String(error || ''),
                action: 'show-load-error',
                hint: '检查装备页面分页链接、HTML 片段中的 data-equipment-card 和接口返回状态。'
              });
            }
            throw error;
          }
        },
        onAppendItems: (cards, meta) => {
          if (!isCurrent() || !pendingDoc) return;
          const doc = pendingDoc;
          const generation = pendingGeneration;
          pendingDoc = null;
          this.appendCards(cards, meta.staggerDelaysMs);
          this.updatePaginationFrom(doc);
          this.$nextTick(() => {
            if (this._destroyed || generation !== this._paginationGeneration) return;
            this.checkScrollFallback();
          });
        },
        onStateChange: (state) => {
          if (this._destroyed || this.$root !== ownerRoot) return;
          this.loading = state.kind === 'loading-more' || state.kind === 'filtering';
          this.loadError = state.kind === 'error';
        }
      });
      return this._catalog;
    },

    installInfiniteLoader() {
      if (this._destroyed) return;
      const sentinel = this.$root.querySelector('[data-equipments-scroll-sentinel]');
      const scroller = this.$root.querySelector('.equipments-stage-scroller');
      if (!sentinel) return;

      if ('IntersectionObserver' in window) {
        this._observer?.disconnect();
        this._observer = new IntersectionObserver((entries) => {
          if (!this._destroyed && !this.loadError && entries[0]?.isIntersecting) {
            this.loadNext();
          }
        }, {
          root: scroller,
          rootMargin: '420px 0px'
        });
        this._observer.observe(sentinel);
      }

      this.installScrollFallback(scroller);
    },

    installScrollFallback(scroller) {
      if (this._destroyed) return;
      this.removeScrollFallback();
      if (!scroller) return;

      this._fallbackScrollHandler = () => this.checkScrollFallback();
      scroller.addEventListener('scroll', this._fallbackScrollHandler, { passive: true });
      this.checkScrollFallback();
    },

    checkScrollFallback() {
      if (this._destroyed || this.loadError) return;
      const scroller = this.$root.querySelector('.equipments-stage-scroller');
      if (!scroller) return;

      const distanceToBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      if (distanceToBottom < 520) {
        this.loadNext();
      }
    },

    removeScrollFallback() {
      const scroller = this.$root.querySelector('.equipments-stage-scroller');
      if (scroller && this._fallbackScrollHandler) {
        scroller.removeEventListener('scroll', this._fallbackScrollHandler);
      }
      this._fallbackScrollHandler = null;
    },

    appendCards(cards, staggerDelaysMs = []) {
      const loader = this.$root.querySelector('[data-equipments-loadmore]');
      if (!loader || !cards.length) return;

      cards.forEach((card, index) => {
        card.classList.add('equipment-hero-card--injected');
        const delayMs = staggerDelaysMs[index];
        if (typeof delayMs === 'number' && delayMs > 0 && card.style) {
          card.style.animationDelay = `${delayMs}ms`;
        }
        loader.before(card);
        window.Alpine?.initTree?.(card);
      });
      this.readCards();
      this.$root.dispatchEvent?.(new CustomEvent('equipments:cards-appended', { detail: { cards } }));
    },

    updatePaginationFrom(doc) {
      const nextTrigger = doc.querySelector('[data-equipments-loadmore]');
      this.nextUrl = nextTrigger?.dataset.nextUrl || '';
      this.hasMore = Boolean(this.nextUrl);

      const currentTrigger = this.$root.querySelector('[data-equipments-loadmore]');
      if (currentTrigger) {
        currentTrigger.dataset.nextUrl = this.nextUrl;
      }

      if (!this.hasMore) {
        this._observer?.disconnect();
        this._observer = null;
        this.removeScrollFallback();
      }
    },

    async loadNext() {
      if (this._destroyed || this.loading || !this.hasMore || !this.nextUrl) return;
      const catalog = this._ensureCatalogController();
      if (this.loadError) {
        await catalog.retry();
      } else {
        await catalog.loadNextPage();
      }
    }
  }));
}
