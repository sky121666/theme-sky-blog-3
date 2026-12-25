export { formatBackendMetadataFailure, formatMetadataFailure, parseSiteMetadata, resolveMetadataUrl } from './site-metadata.js';
export { normalizeUrl, sanitizePlainText } from './site-text.js';
export {
  buildCsrfHeaders,
  buildLinkApplicationPayload,
  buildPluginLinkPayload,
  formatCreateFailure,
  formatFeedFailure,
  normalizeLinkCapabilities,
  normalizeLinkFeedPage
} from './runtime/shared.js';
export { prepareLinksLocalNavigation } from './runtime/explorer-navigation.js';

import {
  HALO_ANONYMOUS_USERNAME,
  LINK_FEED_PAGE_SIZE,
  createLinkFeedApiUrlBuilder,
  createOfficialLinkDetailFetcher,
  currentFilterKey,
  isJsonResponse,
  normalizeLinkCapabilities,
  readErrorMessage,
  statusError,
  throwIfAborted
} from './runtime/shared.js';
import { closeFeedOverflowMenus, createFeedCard } from './runtime/feed-card.js';
import { buildFeedSourceButtonContent, readExplorerDataset } from './runtime/explorer-dataset.js';
import { explorerNavigationMethods } from './runtime/explorer-navigation.js';
import { createExplorerFeedMethods } from './runtime/explorer-feed.js';
import { explorerViewMethods } from './runtime/explorer-view.js';
import { createLinkSubmitFormComponent } from './runtime/submit-form.js';

export const LINK_FEED_API = '/apis/api.link.halo.run/v1alpha1/linkfeeds';
export const LINK_FEED_CONSOLE_API = '/apis/console.api.link.halo.run/v1alpha1/rss/items';
export const LINK_FEED_UNREAD_SUMMARY_API = `${LINK_FEED_CONSOLE_API}/-/unread-summary`;
export const LINK_DETAIL_API = '/apis/console.api.link.halo.run/v1alpha1/links/-/detail';
export const LINK_FEED_DISCOVERY_API = '/apis/console.api.link.halo.run/v1alpha1/rss/discovery';
export const LINK_MANAGE_API = '/apis/console.api.link.halo.run/v1alpha1/links';
export const LINK_CORE_API = '/apis/core.halo.run/v1alpha1/links';
export const LINK_APPLICATION_API = '/apis/api.link.halo.run/v1alpha1/link-applications';
export const CURRENT_USER_API = '/apis/uc.api.halo.run/v1alpha1/users/-';
export const USER_PERMISSIONS_API = '/apis/uc.api.halo.run/v1alpha1/users/-/permissions';

const FEED_OVERFLOW_CONFIG = {
  triggerIcon: 'icon-[lucide--ellipsis]',
  later: { displayLabel: '稍后读' },
  read: { label: '未读' }
};

export const buildLinkFeedApiUrl = createLinkFeedApiUrlBuilder({
  feedApi: LINK_FEED_API,
  feedConsoleApi: LINK_FEED_CONSOLE_API,
  pageSize: LINK_FEED_PAGE_SIZE
});

const fetchOfficialLinkDetail = createOfficialLinkDetailFetcher({
  detailApi: LINK_DETAIL_API,
  discoveryApi: LINK_FEED_DISCOVERY_API
});

async function resolveCurrentUser(signal) {
  const response = await fetch(CURRENT_USER_API, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
    signal
  });
  if (response.status === 401 || response.status === 403 || response.redirected)
    return null;
  if (!response.ok)
    throw statusError(response, await readErrorMessage(response));
  if (!isJsonResponse(response))
    throw statusError(response, '当前用户接口没有返回 JSON');
  const payload = await response.json();
  const user = payload?.user || payload;
  const username = String(user?.metadata?.name || '').trim();
  if (!username || username === HALO_ANONYMOUS_USERNAME || user?.spec?.disabled === true)
    return null;
  return user;
}

export async function resolveLinkCapabilities(signal) {
  const user = await resolveCurrentUser(signal);
  throwIfAborted(signal);
  if (!user)
    return normalizeLinkCapabilities({}, null);
  const requestUrl = new URL(USER_PERMISSIONS_API, window.location.origin);
  const response = await fetch(requestUrl, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
    signal
  });
  if (!response.ok)
    throw statusError(response, await readErrorMessage(response));
  if (!isJsonResponse(response))
    throw statusError(response, '权限接口没有返回 JSON');
  return normalizeLinkCapabilities(await response.json(), user);
}

const explorerFeedMethods = createExplorerFeedMethods({
  feedConsoleApi: LINK_FEED_CONSOLE_API,
  unreadSummaryApi: LINK_FEED_UNREAD_SUMMARY_API,
  buildLinkFeedApiUrl,
  resolveLinkCapabilities,
  overflowConfig: FEED_OVERFLOW_CONFIG
});

export function registerLinksExplorer(Alpine) {
  Alpine.data('linksExplorer', () => ({
    activeView: 'links',
    selectedGroup: '',
    selectedLinkKey: '',
    selectedLink: null,
    feedScope: '',
    feedGroupName: '',
    feedLinkName: '',
    mobileDetailOpen: false,
    searchQuery: '',
    sortMode: 'default',
    totalLinks: 0,
    groups: [],
    links: [],
    feedGroups: [],
    feedSources: [],
    allLinksTitle: '全部友链',
    siteTitle: '',
    capabilityStatus: 'idle',
    canReadFeed: false,
    canManageLinks: false,
    unreadCount: 0,
    feedStatus: 'unknown',
    feedStatusMessage: '',
    feedItemCount: 0,
    feedHasNext: false,
    feedNextPublishedAt: '',
    feedNextId: '',
    feedLoading: false,
    feedReplacing: false,
    feedLoadedKey: 'all',
    feedItems: [],
    selectedFeedItemId: '',
    selectedFeedItem: null,
    feedActionControllers: {},
    feedActionUncertain: {},
    feedActionGeneration: 0,
    feedActionMessage: '',
    feedRequestController: null,
    unreadSummaryController: null,
    capabilityController: null,
    feedGeneration: 0,
    destroyed: false,
    _showBoardHandler: null,
    _popstateHandler: null,
    _commentPermalinkCleanup: null,
    _windowResizeHandler: null,
    _documentClickHandler: null,
    _documentKeydownHandler: null,
    _windowTransitionTimer: 0,
    _detailWasOpen: false,
    _detailTrigger: null,
    _linkByKey: new Map(),
    _feedSourceByKey: new Map(),
    _feedSourcesHydrated: false,
    _sortedCacheKey: '',
    _sortedCacheList: [],
    _orderByKey: new Map(),
    _avatarErrorHandler: null,
    ...explorerNavigationMethods,
    ...explorerFeedMethods,
    ...explorerViewMethods,
    init() {
      this.destroyed = false;
      this.readDataset();
      this.applyLocationState(true);
      const listScroll = this.$root.querySelector?.('.links-list-scroll');
      if (listScroll) {
        this._avatarErrorHandler = (event) => {
          const img = event.target;
          if (!img || img.tagName !== 'IMG' || !img.closest?.('.links-row-avatar'))
            return;
          img.hidden = true;
          if (img.nextElementSibling)
            img.nextElementSibling.hidden = false;
        };
        listScroll.addEventListener('error', this._avatarErrorHandler, true);
      }
      if (typeof this.$watch === 'function') {
        this.$watch('activeView', (view) => {
          if (view === 'friends')
            this._ensureFeedSourceButtons();
        });
      }
      if (this.activeView === 'friends')
        this._ensureFeedSourceButtons();
      this._showBoardHandler = () => this.showBoard(true);
      this._popstateHandler = () => {
        this.applyLocationState(false);
        this.watchLocationPermalink();
      };
      this._windowResizeHandler = () => this.syncWindowLayout();
      this._documentClickHandler = (event) => {
        if (!event.target?.closest?.('[data-feed-overflow]'))
          this.closeFeedMenus();
      };
      this._documentKeydownHandler = (event) => {
        if (event.key === 'Escape')
          this.closeFeedMenus({ restoreFocus: true });
      };
      window.addEventListener('links:show-board', this._showBoardHandler);
      window.addEventListener('popstate', this._popstateHandler);
      window.addEventListener('resize', this._windowResizeHandler);
      document.addEventListener('click', this._documentClickHandler);
      document.addEventListener('keydown', this._documentKeydownHandler);
      this.watchLocationPermalink();
      if (this.activeView === 'friends' && this.detailOpen() && !this.isSavedFeedScope())
        this.ensureFeedState();
      this.ensureLinkCapabilities();
      this.$nextTick(() => { this.syncWindowLayout(); });
    },
    destroy() {
      this.destroyed = true;
      this._detailTrigger = null;
      this.feedActionGeneration += 1;
      for (const controller of Object.values(this.feedActionControllers))
        controller.abort();
      this.feedActionControllers = {};
      this.cancelFeedRequest();
      this.unreadSummaryController?.abort();
      this.unreadSummaryController = null;
      this.capabilityController?.abort();
      this.capabilityController = null;
      this._commentPermalinkCleanup?.();
      this._commentPermalinkCleanup = null;
      if (this._showBoardHandler)
        window.removeEventListener('links:show-board', this._showBoardHandler);
      if (this._popstateHandler)
        window.removeEventListener('popstate', this._popstateHandler);
      if (this._windowResizeHandler)
        window.removeEventListener('resize', this._windowResizeHandler);
      if (this._documentClickHandler)
        document.removeEventListener('click', this._documentClickHandler);
      if (this._documentKeydownHandler)
        document.removeEventListener('keydown', this._documentKeydownHandler);
      const listScroll = this.$root?.querySelector?.('.links-list-scroll');
      if (listScroll && this._avatarErrorHandler)
        listScroll.removeEventListener('error', this._avatarErrorHandler, true);
      this._avatarErrorHandler = null;
      window.clearTimeout(this._windowTransitionTimer);
    },
    closeFeedMenus(options = {}) {
      closeFeedOverflowMenus(this.$root, options);
    },
    readDataset() {
      readExplorerDataset(this);
    },
    _ensureFeedSourceButtons() {
      if (this._feedSourcesHydrated || !this.$root?.querySelectorAll || typeof document === 'undefined' || typeof document.createElement !== 'function')
        return;
      this._feedSourcesHydrated = true;
      const groupNodes = Array.from(this.$root.querySelectorAll('[data-feed-group]'));
      for (const groupNode of groupNodes) {
        const rawKeys = groupNode.dataset.feedGroupKeys || '';
        if (!rawKeys)
          continue;
        const fragment = document.createDocumentFragment();
        const created = [];
        for (const key of rawKeys.split(',')) {
          const source = this._feedSourceByKey.get(key);
          if (!source)
            continue;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'links-chat-row links-source-row';
          btn.setAttribute('data-feed-source', '');
          btn.setAttribute('x-show', 'matchesFeedSource($el)');
          btn.setAttribute(':class', "{ 'is-active': isFeedLinkActive($el.dataset.feedLinkKey) }");
          btn.setAttribute('@click', 'showFeedSource($el.dataset.feedLinkKey)');
          btn.dataset.feedLinkKey = source.key;
          btn.dataset.feedLinkUrl = source.url || '';
          buildFeedSourceButtonContent(btn, source);
          fragment.appendChild(btn);
          created.push(btn);
        }
        groupNode.after(fragment);
        if (window.Alpine?.initTree) {
          for (const btn of created)
            window.Alpine.initTree(btn);
        }
      }
    },
    createFeedCardElement(item, protectedMode) {
      return createFeedCard(item, {
        protectedMode,
        activeLinkName: this.feedLinkName,
        overflowConfig: FEED_OVERFLOW_CONFIG,
        onSourceClick: (linkName) => this.showFeedSource(linkName),
        onOpen: (id) => this.openFeedItem(id),
        onToggleFavorite: (id) => this.toggleFeedFavorite(id),
        onToggleLater: (id) => this.toggleFeedReadLater(id),
        onToggleRead: (id) => this.toggleFeedRead(id)
      });
    },
    selectLink(key) {
      const normalizedKey = String(key || '');
      const link = this._linkByKey.get(normalizedKey) || this.links.find((item) => item.key === normalizedKey);
      if (!link)
        return;
      this.activeView = 'links';
      this.selectedLinkKey = link.key;
      this.selectedLink = link;
      if (this.selectedGroup && link.groupKey !== this.selectedGroup)
        this.selectedGroup = '';
      this.commitNavigation();
    },
    showAllFeed() {
      this.activeView = 'friends';
      this.feedScope = 'all';
      this.feedGroupName = '';
      this.feedLinkName = '';
      this.clearFeedSelection();
      this.commitNavigation();
      if (this.feedLoadedKey !== currentFilterKey('', '', 'all', this.canReadFeed))
        this.replaceFeed();
      else
        this.ensureFeedState();
    },
    showSavedFeed(scope) {
      if (!this.canReadFeed || !['favorite', 'later'].includes(scope))
        return;
      this.showFeedScope(scope);
    },
    async consumeFeedItem(item) {
      if (!item || !this.canReadFeed || this.destroyed)
        return false;
      const generation = this.feedActionGeneration;
      if (!item.read && !await this.setFeedItemState(item.id, 'read', true, { silent: true }))
        return false;
      if (this.destroyed || generation !== this.feedActionGeneration || !this.feedItems.includes(item))
        return false;
      if (item.readLater)
        return this.setFeedItemState(item.id, 'later', false, { silent: true });
      return true;
    },
    activeFeedSource() {
      if (!this.feedLinkName)
        return null;
      return this.feedSources.find((source) => source.key === this.feedLinkName) || null;
    },
    syncWindowLayout() {
      const surface = this.$root.closest('[data-window-surface]');
      if (!surface)
        return;
      const isDesktop = window.innerWidth > 768;
      this.mobileDetailOpen = this.detailOpen();
      if (!isDesktop) {
        surface.style.transition = '';
        return;
      }
      const viewportPadding = 24;
      const compactWidth = 500;
      const expandedWidth = 1120;
      const targetWidth = Math.max(
        Math.min(compactWidth, window.innerWidth - viewportPadding * 2),
        Math.min(this.detailOpen() ? expandedWidth : compactWidth, window.innerWidth - viewportPadding * 2)
      );
      const rect = surface.getBoundingClientRect();
      const center = rect.left + rect.width / 2;
      const maxLeft = Math.max(viewportPadding, window.innerWidth - targetWidth - viewportPadding);
      const nextLeft = Math.min(Math.max(viewportPadding, center - targetWidth / 2), maxLeft);
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      window.clearTimeout(this._windowTransitionTimer);
      surface.style.transition = reduceMotion
        ? 'none'
        : 'width 260ms cubic-bezier(0.22, 1, 0.36, 1), left 260ms cubic-bezier(0.22, 1, 0.36, 1)';
      surface.style.width = `${targetWidth}px`;
      surface.style.left = `${nextLeft}px`;
      surface.style.transform = 'none';
      this._windowTransitionTimer = window.setTimeout(() => { surface.style.transition = ''; }, reduceMotion ? 0 : 280);
    },
    syncDocumentChrome() {
      if (typeof document === 'undefined')
        return;
      const title = this.activeHeaderTitle() || this.allLinksTitle || '链接';
      document.title = this.siteTitle ? `${title} - ${this.siteTitle}` : title;
      const titleElement = document.querySelector('[data-window-title]');
      if (titleElement)
        titleElement.textContent = title;
    }
  }));
}

const linkSubmitFormComponent = createLinkSubmitFormComponent({
  linkApplicationApi: LINK_APPLICATION_API,
  linkCoreApi: LINK_CORE_API,
  resolveLinkCapabilities,
  fetchOfficialLinkDetail
});

export function registerLinkSubmitForm(Alpine) {
  Alpine.data('linkSubmitForm', linkSubmitFormComponent);
}
