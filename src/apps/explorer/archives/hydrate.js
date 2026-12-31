import { registerArchiveExplorer } from './runtime.js';
import { resolveExplorerArchivesProtocol } from './protocol.js';
import { queuePageAppRegistrar, registerPageAppLifecycle } from '../../../shared/page-app-bridge.js';
import { invokeAlpineDestroyHooks } from '../../../shared/alpine-destroy.js';
import { hasOpenTopLayerOverlay } from '../../../core/overlay/top-layer.js';

queuePageAppRegistrar((Alpine) => { registerArchiveExplorer(Alpine); });

const YEAR_LABEL = 'content.halo.run/archive-year';
const MONTH_LABEL = 'content.halo.run/archive-month';
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 8;
const ARCHIVE_PAGE_SIZE = 100;
const ARCHIVE_MAX_PAGES = 20;
const ARCHIVE_FETCH_CONCURRENCY = 3;
const SAFE_URL_RE = /^(?:https?:\/\/|\/(?!\/))/i;

const lifecycleStates = new WeakMap();
const snapshotCache = new Map();

export function clearTimeMachineSnapshotCache() {
  snapshotCache.clear();
}

export function isSafeShowcaseUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return trimmed.length > 0 && SAFE_URL_RE.test(trimmed);
}

function normalizeYearMonth(post) {
  const labels = post?.metadata?.labels || {};
  const labelYear = String(labels[YEAR_LABEL] || post?.year || '').trim();
  const labelMonth = String(labels[MONTH_LABEL] || post?.month || '').trim().padStart(2, '0');
  if (/^\d{4}$/.test(labelYear) && /^(0[1-9]|1[0-2])$/.test(labelMonth)) {
    return { year: labelYear, month: labelMonth };
  }
  const rawDate = String(post?.spec?.publishTime || post?.date || '').trim();
  const match = rawDate.match(/^(\d{4})[-./](\d{1,2})(?:[-./](\d{1,2}))?/);
  if (match) {
    const year = match[1];
    const month = match[2].padStart(2, '0');
    if (/^(0[1-9]|1[0-2])$/.test(month)) {
      return { year, month };
    }
  }
  const parsed = Date.parse(rawDate);
  if (Number.isFinite(parsed)) {
    const dt = new Date(parsed);
    return {
      year: String(dt.getFullYear()),
      month: String(dt.getMonth() + 1).padStart(2, '0')
    };
  }
  return null;
}

function formatPostDate(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (/^\d{4}\.\d{2}\.\d{2}$/.test(value)) return value;
  const match = value.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  if (match) {
    return `${match[1]}.${match[2].padStart(2, '0')}.${match[3].padStart(2, '0')}`;
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return '';
  const dt = new Date(parsed);
  return `${dt.getFullYear()}.${String(dt.getMonth() + 1).padStart(2, '0')}.${String(dt.getDate()).padStart(2, '0')}`;
}

export function groupPostsIntoTimeMachineSnapshots(posts = []) {
  if (!Array.isArray(posts) || posts.length === 0) return [];
  const groups = new Map();
  const seen = new Set();

  for (const post of posts) {
    if (!post || typeof post !== 'object') continue;
    const ym = normalizeYearMonth(post);
    if (!ym) continue;

    const rawTitle = String(post?.spec?.title ?? post?.title ?? '').trim();
    const rawHref = String(post?.status?.permalink ?? post?.href ?? '').trim();
    const safeHref = isSafeShowcaseUrl(rawHref) ? rawHref : '';
    const uniqueKey = String(post?.metadata?.name || post?.key || `${ym.year}-${ym.month}:${safeHref || rawHref}:${rawTitle}`);
    if (seen.has(uniqueKey)) continue;
    seen.add(uniqueKey);

    const rawDate = String(post?.spec?.publishTime ?? post?.date ?? '').trim();
    const parsedTime = Date.parse(rawDate);
    const sortTime = Number.isFinite(parsedTime) ? parsedTime : 0;
    const date = formatPostDate(rawDate) || `${ym.year}.${ym.month}`;
    const excerpt = String(post?.status?.excerpt ?? post?.excerpt ?? '').trim();
    const title = rawTitle || '未命名文章';

    const key = `${ym.year}-${ym.month}`;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = {
        key,
        year: ym.year,
        month: ym.month,
        label: `${ym.year} 年 ${ym.month} 月`,
        shortLabel: `${ym.year}.${ym.month}`,
        posts: []
      };
      groups.set(key, bucket);
    }
    bucket.posts.push({ title, href: safeHref, date, excerpt, _sortTime: sortTime });
  }

  return [...groups.values()]
    .sort((a, b) => b.key.localeCompare(a.key))
    .map((group) => ({
      ...group,
      posts: group.posts
        .sort((a, b) => (b._sortTime - a._sortTime) || b.date.localeCompare(a.date))
        .map(({ _sortTime, ...item }) => item)
    }));
}

function readCachedSnapshots(cacheKey) {
  const entry = snapshotCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.at > CACHE_TTL_MS) {
    snapshotCache.delete(cacheKey);
    return null;
  }
  return entry.snapshots;
}

function writeCachedSnapshots(cacheKey, snapshots) {
  if (snapshotCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = snapshotCache.keys().next().value;
    if (oldest !== undefined) snapshotCache.delete(oldest);
  }
  snapshotCache.set(cacheKey, { at: Date.now(), snapshots });
}

function collectFallbackDomPosts(workspace) {
  const nodes = Array.from(workspace?.querySelectorAll?.('[data-archive-post-option]') || []);
  return nodes.map((node) => {
    const monthKey = String(node.dataset?.parentMonthKey || '');
    const [year = '', month = ''] = monthKey.split('-');
    return {
      key: node.dataset?.postKey || '',
      year,
      month,
      title: node.dataset?.postTitle || node.querySelector?.('.archive-entry-title')?.textContent?.trim() || '',
      href: node.getAttribute?.('href') || '',
      date: node.dataset?.postDate || '',
      excerpt: node.dataset?.postExcerpt || ''
    };
  });
}

function validateArchivePagePayload(data, { page, pageSize, expectedTotal }) {
  if (!data || typeof data !== 'object') return null;
  if (data.total === 0 && data.page === 0 && data.size === 0 && Array.isArray(data.items)
    && data.items.length === 0 && (expectedTotal == null || expectedTotal === 0)) {
    return { items: [], total: 0, totalPages: 0 };
  }
  if (!Array.isArray(data.items)) return null;
  if (Number.isSafeInteger(data.total) && data.total >= 0) {
    if (expectedTotal != null && data.total !== expectedTotal) return null;
    if (Number.isSafeInteger(data.page) && data.page !== page) return null;
    if (Number.isSafeInteger(data.size) && data.size !== pageSize) return null;
    const totalPages = Math.ceil(data.total / pageSize);
    if (Number.isSafeInteger(data.totalPages) && data.totalPages !== totalPages) return null;
    const expectedCount = Math.max(0, Math.min(pageSize, data.total - (page - 1) * pageSize));
    if (data.items.length !== expectedCount) return null;
    if (typeof data.hasNext === 'boolean' && data.hasNext !== (page < totalPages)) return null;
    return { items: data.items, total: data.total, totalPages };
  }
  return {
    items: data.items,
    total: null,
    totalPages: data.hasNext ? page + 1 : page
  };
}

export async function loadAllArchivePosts(catalogUrl, {
  signal,
  fetchImpl = typeof fetch === 'function' ? fetch : null,
  pageSize = ARCHIVE_PAGE_SIZE,
  maxPages = ARCHIVE_MAX_PAGES,
  concurrency = ARCHIVE_FETCH_CONCURRENCY,
  baseOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
} = {}) {
  if (!catalogUrl || typeof fetchImpl !== 'function') {
    return { items: [], complete: false, truncated: false, total: 0 };
  }
  const fetchPage = async (page) => {
    const endpoint = new URL(catalogUrl, baseOrigin);
    endpoint.searchParams.set('page', String(page));
    endpoint.searchParams.set('size', String(pageSize));
    endpoint.searchParams.delete('sort');
    endpoint.searchParams.append('sort', 'spec.publishTime,desc');
    endpoint.searchParams.append('sort', 'metadata.name,desc');
    endpoint.searchParams.append('fieldSelector', 'status.hideFromList!=true');
    const res = await fetchImpl(endpoint.toString(), {
      signal,
      credentials: 'same-origin',
      headers: { Accept: 'application/json' }
    });
    if (!res?.ok) throw new Error(`archive catalog HTTP ${res?.status ?? 0}`);
    return res.json();
  };

  const firstRaw = await fetchPage(1);
  const first = validateArchivePagePayload(firstRaw, { page: 1, pageSize, expectedTotal: null });
  if (!first) return { items: [], complete: false, truncated: false, total: 0 };
  if (first.total === 0 || first.totalPages === 0) {
    return { items: [], complete: true, truncated: false, total: 0 };
  }

  // Fallback sequential crawl when backend omits numeric total count
  if (first.total === null) {
    const items = [...first.items];
    let page = 1;
    let hasMore = Boolean(firstRaw?.hasNext);
    while (hasMore && page < maxPages) {
      page += 1;
      const raw = await fetchPage(page);
      const parsed = validateArchivePagePayload(raw, { page, pageSize, expectedTotal: null });
      if (!parsed) return { items, complete: false, truncated: false, total: items.length };
      items.push(...parsed.items);
      hasMore = Boolean(raw?.hasNext) && parsed.items.length > 0;
    }
    return { items, complete: !hasMore, truncated: hasMore, total: items.length };
  }

  const targetPages = Math.min(first.totalPages, maxPages);
  const truncated = first.totalPages > maxPages;
  const pages = new Array(targetPages);
  pages[0] = first.items;

  if (targetPages > 1) {
    let nextPage = 2;
    let failed = false;
    const workerCount = Math.min(concurrency, targetPages - 1);
    await Promise.all(Array.from({ length: workerCount }, async () => {
      while (!failed && nextPage <= targetPages) {
        if (signal?.aborted) throw signal.reason || new DOMException('Aborted', 'AbortError');
        const currentPage = nextPage++;
        const raw = await fetchPage(currentPage);
        const parsed = validateArchivePagePayload(raw, {
          page: currentPage,
          pageSize,
          expectedTotal: first.total
        });
        if (!parsed) {
          failed = true;
          return;
        }
        pages[currentPage - 1] = parsed.items;
      }
    }));
    if (failed || pages.some((bucket) => !Array.isArray(bucket))) {
      return {
        items: pages.flat().filter(Boolean),
        complete: false,
        truncated: false,
        total: first.total
      };
    }
  }

  return {
    items: pages.flat(),
    complete: !truncated,
    truncated,
    total: first.total
  };
}

export async function loadTimeMachineSnapshots(workspace, signal, options = {}) {
  const catalogUrl = workspace?.dataset?.archiveCatalogUrl || '';
  const catalogScope = workspace?.dataset?.archiveCatalogScope || 'anonymous';
  const cacheKey = `${catalogScope}|${catalogUrl}`;
  if (catalogUrl && (options.fetchImpl || typeof fetch === 'function')) {
    const cached = readCachedSnapshots(cacheKey);
    if (cached) return { snapshots: cached, complete: true, truncated: false, total: cached.reduce((sum, g) => sum + g.posts.length, 0), partial: false };
    try {
      const result = await loadAllArchivePosts(catalogUrl, { signal, ...options });
      const grouped = groupPostsIntoTimeMachineSnapshots(result.items);
      if (result.complete && grouped.length > 0) {
        writeCachedSnapshots(cacheKey, grouped);
      }
      if (grouped.length > 0) {
        return {
          snapshots: grouped,
          complete: result.complete,
          truncated: result.truncated,
          total: result.total || result.items.length,
          partial: !result.complete && !result.truncated
        };
      }
    } catch (error) {
      if (error?.name === 'AbortError' || signal?.aborted) throw error;
    }
  }
  const fallback = groupPostsIntoTimeMachineSnapshots(collectFallbackDomPosts(workspace));
  return { snapshots: fallback, complete: false, truncated: false, total: fallback.reduce((sum, g) => sum + g.posts.length, 0), partial: true };
}

function makeIcon(className) {
  const span = document.createElement('span');
  span.className = className;
  span.setAttribute('aria-hidden', 'true');
  return span;
}

function renderStatusMessage(stage, text) {
  stage.replaceChildren();
  const bar = document.createElement('div');
  bar.className = 'archive-tm-bar';

  const heading = document.createElement('div');
  heading.className = 'archive-tm-heading';
  heading.append(makeIcon('icon-[lucide--history]'), Object.assign(document.createElement('span'), { textContent: '时光机' }));

  const exitBtn = document.createElement('button');
  exitBtn.type = 'button';
  exitBtn.className = 'archive-tm-btn';
  exitBtn.setAttribute('data-archive-tm-exit', '');
  exitBtn.append(makeIcon('icon-[lucide--x]'), Object.assign(document.createElement('span'), { textContent: '退出' }));

  bar.append(heading, exitBtn);

  const msg = document.createElement('p');
  msg.className = 'archive-tm-status';
  msg.textContent = text;

  stage.append(bar, msg);
}

function syncSidebarYearHighlight(workspace, year) {
  const items = Array.from(workspace?.querySelectorAll?.('[data-archive-year-option]') || []);
  for (const item of items) {
    const matched = Boolean(year) && item.dataset?.year === year;
    item.classList.toggle('is-active', matched);
    if (matched) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
}

function buildTimeMachineStage(stage, snapshots) {
  stage.replaceChildren();

  const bar = document.createElement('header');
  bar.className = 'archive-tm-bar';

  const heading = document.createElement('div');
  heading.className = 'archive-tm-heading';
  const activeLabelEl = document.createElement('span');
  activeLabelEl.className = 'archive-tm-active-label';
  activeLabelEl.textContent = snapshots[0].label;
  const counterEl = document.createElement('span');
  counterEl.className = 'archive-tm-counter';
  counterEl.textContent = `1 / ${snapshots.length}`;
  heading.append(makeIcon('icon-[lucide--history]'), activeLabelEl, counterEl);

  const actions = document.createElement('div');
  actions.className = 'archive-tm-actions';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'archive-tm-btn';
  prevBtn.setAttribute('aria-label', '更晚月份');
  prevBtn.append(
    makeIcon('icon-[lucide--chevron-up]'),
    Object.assign(document.createElement('span'), { className: 'archive-tm-btn-label', textContent: '更晚' })
  );

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'archive-tm-btn';
  nextBtn.setAttribute('aria-label', '更早月份');
  nextBtn.append(
    makeIcon('icon-[lucide--chevron-down]'),
    Object.assign(document.createElement('span'), { className: 'archive-tm-btn-label', textContent: '更早' })
  );

  const exitBtn = document.createElement('button');
  exitBtn.type = 'button';
  exitBtn.className = 'archive-tm-btn';
  exitBtn.setAttribute('data-archive-tm-exit', '');
  exitBtn.setAttribute('aria-label', '退出时光机视图');
  exitBtn.append(
    makeIcon('icon-[lucide--x]'),
    Object.assign(document.createElement('span'), { className: 'archive-tm-btn-label', textContent: '退出' })
  );

  actions.append(prevBtn, nextBtn, exitBtn);
  bar.append(heading, actions);

  const body = document.createElement('div');
  body.className = 'archive-tm-body';

  const deck = document.createElement('div');
  deck.className = 'archive-tm-deck';

  for (const snapshot of snapshots) {
    const card = document.createElement('article');
    card.setAttribute('data-time-machine-layer', '');
    card.setAttribute('data-year', snapshot.year);
    card.setAttribute('data-month-key', snapshot.key);

    const head = document.createElement('header');
    head.className = 'archive-tm-card-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'archive-tm-card-title';
    const dots = document.createElement('span');
    dots.className = 'archive-tm-card-dots';
    dots.setAttribute('aria-hidden', 'true');
    dots.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
    const titleText = document.createElement('span');
    titleText.textContent = snapshot.label;
    titleWrap.append(dots, titleText);

    const count = document.createElement('span');
    count.className = 'archive-tm-card-count';
    count.textContent = `${snapshot.posts.length} 篇`;

    head.append(titleWrap, count);

    const list = document.createElement('div');
    list.className = 'archive-tm-card-list';
    list.setAttribute('data-tm-card-scroll', '');

    for (const post of snapshot.posts) {
      const row = post.href ? document.createElement('a') : document.createElement('div');
      row.className = 'archive-tm-post';
      if (post.href) row.setAttribute('href', post.href);

      const copy = document.createElement('div');
      copy.className = 'archive-tm-post-copy';

      const postTitle = document.createElement('span');
      postTitle.className = 'archive-tm-post-title';
      postTitle.textContent = post.title;
      copy.append(postTitle);

      if (post.excerpt) {
        const excerpt = document.createElement('span');
        excerpt.className = 'archive-tm-post-excerpt';
        excerpt.textContent = post.excerpt;
        copy.append(excerpt);
      }

      const time = document.createElement('time');
      time.className = 'archive-tm-post-date';
      time.textContent = post.date;

      row.append(copy, time);
      list.append(row);
    }

    card.append(head, list);
    deck.append(card);
  }

  const rail = document.createElement('nav');
  rail.className = 'archive-tm-rail';
  rail.setAttribute('aria-label', '归档月份刻度');

  const ticks = snapshots.map((snapshot, index) => {
    const tick = document.createElement('button');
    tick.type = 'button';
    tick.className = 'archive-tm-tick';
    tick.textContent = snapshot.shortLabel;
    tick.setAttribute('data-tm-tick-index', String(index));
    tick.setAttribute('aria-label', `跳转到 ${snapshot.label}`);
    rail.append(tick);
    return tick;
  });

  body.append(deck, rail);

  const hint = document.createElement('p');
  hint.className = 'archive-tm-hint';
  hint.textContent = '滚轮或 ↑ / ↓ 切换月份 · Esc 退出时光机';

  stage.append(bar, body, hint);

  return { activeLabelEl, counterEl, prevBtn, nextBtn, ticks, hint };
}

// 时间机入口完全由主题配置开关决定：模板在关闭时不渲染 toggle，
// 这里再做一次防御性判定，避免 Swup 局部切页残留的静态标记触发展示资源加载。
export function resolveArchiveShowcaseMode(root) {
  const workspace = root?.querySelector?.('.archive-workspace');
  if (!workspace?.querySelector?.('[data-archive-tm-toggle]')) return 'off';
  if (workspace.querySelector('[data-time-machine-active="true"], [data-time-machine-stage]')) return 'cold';
  return 'opt-in';
}

// 后台 pages.archives.default_view = time-machine 时，由既有挂载路径自动展开时光机。
// enable_time_machine=false 时模板不渲染入口，resolver 返回 'off'，不会走到这里。
export function shouldAutoOpenTimeMachine(workspace) {
  return workspace?.dataset?.archiveDefaultView === 'time-machine';
}

function attachOptInTimeMachine(root, state) {
  const workspace = root?.querySelector?.('.archive-workspace');
  const toggleBtn = workspace?.querySelector?.('[data-archive-tm-toggle]');
  const columns = workspace?.querySelector?.('.archive-columns');
  const stage = workspace?.querySelector?.('[data-archive-tm-container]');
  if (!workspace || !toggleBtn || !columns || !stage) return;

  let isOpen = false;
  let openSeq = 0;
  let activeHandle = null;
  let activeSnapshots = [];
  let savedSidebarYear = '';

  const close = ({ restoreFocus = false, restoreSidebar = true } = {}) => {
    openSeq += 1;
    state.stageAc?.abort();
    state.stageAc = null;
    activeHandle = null;
    activeSnapshots = [];
    if (isOpen || !stage.hidden) {
      stage.removeAttribute('data-time-machine-stage');
      stage.hidden = true;
      stage.replaceChildren();
      columns.hidden = false;
      toggleBtn.classList.remove('is-active');
      toggleBtn.setAttribute('aria-pressed', 'false');
      toggleBtn.setAttribute('aria-expanded', 'false');
      if (restoreSidebar) {
        syncSidebarYearHighlight(workspace, savedSidebarYear);
      }
    }
    savedSidebarYear = '';
    isOpen = false;
    if (restoreFocus && toggleBtn.isConnected) {
      toggleBtn.focus({ preventScroll: true });
    }
  };

  state.close = close;

  const open = async ({ auto = false } = {}) => {
    if (isOpen) {
      close({ restoreFocus: true });
      return;
    }
    const seq = ++openSeq;
    const ac = new AbortController();
    state.stageAc?.abort();
    state.stageAc = ac;
    isOpen = true;
    savedSidebarYear = workspace.querySelector?.('[data-archive-year-option].is-active')?.dataset?.year
      || workspace.dataset?.activeYear
      || '';

    toggleBtn.classList.add('is-active');
    toggleBtn.setAttribute('aria-pressed', 'true');
    toggleBtn.setAttribute('aria-expanded', 'true');
    columns.hidden = true;
    stage.hidden = false;
    renderStatusMessage(stage, '正在准备时光机归档…');
    const focusAtOpen = document.activeElement;

    stage.addEventListener('click', (event) => {
      if (event.target.closest?.('[data-archive-tm-exit]')) close({ restoreFocus: true });
    }, { signal: ac.signal });

    workspace.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !isOpen || event.defaultPrevented) return;
      if (hasOpenTopLayerOverlay(document)) return;
      event.preventDefault();
      close({ restoreFocus: true });
    }, { signal: ac.signal });

    try {
      const [mod, , loaded] = await Promise.all([
        import('../../../core/showcase/time-machine.ts'),
        typeof document !== 'undefined' ? import('../../../core/showcase/time-machine.css') : null,
        loadTimeMachineSnapshots(workspace, ac.signal)
      ]);
      if (ac.signal.aborted || state.lifecycleAc.signal.aborted || seq !== openSeq) return;
      const snapshots = loaded?.snapshots || [];
      if (!snapshots.length) {
        renderStatusMessage(stage, '当前暂无可展示的归档快照。');
        return;
      }

      activeSnapshots = snapshots;
      const activeMonthKey = workspace.dataset?.activeMonthKey || '';
      const matchedIdx = activeMonthKey
        ? snapshots.findIndex((item) => item.key === activeMonthKey)
        : -1;
      const initialIndex = matchedIdx >= 0 ? matchedIdx : 0;

      const focusMovedAway = document.activeElement !== focusAtOpen && !stage.contains(document.activeElement);
      const ui = buildTimeMachineStage(stage, snapshots);
      const loadedPostCount = snapshots.reduce((sum, group) => sum + group.posts.length, 0);
      if (loaded.truncated) {
        ui.hint.textContent = `已展示最近 ${loadedPostCount} / ${loaded.total} 篇文章 · 滚轮或 ↑ / ↓ 切换月份 · Esc 退出`;
      } else if (loaded.partial) {
        ui.hint.textContent = '部分历史归档暂未加载完整 · 滚轮或 ↑ / ↓ 切换月份 · Esc 退出';
      }
      stage.setAttribute('data-time-machine-stage', '');

      let selectedIndex = -1;
      const syncUi = (index) => {
        const current = snapshots[index];
        if (!current || selectedIndex === index) return;
        const previous = ui.ticks[selectedIndex];
        previous?.classList.remove('is-active');
        previous?.removeAttribute('aria-current');
        if (snapshots[selectedIndex]?.year !== current.year) {
          syncSidebarYearHighlight(workspace, current.year);
        }
        selectedIndex = index;
        ui.activeLabelEl.textContent = current.label;
        ui.counterEl.textContent = `${index + 1} / ${snapshots.length}`;
        ui.prevBtn.disabled = index <= 0;
        ui.nextBtn.disabled = index >= snapshots.length - 1;
        const tick = ui.ticks[index];
        tick.classList.add('is-active');
        tick.setAttribute('aria-current', 'true');
        tick.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      };

      const handle = mod.mountTimeMachineArchive(stage, {
        signal: ac.signal,
        initialIndex,
        wheelCooldownMs: 140,
        onChange: syncUi
      });
      activeHandle = handle;

      ui.prevBtn.addEventListener('click', () => handle.setActiveIndex(handle.getActiveIndex() - 1), { signal: ac.signal });
      ui.nextBtn.addEventListener('click', () => handle.setActiveIndex(handle.getActiveIndex() + 1), { signal: ac.signal });
      stage.addEventListener('click', (event) => {
        const tick = event.target.closest?.('[data-tm-tick-index]');
        if (tick) handle.setActiveIndex(Number(tick.dataset.tmTickIndex));
      }, { signal: ac.signal });

      // 异步加载期间用户可能已经转到别处。默认展开也保留原焦点。
      if (focusMovedAway) return;
      if (!auto) stage.focus({ preventScroll: true });
    } catch (error) {
      if (error?.name === 'AbortError' || ac.signal.aborted || seq !== openSeq) return;
      renderStatusMessage(stage, '时光机视图加载失败，请重试。');
    }
  };

  toggleBtn.addEventListener('click', () => { void open(); }, { signal: state.lifecycleAc.signal });

  workspace.addEventListener('click', (event) => {
    if (!isOpen || !activeHandle) return;
    const yearLink = event.target?.closest?.('[data-archive-year-option]');
    if (!yearLink) return;
    const targetYear = yearLink.dataset?.year || '';
    const idx = activeSnapshots.findIndex((item) => item.year === targetYear);
    if (idx >= 0) {
      event.preventDefault();
      event.stopPropagation();
      activeHandle.setActiveIndex(idx);
    } else {
      close({ restoreFocus: false, restoreSidebar: false });
    }
  }, { signal: state.lifecycleAc.signal, capture: true });

  // 后台设为默认时光机时自动展开；不抢焦点，Swup/离页仍由 lifecycleAc 统一 abort。
  if (shouldAutoOpenTimeMachine(workspace)) void open({ auto: true });
}

function cleanupRoot(root) {
  const prev = lifecycleStates.get(root);
  if (!prev) return;
  prev.close?.({ restoreFocus: false, restoreSidebar: false });
  prev.stageAc?.abort();
  prev.lifecycleAc?.abort();
  lifecycleStates.delete(root);
}

registerPageAppLifecycle('explorer-archives', {
  resolveProtocol: resolveExplorerArchivesProtocol,
  hydrate(root) {
    cleanupRoot(root);
    const state = { lifecycleAc: new AbortController(), stageAc: null, close: null };
    lifecycleStates.set(root, state);

    const showcaseMode = resolveArchiveShowcaseMode(root);
    if (showcaseMode === 'cold') {
      const ac = new AbortController();
      state.stageAc = ac;
      void Promise.all([
        import('../../../core/showcase/time-machine.ts'),
        typeof document !== 'undefined' ? import('../../../core/showcase/time-machine.css') : null
      ]).then(([mod]) => {
        const stage = root.querySelector('[data-time-machine-stage]') || root;
        if (!ac.signal.aborted) {
          mod.mountTimeMachineArchive(stage, { signal: ac.signal });
        }
      });
    } else if (showcaseMode === 'opt-in') {
      attachOptInTimeMachine(root, state);
    }

    return null;
  },
  dispose(root) {
    cleanupRoot(root);
    invokeAlpineDestroyHooks(root, '[x-data="archiveExplorer"]');
  },
  getDocumentState(_root, context) {
    return {
      title: context.documentTitle || document.title,
      windowTitle: context.documentTitle || document.title,
      windowVariant: 'browser'
    };
  }
});
