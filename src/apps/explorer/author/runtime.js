import { withRequestDeadline } from '../../../shared/request-deadline.js';
import { escapeHtml, toPositiveInt } from '../../../shared/utils.js';
import { normalizeMomentRecord, renderMomentRow, renderMomentPreview } from '../../../shared/moments.js';
import { renderBatch } from '../shared/render-batch.js';

const MOMENT_REQUEST_TIMEOUT_MS = 10000;

function momentCacheKey(authorName, page) {
  return `author-moments-${authorName}-page-${page}`;
}

function readMomentCache({ authorName, momentPageSize: pageSize }, page) {
  try {
    const entry = JSON.parse(window.sessionStorage.getItem(momentCacheKey(authorName, page)));
    if (!Number.isSafeInteger(entry?.timestamp)) return null;
    const age = Date.now() - entry.timestamp;
    if (age < 0 || age >= 5 * 60 * 1000) return null;
    // Only accept legacy rows with no size information at the original default.
    const legacy = entry.pageSize === undefined && entry.total === undefined && entry.totalPages === undefined;
    if ((legacy ? 10 : entry.pageSize) !== pageSize) return null;
    if (!Array.isArray(entry.data) || entry.data.length > pageSize) return null;
    for (const row of entry.data) {
      if (typeof row?.key !== 'string' || !row.key || typeof row.title !== 'string') return null;
      if (row.tags === undefined) row.tags = [];
      if (!Array.isArray(row.tags) || (row.mediaCount > 0 && !Array.isArray(row.media))) return null;
    }
    if (entry.total !== undefined || entry.totalPages !== undefined) {
      if (!Number.isSafeInteger(entry.total) || entry.total < 0
        || entry.totalPages !== Math.ceil(entry.total / pageSize)
        || page > Math.max(1, entry.totalPages)
        || entry.data.length > entry.total - (page - 1) * pageSize) return null;
    }
    return entry;
  } catch (_error) {
    return null;
  }
}

export function registerAuthorPostsExplorer(Alpine) {
  Alpine.data('authorPostsExplorer', () => ({
    activeSource: 'posts',
    activePostKey: '',
    activePostTitle: '',
    activeMomentKey: '',
    activeMomentTitle: '',
    authorDisplayName: '',
    authorName: '',
    postTotal: 0,
    momentsEnabled: false,
    momentPage: 1,
    renderedMomentPage: 1,
    momentPageSize: 10,
    momentTotal: 0,
    momentTotalPages: 0,
    momentLoadError: '',
    momentRetryPage: 1,
    momentListEl: null,
    momentPreviewEl: null,
    momentPaginationEl: null,
    momentEmptyEl: null,
    momentFetchController: null,
    _momentPageGeneration: 0,
    _momentListRenderGeneration: 0,
    _momentPreviewRenderGeneration: 0,
    _momentListRenderJob: null,
    _momentPreviewRenderJob: null,
    _pendingMomentPreview: null,
    _pvResizeObserver: null,
    previewVisible: true,

    checkPreviewVisible() {
      const pane = this.$root.querySelector('.author-preview-pane');
      if (!pane) { this.previewVisible = false; return; }
      const wasVisible = this.previewVisible;
      this.previewVisible = pane.offsetWidth > 0 && window.getComputedStyle(pane).display !== 'none';

      if (!wasVisible && this.previewVisible) {
        this.syncSourceSelection({ preserveCurrent: true, updateUrl: false });
        this.renderPendingMomentPreview();
      }
    },

    async init() {
      this.authorDisplayName = this.$root.querySelector('.author-profile-name')?.textContent?.trim() || '';
      this.authorName = this.$root.dataset.authorName || '';
      this.postTotal = toPositiveInt(this.$root.dataset.postTotal, 0);
      this.momentsEnabled = this.$root.dataset.momentsEnabled === 'true';
      this.momentPageSize = toPositiveInt(this.$root.dataset.momentPageSize, 10);
      this.momentTotal = toPositiveInt(this.$root.dataset.momentTotal, 0);
      this.momentTotalPages = toPositiveInt(this.$root.dataset.momentTotalPages, 0);
      this.momentPage = 1;
      this.renderedMomentPage = 1;
      this.cacheMomentElements();
      this.normalizeMomentText();
      this.bindMomentControls();

      this.checkPreviewVisible();
      // Container queries also switch the pane when the desktop window alone changes size.
      const pane = this.$root.querySelector('.author-preview-pane');
      if (pane && window.ResizeObserver) {
        const observer = new window.ResizeObserver(([entry]) => {
          if (this._pvResizeObserver === observer && (entry.contentRect.width > 0) !== this.previewVisible) {
            this.checkPreviewVisible();
          }
        });
        this._pvResizeObserver = observer;
        observer.observe(pane);
      } else if (pane) {
        this._pvResizeHandler = () => {
          clearTimeout(this._pvResizeTimeout);
          this._pvResizeTimeout = setTimeout(() => this.checkPreviewVisible(), 120);
        };
        window.addEventListener('resize', this._pvResizeHandler);
      }

      const urlState = this.readUrlState();
      const defaultSource = this.$root.dataset.defaultSource || 'posts';
      this.activeSource = urlState.source === 'posts'
        ? 'posts'
        : (urlState.source === 'moments' && this.momentsEnabled ? 'moments' : defaultSource);
      this.momentPage = urlState.momentPage;

      if (this.activeSource === 'moments' && this.momentsEnabled && this.momentPage > 1) {
        await this.goToMomentPage(this.momentPage);
      } else {
        await this.syncSourceSelection();
      }
    },

    cacheMomentElements() {
      this.momentListEl = this.$root.querySelector('[data-author-moment-list]');
      this.momentPreviewEl = this.$root.querySelector('[data-author-moment-preview-list]');
      this.momentPaginationEl = this.$root.querySelector('[data-author-moment-pagination]');
      this.momentEmptyEl = this.$root.querySelector('[data-author-moment-empty]');
    },

    bindMomentControls() {
      if (this.momentListEl && !this.momentListEl.dataset.bound) {
        const activateMoment = (event) => {
          const optionEl = event.target.closest('[data-author-moment-option]');
          if (!optionEl || !this.momentListEl.contains(optionEl)) return;
          this.selectMoment(optionEl.dataset.momentKey, optionEl.dataset.momentTitle);
        };

        this.momentListEl.addEventListener('click', activateMoment);
        this.momentListEl.addEventListener('focusin', activateMoment);
        this.momentListEl.addEventListener('mouseover', (event) => {
          const optionEl = event.target.closest('[data-author-moment-option]');
          if (!optionEl || !this.momentListEl.contains(optionEl)) return;
          if (event.relatedTarget && optionEl.contains(event.relatedTarget)) return;
          this.selectMoment(optionEl.dataset.momentKey, optionEl.dataset.momentTitle);
        });

        this.momentListEl.dataset.bound = 'true';
      }

      if (this.momentPaginationEl && !this.momentPaginationEl.dataset.bound) {
        this.momentPaginationEl.addEventListener('click', (event) => {
          const buttonEl = event.target.closest('[data-moment-page-target]');
          if (!buttonEl || !this.momentPaginationEl.contains(buttonEl)) return;
          if (buttonEl.disabled || buttonEl.classList.contains('is-disabled')) return;

          const targetPage = buttonEl.dataset.momentPageTarget === 'next'
            ? this.momentPage + 1
            : this.momentPage - 1;
          this.goToMomentPage(targetPage, { preserveSelection: false, updateUrl: true });
        });

        this.momentPaginationEl.dataset.bound = 'true';
      }
    },

    readUrlState() {
      try {
        const params = new URLSearchParams(window.location.search);
        return {
          source: params.get('source') || '',
          momentPage: toPositiveInt(params.get('momentPage'), 1)
        };
      } catch (_error) {
        return { source: '', momentPage: 1 };
      }
    },

    writeUrlState() {
      try {
        const url = new URL(window.location.href);
        if (this.activeSource === 'moments') {
          url.searchParams.set('source', 'moments');
          if (this.momentPage > 1) {
            url.searchParams.set('momentPage', String(this.momentPage));
          } else {
            url.searchParams.delete('momentPage');
          }
        } else {
          if (this.$root?.dataset?.defaultSource === 'moments') url.searchParams.set('source', 'posts');
          else url.searchParams.delete('source');
          url.searchParams.delete('momentPage');
        }
        const currentState = window.history.state;
        const nextState = currentState && typeof currentState === 'object'
          ? { ...currentState, url: url.toString() }
          : { url: url.toString() };
        window.history.replaceState(nextState, '', url.toString());
      } catch (_error) {}
    },

    async switchSource(source) {
      if (source === this.activeSource) return;

      if (source === 'moments') {
        this.activeSource = source;
        await this.goToMomentPage(1);
        return;
      }

      if (this.activeSource === 'moments') {
        this._cancelMomentFetch();
        this._momentPageGeneration += 1;
      }
      this.activeSource = source;
      this.syncMomentPanelVisibility();
      this.momentPage = this.renderedMomentPage;
      await this.syncSourceSelection({ preserveCurrent: false, updateUrl: true });
    },

    async syncSourceSelection({ preserveCurrent = false, updateUrl = true } = {}) {
      if (this.previewVisible) {
        if (this.activeSource === 'posts') {
          if (!preserveCurrent || !this.activePostKey) {
            const firstPost = this.$root.querySelector('[data-author-post-option]');
            if (firstPost) {
              this.selectPost(firstPost.dataset.postKey, firstPost.dataset.postTitle);
            }
          }
        } else if (this.activeSource === 'moments') {
          if (!preserveCurrent || !this.activeMomentKey) {
            const firstMoment = this.$root.querySelector('[data-author-moment-option]');
            if (firstMoment) {
              this.selectMoment(firstMoment.dataset.momentKey, firstMoment.dataset.momentTitle);
            }
          }
        }
      }

      if (updateUrl) this.writeUrlState();
    },

    selectSource(source) {
      return this.switchSource(source);
    },

    get activeSourcePath() {
      if (!this.previewVisible) {
        if (this.activeSource === 'moments') {
          const pageInfo = this.momentTotalPages > 1 ? ` · ${this.momentPage} / ${this.momentTotalPages}` : '';
          return `${this.momentTotal} 条公开瞬间${pageInfo}`;
        }
        return `${this.postTotal} 篇公开文章`;
      }
      return this.activeSource === 'moments'
        ? (this.activeMomentTitle || '未选择瞬间')
        : (this.activePostTitle || '未选择文章');
    },

    get currentPreviewTitle() {
      return this.activeSource === 'moments'
        ? this.activeMomentTitle
        : this.activePostTitle;
    },

    selectPost(postKey, title) {
      this.activePostKey = postKey || '';
      this.activePostTitle = title || '';
    },

    selectMoment(momentKey, title) {
      this.activeMomentKey = momentKey || '';
      this.activeMomentTitle = title || '';
      this.syncMomentSelectionState();
      this.syncMomentPanelVisibility();
    },

    syncMomentSelectionState() {
      if (!this.momentListEl?.querySelectorAll) return;
      this.momentListEl.querySelectorAll('[data-author-moment-option]').forEach((option) => {
        const selected = option.dataset.momentKey === this.activeMomentKey;
        option.classList.toggle('is-active', selected);
        if (selected) option.setAttribute('aria-current', 'true');
        else option.removeAttribute('aria-current');
      });
    },

    syncMomentPanelVisibility() {
      if (!this.momentPreviewEl) return;
      this.momentPreviewEl.querySelectorAll('[data-author-moment-panel]').forEach((panel) => {
        panel.style.display = this.activeSource === 'moments' && panel.dataset.momentKey === this.activeMomentKey ? '' : 'none';
      });
    },

    normalizeMomentText() {
      this.$root.querySelectorAll('[data-moment-text-raw]').forEach((el) => {
        const raw = el.dataset.momentTextRaw || '';
        if (!raw) return;
        el.innerHTML = escapeHtml(raw).replace(/\n/g, '<br>');
        el.removeAttribute('data-moment-text-raw');
      });
    },

    async goToMomentPage(page, { preserveSelection = false, updateUrl = true } = {}) {
      const cached = !this.momentTotalPages && page > 1 ? readMomentCache(this, page) : undefined;
      const nextPage = Math.max(1, Math.min(page, this.momentTotalPages || cached?.totalPages || 1));
      this.momentLoadError = '';
      this.momentRetryPage = nextPage;
      this._cancelMomentFetch();
      const generation = ++this._momentPageGeneration;
      this.momentPage = nextPage;

      if (nextPage === this.renderedMomentPage) {
        this.renderPendingMomentPreview();
        if (!preserveSelection) {
          const firstMoment = this.$root?.querySelector('[data-author-moment-option]');
          if (firstMoment) {
            this.selectMoment(firstMoment.dataset.momentKey, firstMoment.dataset.momentTitle);
          } else {
            this.activeMomentKey = '';
            this.activeMomentTitle = '';
          }
        }
        this.renderMomentPagination();
        if (updateUrl) this.writeUrlState();
        return;
      }

      const momentItems = await this.fetchMomentPage(nextPage, generation, nextPage === page ? cached : undefined);
      const requestIsCurrent = generation === this._momentPageGeneration
        && nextPage === this.momentPage
        && this.activeSource === 'moments';
      if (!momentItems || !requestIsCurrent) {
        if (!momentItems && requestIsCurrent) {
          this.momentPage = this.renderedMomentPage;
          this.renderMomentPagination();
          if (updateUrl) this.writeUrlState();
        }
        return;
      }

      this.renderMomentPage(momentItems);
      this.renderMomentPagination();
      this.renderedMomentPage = nextPage;

      if (!preserveSelection) {
        const firstItem = momentItems[0];
        if (firstItem) {
          this.selectMoment(firstItem.key || '', firstItem.title || '');
        } else {
          this.activeMomentKey = '';
          this.activeMomentTitle = '';
        }
      }

      this.scrollListToTop();
      if (this.previewVisible) this.scrollPreviewToTop();

      if (updateUrl) this.writeUrlState();
    },

    retryMomentPage() {
      return this.goToMomentPage(this.momentRetryPage || this.momentPage || 1, {
        preserveSelection: false,
        updateUrl: true
      });
    },

    _cancelMomentFetch() {
      this.momentFetchController?.abort();
      this.momentFetchController = null;
    },

    _cancelMomentRenderJobs() {
      this._momentListRenderGeneration += 1;
      this._momentPreviewRenderGeneration += 1;
      this._momentListRenderJob?.cancel();
      this._momentPreviewRenderJob?.cancel();
      this._momentListRenderJob = null;
      this._momentPreviewRenderJob = null;
      this._pendingMomentPreview = null;
    },

    async fetchMomentPage(page, generation = ++this._momentPageGeneration, cached = readMomentCache(this, page)) {
      this._cancelMomentFetch();

      const controller = new AbortController();
      this.momentFetchController = controller;
      const pageSize = this.momentPageSize;
      const cacheKey = momentCacheKey(this.authorName, page);
      const isCurrent = () => generation === this._momentPageGeneration && !controller.signal.aborted;
      try {
        if (!isCurrent()) return null;
        if (cached) {
          if (cached.total !== undefined) {
            this.momentTotal = cached.total;
            this.momentTotalPages = cached.totalPages;
          }
          this.momentLoadError = '';
          return cached.data;
        }

        const url = `/apis/api.moment.halo.run/v1alpha1/moments?page=${page}&size=${pageSize}&sort=spec.releaseTime%2Cdesc&ownerName=${encodeURIComponent(this.authorName)}`;
        const json = await withRequestDeadline(async (signal) => {
          const response = await fetch(url, { signal });
          signal.throwIfAborted();
          if (!isCurrent()) return null;
          if (!response.ok) throw new Error(`Moments request failed with status ${response.status}`);
          return response.json();
        }, { signal: controller.signal, timeoutMs: MOMENT_REQUEST_TIMEOUT_MS });

        if (!isCurrent()) return null;
        const items = Array.isArray(json?.items) ? json.items : [];
        const data = items.map((item) => normalizeMomentRecord(item));
        const total = json?.total ?? undefined;
        const totalPages = total === undefined ? undefined : json.totalPages ?? Math.ceil(total / pageSize);
        if (total !== undefined) {
          this.momentTotal = total;
          this.momentTotalPages = totalPages;
        }
        this.momentLoadError = '';

        if (typeof window !== 'undefined') {
          try {
            window.sessionStorage.setItem(cacheKey, JSON.stringify({
              timestamp: Date.now(),
              pageSize, total, totalPages, data
            }));
          } catch (_error) {
            // Storage is optional; a cache failure must not discard a successful response.
          }
        }

        return data;
      } catch (error) {
        if (isCurrent() && error?.name !== 'AbortError') {
          this.momentLoadError = error?.name === 'TimeoutError'
            ? '瞬间加载超时，请检查网络后重试。'
            : '瞬间暂时无法加载，请稍后重试。';
        }
        return null;
      } finally {
        if (this.momentFetchController === controller) this.momentFetchController = null;
      }
    },

    renderMomentPage(momentItems) {
      this._cancelMomentRenderJobs();
      const listRenderGeneration = this._momentListRenderGeneration;
      const listHtmlItems = momentItems.map((moment) => renderMomentRow(moment));

      if (this.momentListEl) {
        let renderJob = null;
        renderJob = renderBatch(this.momentListEl, listHtmlItems, {
          isCurrent: () => listRenderGeneration === this._momentListRenderGeneration,
          onComplete: () => {
            if (listRenderGeneration !== this._momentListRenderGeneration) return;
            if (this._momentListRenderJob === renderJob) this._momentListRenderJob = null;
            this.syncMomentSelectionState();
            this.syncMomentPanelVisibility();
          }
        });
        this._momentListRenderJob = renderJob.completed ? null : renderJob;
      }

      // The initial preview comes from Halo. For later pages keep only the
      // current list's rows until the pane is visible, even without storage.
      if (this.momentPreviewEl) this._pendingMomentPreview = momentItems;
      this.renderPendingMomentPreview();

      if (this.momentEmptyEl) {
        this.momentEmptyEl.hidden = momentItems.length > 0;
      }
    },

    renderPendingMomentPreview() {
      if (!this.previewVisible || this.activeSource !== 'moments' || !this._pendingMomentPreview) return;
      const items = this._pendingMomentPreview;
      this._pendingMomentPreview = null;
      const generation = this._momentPreviewRenderGeneration;
      const html = items.map((moment) => renderMomentPreview(moment, this.authorDisplayName));
      const job = renderBatch(this.momentPreviewEl, html, {
        isCurrent: () => generation === this._momentPreviewRenderGeneration,
        onComplete: () => {
          this._momentPreviewRenderJob = null;
          this.syncMomentPanelVisibility();
        }
      });
      this._momentPreviewRenderJob = job.completed ? null : job;
    },

    renderMomentPagination() {
      if (!this.momentPaginationEl) return;

      if (this.momentTotalPages <= 1) {
        this.momentPaginationEl.hidden = true;
        return;
      }

      const prevDisabled = this.momentPage <= 1;
      const nextDisabled = this.momentPage >= this.momentTotalPages;

      this.momentPaginationEl.hidden = false;
      this.momentPaginationEl.innerHTML = `
        <button type="button"
                class="author-page-btn tag-page-btn${prevDisabled ? ' is-disabled' : ''}"
                data-moment-page-target="prev"
                ${prevDisabled ? 'disabled' : ''}>
          上一页
        </button>
        <span class="author-page-indicator tag-page-indicator">${escapeHtml(`${this.momentPage} / ${this.momentTotalPages}`)}</span>
        <button type="button"
                class="author-page-btn tag-page-btn${nextDisabled ? ' is-disabled' : ''}"
                data-moment-page-target="next"
                ${nextDisabled ? 'disabled' : ''}>
          下一页
        </button>
      `;
    },

    scrollListToTop() {
      const listScroll = this.$root.querySelector('.author-posts-scroll');
      if (listScroll) {
        listScroll.scrollTop = 0;
      }
    },

    scrollPreviewToTop() {
      const previewScroll = this.$root.querySelector('.author-preview-scroll');
      if (previewScroll) {
        previewScroll.scrollTop = 0;
      }
    },

    destroy() {
      this._momentPageGeneration += 1;
      this._cancelMomentFetch();
      this._cancelMomentRenderJobs();
      this._pvResizeObserver?.disconnect();
      this._pvResizeObserver = null;
      if (this._pvResizeHandler) {
        window.removeEventListener('resize', this._pvResizeHandler);
        this._pvResizeHandler = null;
      }
      clearTimeout(this._pvResizeTimeout);
    }
  }));
}
