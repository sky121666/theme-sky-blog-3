import { withRequestDeadline } from '../../../shared/request-deadline.js';
import { warnApiCall } from '../../../shell/desktop-shell/runtime/shared/debug.js';
import {
  CAPABILITY_TIMEOUT_MS,
  LINK_FEED_PAGE_SIZE,
  buildCsrfHeaders,
  currentFilterKey,
  formatFeedFailure,
  isJsonResponse,
  normalizeLinkFeedPage,
  readErrorMessage,
  statusError,
  throwIfAborted,
  withTimeout
} from './shared.js';
import { refreshFeedCardState } from './feed-card.js';

export function createExplorerFeedMethods({
  feedConsoleApi,
  unreadSummaryApi,
  buildLinkFeedApiUrl,
  resolveLinkCapabilities,
  overflowConfig
}) {
  return {
    async ensureLinkCapabilities() {
      this.capabilityController?.abort();
      const controller = new AbortController();
      const timeoutId = withTimeout(controller, CAPABILITY_TIMEOUT_MS);
      this.capabilityController = controller;
      this.capabilityStatus = 'checking';
      try {
        const capabilities = await resolveLinkCapabilities(controller.signal);
        throwIfAborted(controller.signal);
        if (this.destroyed)
          return;
        this.canReadFeed = capabilities.canReadFeed;
        this.canManageLinks = capabilities.canManage;
        this.capabilityStatus = capabilities.authenticated ? 'ready' : 'guest';
        window.dispatchEvent(new CustomEvent('links:capabilities', { detail: capabilities }));
        if (this.canReadFeed) {
          this.refreshUnreadSummary();
          if (this.activeView === 'friends' && this.detailOpen())
            await this.replaceFeed();
        }
        else if (this.isSavedFeedScope()) {
          this.feedScope = 'all';
          this.selectedFeedItemId = '';
          this.selectedFeedItem = null;
          this.feedStatus = 'unknown';
          this.syncUrl('replace');
          await this.replaceFeed();
        }
      }
      catch (error) {
        if (error?.name === 'AbortError')
          return;
        const status = Number(error?.status || 0);
        this.canReadFeed = false;
        this.canManageLinks = false;
        this.capabilityStatus = status === 401 ? 'guest' : status === 403 ? 'denied' : 'error';
        window.dispatchEvent(new CustomEvent('links:capabilities', {
          detail: { authenticated: status !== 401, canReadFeed: false, canManage: false, error: true }
        }));
        if (this.isSavedFeedScope()) {
          this.feedScope = 'all';
          this.syncUrl('replace');
          this.replaceFeed();
        }
      }
      finally {
        globalThis.clearTimeout(timeoutId);
        if (this.capabilityController === controller)
          this.capabilityController = null;
      }
    },
    async refreshUnreadSummary() {
      if (this.destroyed || !this.canReadFeed)
        return;
      this.unreadSummaryController?.abort();
      const controller = new AbortController();
      this.unreadSummaryController = controller;
      const isCurrent = () => !this.destroyed && this.unreadSummaryController === controller;
      try {
        const payload = await withRequestDeadline(async (signal) => {
          const response = await fetch(unreadSummaryApi, {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { Accept: 'application/json' },
            signal
          });
          if (!response.ok)
            throw statusError(response, await readErrorMessage(response));
          if (!isJsonResponse(response))
            throw statusError(response, '未读统计接口没有返回 JSON');
          return response.json();
        }, { signal: controller.signal });
        if (isCurrent())
          this.unreadCount = Math.max(0, Number(payload?.totalUnreadCount || 0));
      }
      catch (error) {
        if (isCurrent() && [401, 403].includes(Number(error?.status))) {
          this.canReadFeed = false;
          this.unreadCount = 0;
        }
      }
      finally {
        if (isCurrent())
          this.unreadSummaryController = null;
      }
    },
    cancelFeedRequest() {
      this.feedGeneration += 1;
      this.feedRequestController?.abort();
      this.feedRequestController = null;
      this.feedLoading = false;
      this.feedReplacing = false;
    },
    ensureFeedState() {
      if (this.feedStatus === 'unknown' && !this.feedLoading)
        this.replaceFeed();
    },
    refreshFeed() {
      return this.fetchFeedPage({ replace: true, reconcile: true });
    },
    replaceFeed() {
      return this.fetchFeedPage({ replace: true });
    },
    loadNextFeed({ automatic = false } = {}) {
      if (!this.feedHasNext || this.feedLoading || automatic && this.feedStatus === 'error') {
        return Promise.resolve(false);
      }
      return this.fetchFeedPage({ replace: false });
    },
    clearFeedPage(key) {
      this.$root.querySelector('[data-feed-list]')?.replaceChildren();
      this.feedLoadedKey = key;
      this.feedItems = [];
      this.feedItemCount = 0;
      this.feedHasNext = false;
      this.feedNextPublishedAt = '';
      this.feedNextId = '';
      this.selectedFeedItem = null;
    },
    async fetchFeedPage({ replace, reconcile = false }) {
      if (this.destroyed || this.feedLoading && !replace)
        return false;
      if (this.isSavedFeedScope() && !this.canReadFeed)
        return false;
      const protectedMode = this.canReadFeed;
      const uncertainAtStart = protectedMode ? this.feedActionUncertain : null;
      const filterKey = currentFilterKey(this.feedGroupName, this.feedLinkName, this.feedScope, protectedMode);
      const generation = this.feedGeneration + 1;
      const controller = new AbortController();
      this.feedGeneration = generation;
      this.feedRequestController?.abort();
      this.feedRequestController = controller;
      this.feedLoading = true;
      this.feedReplacing = replace;
      this.feedStatusMessage = '';
      if (replace && this.feedLoadedKey !== filterKey) {
        this.clearFeedPage('');
      }
      if (replace && this.feedItemCount === 0)
        this.feedStatus = 'checking';
      const requestUrl = buildLinkFeedApiUrl({
        groupName: this.feedGroupName,
        linkName: this.feedLinkName,
        scope: this.feedScope || 'all',
        protectedMode,
        beforePublishedAt: replace ? '' : this.feedNextPublishedAt,
        beforeId: replace ? '' : this.feedNextId,
        limit: LINK_FEED_PAGE_SIZE
      }, window.location.origin);
      try {
        const payload = await withRequestDeadline(async (signal) => {
          const response = await fetch(requestUrl, {
            credentials: protectedMode ? 'same-origin' : 'omit',
            cache: 'no-store',
            headers: { Accept: 'application/json' },
            signal
          });
          if (!response.ok)
            throw statusError(response, await readErrorMessage(response));
          if (!isJsonResponse(response))
            throw statusError(response, '朋友圈接口没有返回 JSON');
          return response.json();
        }, { signal: controller.signal });
        const page = normalizeLinkFeedPage(payload);
        page.items = page.items.map((item) => {
          const source = this.feedSources.find((candidate) => candidate.key === item.linkName);
          return {
            ...item,
            author: item.author || source?.label || '未知来源',
            authorUrl: item.authorUrl || source?.url || item.url,
            authorLogo: item.authorLogo || source?.logo || ''
          };
        });
        throwIfAborted(controller.signal);
        if (this.destroyed || generation !== this.feedGeneration || filterKey !== currentFilterKey(this.feedGroupName, this.feedLinkName, this.feedScope, protectedMode))
          return false;
        const list = this.$root.querySelector('[data-feed-list]');
        if (!list)
          throw new Error('朋友圈列表容器不存在');
        if (replace) {
          list.replaceChildren();
          this.feedItems = [];
        }
        const knownIds = new Set(Array.from(list.querySelectorAll('[data-feed-id]'), (node) => node.dataset.feedId || ''));
        const fragment = document.createDocumentFragment();
        for (const item of page.items) {
          if (item.id && knownIds.has(item.id))
            continue;
          const card = this.createFeedCardElement(item, protectedMode);
          fragment.appendChild(card);
          this.feedItems.push(item);
          if (item.id)
            knownIds.add(item.id);
        }
        list.appendChild(fragment);
        this.feedItemCount = list.querySelectorAll('[data-feed-item]').length;
        this.feedHasNext = page.hasNext;
        this.feedNextPublishedAt = page.nextBeforePublishedAt;
        this.feedNextId = page.nextBeforeId;
        this.feedLoadedKey = filterKey;
        this.feedStatus = this.feedItemCount > 0 ? 'ready' : 'empty';
        const selectedWasUncertain = Object.hasOwn(this.feedActionUncertain, this.selectedFeedItemId);
        if (uncertainAtStart && this.canReadFeed && Object.keys(uncertainAtStart).length) {
          const remaining = { ...this.feedActionUncertain };
          for (const row of Array.isArray(payload?.items) ? payload.items : []) {
            const id = String(row?.id || '');
            const field = uncertainAtStart[id];
            if (typeof field === 'string' && remaining[id] === field && typeof row[field] === 'boolean'
              && this.feedItems.find((item) => item.id === id)?.[field] === row[field])
              delete remaining[id];
          }
          this.feedActionUncertain = remaining;
          if (!Object.keys(remaining).length)
            this.feedActionMessage = '';
        }
        if (this.selectedFeedItemId)
          this.restoreSelectedFeedItem(!reconcile && !selectedWasUncertain);
        return true;
      }
      catch (error) {
        if (error?.name === 'AbortError' || controller.signal.aborted || generation !== this.feedGeneration)
          return false;
        warnApiCall('links', 'PluginLinks 朋友圈加载失败', {
          endpoint: requestUrl.toString(),
          message: error?.message || String(error || ''),
          action: replace ? 'replace-link-feed' : 'append-link-feed',
          hint: protectedMode
            ? '检查当前用户 plugin:links:view 权限与 PluginLinks RSS 缓存。'
            : '检查链接插件的公开 RSS 设置与游标参数。'
        });
        if (replace && (this.feedItemCount === 0 || this.feedLoadedKey !== filterKey)) {
          this.clearFeedPage(filterKey);
        }
        this.feedStatus = !protectedMode && Number(error?.status || 0) === 404 ? 'disabled' : 'error';
        this.feedStatusMessage = protectedMode && [401, 403].includes(Number(error?.status || 0))
          ? '当前登录账号没有读取 RSS 状态的权限。'
          : formatFeedFailure(error?.status || 0, error?.message || '');
        return false;
      }
      finally {
        if (generation === this.feedGeneration) {
          this.feedLoading = false;
          this.feedReplacing = false;
          if (this.feedRequestController === controller)
            this.feedRequestController = null;
        }
      }
    },
    restoreSelectedFeedItem(markRead = false) {
      if (!this.selectedFeedItemId) {
        this.selectedFeedItem = null;
        return false;
      }
      const item = this.feedItems.find((candidate) => candidate.id === this.selectedFeedItemId) || null;
      this.selectedFeedItem = item;
      if (item && markRead)
        this.consumeFeedItem(item);
      return Boolean(item);
    },
    openFeedItem(id) {
      if (!this.canReadFeed)
        return;
      const item = this.feedItems.find((candidate) => candidate.id === String(id || ''));
      if (!item)
        return;
      this.selectedFeedItemId = item.id;
      this.selectedFeedItem = item;
      this.feedActionMessage = '';
      this.syncUrl('push');
      this.scrollActivePaneToTop();
      this.consumeFeedItem(item);
    },
    closeFeedItem() {
      const closingItem = this.selectedFeedItem;
      this.clearFeedSelection();
      if (closingItem)
        this.removeFeedItemIfFiltered(closingItem);
      this.syncUrl('push');
      this.scrollActivePaneToTop();
    },
    removeFeedItemIfFiltered(item) {
      if (!item)
        return false;
      const excluded = this.feedScope === 'favorite' && !item.favorite
        || this.feedScope === 'later' && !item.readLater
        || this.feedScope === 'unread' && item.read;
      if (!excluded)
        return false;
      this.feedItems = this.feedItems.filter((candidate) => candidate.id !== item.id);
      this.$root.querySelector(`[data-feed-id="${CSS.escape(item.id)}"]`)?.remove();
      this.feedItemCount = this.$root.querySelectorAll('[data-feed-item]').length;
      this.feedStatus = this.feedItemCount > 0 ? 'ready' : 'empty';
      return true;
    },
    isFeedStateBusy(id) {
      return Object.hasOwn(this.feedActionControllers, id);
    },
    findActionItem(id) {
      return this.feedItems.find((item) => item.id === id)
        || (this.selectedFeedItem?.id === id ? this.selectedFeedItem : null);
    },
    toggleFeedFavorite(id = this.selectedFeedItemId) {
      const item = this.findActionItem(id);
      if (!item)
        return Promise.resolve(false);
      return this.setFeedItemState(item.id, 'favorite', !item.favorite);
    },
    toggleFeedReadLater(id = this.selectedFeedItemId) {
      const item = this.findActionItem(id);
      if (!item)
        return Promise.resolve(false);
      return this.setFeedItemState(item.id, 'later', !item.readLater);
    },
    toggleFeedRead(id = this.selectedFeedItemId) {
      const item = this.findActionItem(id);
      if (!item)
        return Promise.resolve(false);
      return this.setFeedItemState(item.id, 'read', !item.read);
    },
    async setFeedItemState(id, field, value, { silent = false } = {}) {
      if (this.destroyed || !this.canReadFeed || !id || !['read', 'favorite', 'later'].includes(field))
        return false;
      if (Object.hasOwn(this.feedActionUncertain, id)) {
        this.feedActionMessage = '状态更新结果待确认，请刷新动态后再操作。';
        return false;
      }
      if (this.isFeedStateBusy(id))
        return false;
      const actionItem = this.findActionItem(id);
      if (!actionItem)
        return false;
      const controller = new AbortController();
      const generation = this.feedActionGeneration;
      const ownsAction = () => !this.destroyed && generation === this.feedActionGeneration
        && this.feedActionControllers[id] === controller;
      const ownsItem = () => this.findActionItem(id) === actionItem;
      this.feedActionControllers = { ...this.feedActionControllers, [id]: controller };
      if (!silent)
        this.feedActionMessage = '';
      const endpoint = field === 'later' ? 'read-later' : field;
      const parameter = field === 'later' ? 'readLater' : field;
      const requestUrl = new URL(`${feedConsoleApi}/${encodeURIComponent(id)}/${endpoint}`, window.location.origin);
      requestUrl.searchParams.set(parameter, String(Boolean(value)));
      try {
        await withRequestDeadline(async (signal) => {
          const response = await fetch(requestUrl, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { Accept: 'application/json', ...buildCsrfHeaders() },
            signal
          });
          if (!response.ok)
            throw statusError(response, await readErrorMessage(response));
        }, { signal: controller.signal });
        if (!ownsAction() || !ownsItem())
          return false;
        const item = this.feedItems.find((candidate) => candidate.id === id);
        if (item) {
          const previousRead = item.read;
          item[field === 'later' ? 'readLater' : field] = Boolean(value);
          if (field === 'read' && previousRead !== item.read) {
            this.unreadCount = Math.max(0, this.unreadCount + (item.read ? -1 : 1));
          }
          const node = this.$root.querySelector(`[data-feed-id="${CSS.escape(id)}"]`);
          if (node)
            refreshFeedCardState(node, item, overflowConfig);
        }
        if (this.selectedFeedItem?.id === id) {
          this.selectedFeedItem = { ...this.selectedFeedItem, [field === 'later' ? 'readLater' : field]: Boolean(value) };
        }
        else if (item) {
          this.removeFeedItemIfFiltered(item);
        }
        return true;
      }
      catch (error) {
        if (!ownsAction() || controller.signal.aborted)
          return false;
        const status = Number(error?.status) || 0;
        const uncertain = !status || status === 408 || status >= 500;
        if (uncertain)
          this.feedActionUncertain = { ...this.feedActionUncertain, [id]: field === 'later' ? 'readLater' : field };
        if (!ownsItem() && !(uncertain && this.findActionItem(id)))
          return false;
        this.feedActionMessage = uncertain
          ? `${error?.name === 'TimeoutError' || status === 408 || status === 504 ? '状态更新超时，' : '状态更新'}结果待确认，请刷新动态后再操作。`
          : `状态更新失败：HTTP ${error.status}`;
        warnApiCall('links', 'PluginLinks RSS 状态更新失败', {
          endpoint: requestUrl.toString(),
          message: error?.message || String(error || ''),
          action: `update-feed-${field}`,
          hint: uncertain
            ? '写操作未获确认，不自动重发；刷新动态读取服务端状态后再操作。'
            : '检查当前用户 plugin:links:view 权限与 CSRF 会话。'
        });
        return false;
      }
      finally {
        if (ownsAction()) {
          const nextControllers = { ...this.feedActionControllers };
          delete nextControllers[id];
          this.feedActionControllers = nextControllers;
        }
      }
    }
  };
}
