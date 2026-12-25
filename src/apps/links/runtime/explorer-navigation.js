import { parseCommentPermalink, watchCommentPermalink } from '../../../shared/comment-permalink.js';
import { updateLocalHistory } from '../../../core/navigation/client.js';
import { currentFilterKey } from './shared.js';

export function prepareLinksLocalNavigation(root, { url, sourceUrl, historyMode = 'push' }) {
  const from = new URL(sourceUrl, window.location.href);
  const target = new URL(url, from);
  if (from.origin !== window.location.origin || target.origin !== from.origin
    || from.pathname !== '/links' || target.pathname !== '/links' || from.hash || target.hash
    || !['', '?view=friends'].includes(from.search)
    || !['', '?view=friends'].includes(target.search))
    return null;
  const shell = root?.matches?.('.links-app-shell') ? root : root?.querySelector('.links-app-shell');
  const component = shell && window.Alpine?.$data?.(shell);
  if (!shell?.isConnected || !component || component.destroyed
    || typeof component.showPrimaryView !== 'function')
    return null;
  return () => {
    if (!shell.isConnected || component.destroyed)
      return false;
    component.selectedGroup = '';
    component.showPrimaryView(target.search ? 'friends' : 'links', {
      historyMode,
      targetUrl: target.href,
      scrollToTop: historyMode !== 'none'
    });
    return true;
  };
}

export const explorerNavigationMethods = {
  isSavedFeedScope() {
    return this.feedScope === 'favorite' || this.feedScope === 'later';
  },
  clearFeedSelection() {
    this.selectedFeedItemId = '';
    this.selectedFeedItem = null;
  },
  showPrimaryView(view, options = {}) {
    this.activeView = view;
    this.selectedLinkKey = '';
    this.selectedLink = null;
    this.feedScope = '';
    this.feedGroupName = '';
    this.feedLinkName = '';
    this.clearFeedSelection();
    this.commitNavigation(options);
  },
  showLinks() {
    this.showPrimaryView('links');
  },
  setGroup(key) {
    this.activeView = 'links';
    this.selectedGroup = this.groups.some((group) => group.key === key) ? key : '';
    this.selectedLinkKey = '';
    this.selectedLink = null;
    this.commitNavigation();
  },
  clearSearch() {
    this.searchQuery = '';
    this.$root.querySelector('.links-search')?.focus({ preventScroll: true });
  },
  showFriends(scrollToTop = true) {
    this.showPrimaryView('friends', { scrollToTop });
  },
  showUnreadFeed() {
    if (!this.canReadFeed)
      return;
    this.showFeedScope('unread');
  },
  showFeedScope(scope) {
    this.activeView = 'friends';
    this.feedScope = ['all', 'unread', 'favorite', 'later'].includes(scope) ? scope : 'all';
    this.feedGroupName = '';
    this.feedLinkName = '';
    this.clearFeedSelection();
    this.commitNavigation();
    const nextKey = currentFilterKey('', '', this.feedScope, this.canReadFeed);
    if (this.feedLoadedKey !== nextKey)
      this.replaceFeed();
    else
      this.ensureFeedState();
  },
  showFeedGroup(key) {
    const value = String(key || '').trim();
    this.activeView = 'friends';
    this.feedScope = '';
    this.feedGroupName = value;
    this.feedLinkName = '';
    this.clearFeedSelection();
    this.commitNavigation();
    if (this.feedLoadedKey !== currentFilterKey(value, '', 'all', this.canReadFeed))
      this.replaceFeed();
    else
      this.ensureFeedState();
  },
  showFeedSource(key) {
    const value = String(key || '').trim();
    if (!value)
      return;
    this.activeView = 'friends';
    this.feedScope = '';
    this.feedGroupName = '';
    this.feedLinkName = value;
    this.clearFeedSelection();
    this.commitNavigation();
    if (this.feedLoadedKey !== currentFilterKey('', value, 'all', this.canReadFeed))
      this.replaceFeed();
    else
      this.ensureFeedState();
  },
  showApply() {
    this.activeView = 'apply';
    this.selectedLinkKey = '';
    this.selectedLink = null;
    this.feedScope = '';
    this.feedGroupName = '';
    this.feedLinkName = '';
    this.clearFeedSelection();
    this.commitNavigation();
    window.dispatchEvent(new CustomEvent('links:submit-open'));
  },
  openSubmitAssistant() {
    this.showApply();
  },
  showBoard(scrollToTop = true) {
    this.activeView = 'board';
    this.selectedLinkKey = '';
    this.selectedLink = null;
    this.feedScope = '';
    this.feedGroupName = '';
    this.feedLinkName = '';
    this.clearFeedSelection();
    this.commitNavigation({ scrollToTop });
  },
  collapseDetail() {
    if (this.activeView === 'friends' && this.selectedFeedItem) {
      this.closeFeedItem();
      return;
    }
    if (this.activeView === 'links') {
      this.selectedLinkKey = '';
      this.selectedLink = null;
    }
    else if (this.activeView === 'friends') {
      this.feedScope = '';
      this.feedGroupName = '';
      this.feedLinkName = '';
      this.clearFeedSelection();
    }
    else {
      this.activeView = 'links';
    }
    this.commitNavigation();
  },
  commitNavigation({ historyMode = 'push', scrollToTop = true, targetUrl = '' } = {}) {
    const previousPermalink = parseCommentPermalink(window.location.hash);
    this.syncDetailFocus();
    if (historyMode !== 'none')
      this.syncUrl(historyMode, targetUrl);
    this.watchLocationPermalink();
    if (previousPermalink && !parseCommentPermalink(window.location.hash)) {
      window.dispatchEvent(new Event('hashchange'));
    }
    this.syncDocumentChrome();
    if (scrollToTop)
      this.scrollActivePaneToTop();
  },
  syncDetailFocus(initial = false) {
    const detailOpen = this.detailOpen();
    const opening = !initial && detailOpen && !this._detailWasOpen;
    const closing = !initial && !detailOpen && this._detailWasOpen;
    const source = document.activeElement;
    if (opening && this.$root.contains(source))
      this._detailTrigger = source;
    const focusDetail = opening && (window.innerWidth <= 768 || source?.matches?.(':focus-visible'));
    this._detailWasOpen = detailOpen;
    this.mobileDetailOpen = detailOpen;
    this.$nextTick(() => {
      this.syncWindowLayout();
      if (this.destroyed || this.detailOpen() !== detailOpen)
        return;
      if (focusDetail) {
        const controls = this.$root.querySelectorAll('.links-detail-back, .links-detail-close');
        Array.from(controls).find((control) => control.getClientRects().length)?.focus({ preventScroll: true });
      }
      else if (closing) {
        const target = this._detailTrigger;
        this._detailTrigger = null;
        if (target?.isConnected && target.getClientRects().length)
          target.focus({ preventScroll: true });
      }
    });
  },
  scrollActivePaneToTop() {
    const scroller = this.detailOpen()
      ? this.$root.querySelector('.links-detail-scroll')
      : this.$root.querySelector('.links-list-scroll');
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    scroller?.scrollTo?.({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  },
  watchLocationPermalink() {
    this._commentPermalinkCleanup?.();
    let permalinkActive = false;
    this._commentPermalinkCleanup = watchCommentPermalink(this.$root, (target) => {
      const wasActive = permalinkActive;
      permalinkActive = Boolean(target);
      if (target || wasActive)
        this.applyLocationState(false);
    });
  },
  applyLocationState(canonicalize = false) {
    if (typeof window === 'undefined')
      return;
    const previousFeedKey = currentFilterKey(this.feedGroupName, this.feedLinkName, this.feedScope, this.canReadFeed);
    const url = new URL(window.location.href, window.location.origin);
    const requestedView = url.searchParams.get('view') || '';
    const requestedGroup = url.searchParams.get('group') || '';
    const requestedLink = url.searchParams.get('link') || '';
    const requestedScope = url.searchParams.get('scope') || '';
    const requestedFeedItem = String(url.searchParams.get('itemId') || '').trim();
    const requestedFeedGroup = url.searchParams.get('groupName') || '';
    const requestedFeedLink = requestedFeedGroup ? '' : (url.searchParams.get('linkName') || '');
    const validGroup = requestedGroup && this.groups.some((group) => group.key === requestedGroup);
    const resolvedLink = this.links.find((link) => link.key === requestedLink) || null;
    let needsCanonicalUrl = Boolean(requestedView && !['friends', 'apply', 'board'].includes(requestedView));
    this.selectedGroup = '';
    this.selectedLinkKey = '';
    this.selectedLink = null;
    this.feedScope = '';
    this.feedGroupName = '';
    this.feedLinkName = '';
    this.selectedFeedItemId = '';
    this.selectedFeedItem = null;
    if (parseCommentPermalink(url.hash)) {
      this.activeView = 'board';
      needsCanonicalUrl = false;
    }
    else if (requestedView === 'board' || requestedView === 'apply') {
      this.activeView = requestedView;
      needsCanonicalUrl = needsCanonicalUrl
        || ['group', 'link', 'scope', 'groupName', 'linkName', 'itemId'].some((name) => url.searchParams.has(name));
    }
    else if (requestedView === 'friends') {
      this.activeView = 'friends';
      this.feedGroupName = requestedFeedGroup;
      this.feedLinkName = requestedFeedLink;
      this.feedScope = !requestedFeedGroup && !requestedFeedLink
        && ['all', 'unread', 'favorite', 'later'].includes(requestedScope)
        ? requestedScope
        : '';
      this.selectedFeedItemId = requestedFeedItem;
      needsCanonicalUrl = needsCanonicalUrl
        || url.searchParams.has('group')
        || url.searchParams.has('link')
        || (requestedScope && !['all', 'unread', 'favorite', 'later'].includes(requestedScope))
        || (Boolean(requestedFeedGroup) && url.searchParams.has('linkName'))
        || ((requestedFeedGroup || requestedFeedLink) && url.searchParams.has('scope'))
        || (requestedFeedItem && !this.feedScope && !requestedFeedGroup && !requestedFeedLink);
    }
    else {
      this.activeView = 'links';
      this.selectedGroup = validGroup ? requestedGroup : '';
      this.selectedLink = resolvedLink;
      this.selectedLinkKey = resolvedLink?.key || '';
      if (this.selectedLink && this.selectedGroup && this.selectedLink.groupKey !== this.selectedGroup) {
        this.selectedGroup = '';
        needsCanonicalUrl = true;
      }
      needsCanonicalUrl = needsCanonicalUrl
        || (url.searchParams.has('group') && !validGroup)
        || (url.searchParams.has('link') && !resolvedLink)
        || ['scope', 'groupName', 'linkName', 'itemId'].some((name) => url.searchParams.has(name));
    }
    this.syncDetailFocus(canonicalize);
    if (canonicalize && needsCanonicalUrl) {
      this.syncUrl('replace');
    }
    this.syncDocumentChrome();
    if (!canonicalize && this.activeView === 'friends' && this.detailOpen()) {
      const nextFeedKey = currentFilterKey(this.feedGroupName, this.feedLinkName, this.feedScope, this.canReadFeed);
      if (nextFeedKey !== previousFeedKey || nextFeedKey !== this.feedLoadedKey)
        this.replaceFeed();
      else if (this.selectedFeedItemId)
        this.restoreSelectedFeedItem(true);
      else
        this.ensureFeedState();
    }
  },
  syncUrl(mode = 'push', targetUrl = '') {
    if (typeof window === 'undefined')
      return;
    const url = new URL(targetUrl || window.location.href);
    if (this.activeView !== 'board' && parseCommentPermalink(url.hash))
      url.hash = '';
    for (const name of ['view', 'group', 'link', 'scope', 'groupName', 'linkName', 'itemId']) {
      url.searchParams.delete(name);
    }
    if (this.activeView === 'board' || this.activeView === 'apply') {
      url.searchParams.set('view', this.activeView);
    }
    else if (this.activeView === 'friends') {
      url.searchParams.set('view', 'friends');
      if (this.feedGroupName)
        url.searchParams.set('groupName', this.feedGroupName);
      else if (this.feedLinkName)
        url.searchParams.set('linkName', this.feedLinkName);
      else if (['all', 'unread', 'favorite', 'later'].includes(this.feedScope)) {
        url.searchParams.set('scope', this.feedScope);
      }
      if (this.selectedFeedItemId)
        url.searchParams.set('itemId', this.selectedFeedItemId);
    }
    else {
      if (this.selectedGroup)
        url.searchParams.set('group', this.selectedGroup);
      if (this.selectedLinkKey)
        url.searchParams.set('link', this.selectedLinkKey);
    }
    const target = `${url.pathname}${url.search}${url.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (target === current)
      return;
    const windowTitle = this.activeHeaderTitle() || this.allLinksTitle || '链接';
    const title = this.siteTitle ? `${windowTitle} - ${this.siteTitle}` : windowTitle;
    const chrome = { windowTitle, windowSubtitle: '' };
    if (typeof window.__browserSyncUiHistoryState === 'function') {
      const handled = window.__browserSyncUiHistoryState({ url: url.href, title, mode, chrome });
      if (handled !== false)
        return;
    }
    updateLocalHistory(url.href, { title, __browserNavChrome: chrome }, mode === 'replace' ? 'replace' : 'push');
  }
};
