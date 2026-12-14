import { withRequestDeadline } from '../../shared/request-deadline.js';
import { warnApiCall } from '../../shell/desktop-shell/runtime/shared/debug.js';
import { isNavigationReady, navigate } from '../../core/navigation/client.js';
import { startBangumisStatusCounts } from './status-counts.js';

// The plugin filters before pagination. Replace the unfiltered entry once.
export function applyBangumisDefaultTab(tab, location) {
  if (!location?.href) return false;
  const url = new URL(location.href);
  if (!/^\/bangumis\/?$/.test(url.pathname) || url.searchParams.has('status')) return false;
  url.searchParams.set('status', tab === 'wish' ? '1' : tab === 'done' ? '3' : '2');
  if (isNavigationReady()) {
    void navigate(url.href, { history: 'replace' });
  } else {
    location.replace(url.href);
  }
  return true;
}

function normalize(value) {
  return String(value || '').trim().toLowerCase();
}

function matchesRequestedPage(requestUrl, responseUrl) {
  if (!responseUrl) return false;
  const requested = new URL(requestUrl, window.location.href);
  const received = new URL(responseUrl, window.location.href);
  requested.searchParams.sort();
  received.searchParams.sort();
  return requested.origin === received.origin
    && requested.pathname === received.pathname
    && requested.searchParams.toString() === received.searchParams.toString();
}

function readPaginationPage(doc, html) {
  const body = doc.body;
  const app = body?.querySelector('[data-app-root="bangumis"]');
  const scroller = app?.querySelector('.bangumis-main-scroll');
  const list = scroller?.querySelector('.bangumis-list');
  const trigger = scroller?.querySelector('[data-bangumis-loadmore]');
  const sentinel = trigger?.querySelector('[data-bangumis-scroll-sentinel]');
  const empty = scroller?.querySelector('.bangumis-empty:not(.bangumis-empty--inline)');

  if (!/<\/body>\s*<\/html>\s*$/i.test(html)
    || body?.dataset.errorPage !== 'false'
    || body.dataset.pageMode !== 'browser-bangumis'
    || body.dataset.appId !== 'bangumis'
    || body.dataset.windowVariant !== 'bangumis'
    || !app?.querySelector('[data-app-props="bangumis"]')
    || (!list && !empty)
    || (list && (!trigger || !sentinel))
    || (!list && trigger)) {
    throw new Error('追番分页响应缺少完整页面协议或加载节点');
  }

  const cards = Array.from(list?.querySelectorAll(':scope > [data-bangumi-card]') || []);
  if (list && !cards.length) {
    throw new Error('追番分页响应缺少条目');
  }
  return cards;
}

export function registerBangumisExplorer(Alpine) {
  Alpine.data('bangumisExplorer', createBangumisExplorer);
}

function createBangumisExplorer() {
  // Keep DOM and derived search data outside Alpine's reactive graph.
  let cards;
  let texts;
  let query;
  let keyword;
  let count;
  let scroller;
  let frame = null;
  let observer;
  let mount = 0;

  function resetSearch() {
    cards = null;
    texts = new WeakMap();
    query = null;
    count = undefined;
  }

  function searchTerm(value) {
    if (query !== value) {
      query = value;
      keyword = normalize(value);
      count = undefined;
    }
    return keyword;
  }

  function matches(card, term) {
    let text = texts.get(card);
    if (text === undefined) {
      const data = card.dataset;
      text = [data.bangumiTitle, data.bangumiType, data.bangumiArea, data.bangumiDescription]
        .map(normalize).join(' ');
      texts.set(card, text);
    }
    return text.includes(term);
  }

  resetSearch();
  return {
    searchQuery: '',
    nextUrl: '',
    hasMore: false,
    loading: false,
    loadError: false,
    loadedCount: 0,
    _fallbackScrollHandler: null,
    _paginationController: null,
    _paginationGeneration: 0,
    _statusCounts: null,
    _destroyed: false,

    init() {
      this.destroy();
      if (applyBangumisDefaultTab(this.$root.dataset.defaultTab, globalThis.location)) return;
      this._destroyed = false;
      this._statusCounts = startBangumisStatusCounts(this.$root, {
        typeNum: this.$root.dataset.bangumisCurrentType
      });
      this.readPaginationState();
      cards = Array.from(this.$root.querySelectorAll('[data-bangumi-card]'));
      this.loadedCount = cards.length;
      const owner = mount;
      this.$nextTick(() => {
        if (this._destroyed || owner !== mount) return;
        this.installInfiniteLoader();
      });
    },

    destroy() {
      mount++;
      this._destroyed = true;
      resetSearch();
      this._statusCounts?.cancel();
      this._statusCounts = null;
      this._paginationGeneration += 1;
      this._paginationController?.abort();
      this._paginationController = null;
      this.loading = false;
      this.removeScrollFallback();
    },

    readPaginationState() {
      const trigger = this.$root.querySelector('[data-bangumis-loadmore]');
      this.nextUrl = trigger?.dataset.nextUrl || '';
      this.hasMore = Boolean(this.nextUrl);
      this.loadError = false;
    },

    shouldShowItem(item) {
      return !item || !this.searchQuery || matches(item, searchTerm(this.searchQuery));
    },

    visibleCount() {
      // Appended HTML is not an Alpine dependency; track its arrival explicitly.
      void this.loadedCount;
      const items = cards ?? this.$root.querySelectorAll('[data-bangumi-card]');
      const term = searchTerm(this.searchQuery);
      if (!term) return items.length;
      if (cards && count !== undefined) return count;
      let total = 0;
      for (const item of items) {
        if (matches(item, term)) total++;
      }
      if (cards) count = total;
      return total;
    },

    clearSearch() {
      const owner = mount;
      this.searchQuery = '';
      this.$nextTick(() => {
        if (!this._destroyed && owner === mount && !this.searchQuery)
          this.$root.querySelector('.bangumis-search')?.focus({ preventScroll: true });
      });
    },

    installInfiniteLoader() {
      if (this._destroyed) return;
      const sentinel = this.$root.querySelector('[data-bangumis-scroll-sentinel]');
      if (!sentinel || !this.hasMore) {
        this.removeScrollFallback();
        return;
      }
      const root = this.$root.querySelector('.bangumis-main-scroll');
      this.installScrollFallback(root);
      if (typeof window.IntersectionObserver !== 'function') return;

      const current = new window.IntersectionObserver((entries) => {
        if (observer === current && this.canAutoLoad() && entries[0]?.isIntersecting) {
          this.loadNext();
        }
      }, {
        root,
        rootMargin: '360px 0px'
      });
      observer = current;
      current.observe(sentinel);
    },

    canAutoLoad() {
      return !this._destroyed && !this.loading && !this.loadError && this.hasMore && Boolean(this.nextUrl);
    },

    installScrollFallback(root) {
      if (this._destroyed) return;
      this.removeScrollFallback();
      if (!root) return;

      scroller = root;
      const onScroll = () => {
        if (this._fallbackScrollHandler !== onScroll || frame !== null || !this.canAutoLoad()) return;
        frame = window.requestAnimationFrame(() => {
          if (this._fallbackScrollHandler !== onScroll) return;
          frame = null;
          this.checkScrollFallback();
        });
      };
      this._fallbackScrollHandler = onScroll;
      scroller.addEventListener('scroll', onScroll, { passive: true });
      this.checkScrollFallback();
    },

    checkScrollFallback() {
      if (!this.canAutoLoad() || !scroller) return;
      const distanceToBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      if (distanceToBottom < 420) {
        this.loadNext();
      }
    },

    removeScrollFallback() {
      observer?.disconnect();
      observer = null;
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      if (scroller && this._fallbackScrollHandler) {
        scroller.removeEventListener('scroll', this._fallbackScrollHandler);
      }
      scroller = null;
      this._fallbackScrollHandler = null;
    },

    appendCards(incoming) {
      const list = this.$root.querySelector('.bangumis-list');
      if (!list || !incoming.length) return;

      incoming.forEach((card) => {
        card.classList.add('bangumi-card--injected');
        list.appendChild(card);
        cards?.push(card);
        if (count !== undefined && matches(card, keyword)) count++;
        window.Alpine?.initTree?.(card);
      });
      this.loadedCount = cards?.length ?? this.$root.querySelectorAll('[data-bangumi-card]').length;
    },

    updatePaginationFrom(doc) {
      const nextTrigger = doc.querySelector('[data-bangumis-loadmore]');
      this.nextUrl = nextTrigger?.dataset.nextUrl || '';
      this.hasMore = Boolean(this.nextUrl);

      const currentTrigger = this.$root.querySelector('[data-bangumis-loadmore]');
      if (currentTrigger) {
        currentTrigger.dataset.nextUrl = this.nextUrl;
      }

      if (!this.hasMore) {
        this.removeScrollFallback();
      }
    },

    async loadNext() {
      if (this._destroyed || this.loading || !this.hasMore || !this.nextUrl) return;

      this.loading = true;
      this.loadError = false;
      const requestUrl = this.nextUrl;
      const requestRoot = this.$root;
      const generation = ++this._paginationGeneration;
      const controller = new AbortController();
      this._paginationController = controller;

      const isCurrentRequest = () => !this._destroyed
        && generation === this._paginationGeneration
        && this._paginationController === controller
        && this.$root === requestRoot
        && this.nextUrl === requestUrl;

      try {
        const { response, html } = await withRequestDeadline(async (signal) => {
          const response = await fetch(requestUrl, {
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
            signal
          });
          if (response.status !== 200) {
            throw new Error(`HTTP ${response.status}`);
          }

          return { response, html: await response.text() };
        }, { signal: controller.signal });
        if (!isCurrentRequest()) return;
        if (!matchesRequestedPage(requestUrl, response.url)) {
          throw new Error('追番分页响应与请求地址不符');
        }
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const cards = readPaginationPage(doc, html);

        this.appendCards(cards);
        this.updatePaginationFrom(doc);
        this.$nextTick(() => {
          if (this._destroyed || generation !== this._paginationGeneration) return;
          this.checkScrollFallback();
        });
      } catch (error) {
        if (error?.name === 'AbortError' || !isCurrentRequest()) return;
        this.loadError = true;
        warnApiCall('bangumis', '追番下一页加载失败', {
          url: requestUrl,
          message: error?.message || String(error || ''),
          action: 'show-load-error',
          hint: '检查追番插件页面分页链接、HTML 片段中的 data-bangumi-card 和接口返回状态。'
        });
      } finally {
        if (this._paginationController === controller) {
          this._paginationController = null;
          this.loading = false;
        }
      }
    }
  };
}
