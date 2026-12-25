import { formatFeedTime, normalizeText, readableHost } from './shared.js';

export const explorerViewMethods = {
  detailOpen() {
    if (this.activeView === 'links')
      return Boolean(this.selectedLink);
    if (this.activeView === 'friends')
      return Boolean(['all', 'unread', 'favorite', 'later'].includes(this.feedScope)
        || this.feedGroupName
        || this.feedLinkName);
    return this.activeView === 'apply' || this.activeView === 'board';
  },
  isLinkActive(key) {
    return this.activeView === 'links' && this.selectedLinkKey === String(key || '');
  },
  matchesFeedSource(el) {
    const query = normalizeText(this.searchQuery);
    if (!query)
      return true;
    const key = el?.dataset?.feedLinkKey || '';
    const indexed = key ? this._feedSourceByKey.get(key) : null;
    const label = el?.dataset?.feedLinkLabel || indexed?.label || el?.label || '';
    const desc = el?.dataset?.feedLinkDescription || indexed?.description || el?.description || '';
    return [label, desc].map(normalizeText).join(' ').includes(query);
  },
  visibleFeedSourceCount() {
    return this.feedSources.filter((source) => this.matchesFeedSource(source)).length;
  },
  readableLinkHost(url) {
    return readableHost(url || '');
  },
  feedPublishedLabel(value) {
    return formatFeedTime(value);
  },
  detailTitle() {
    if (this.activeView === 'apply')
      return '添加友链';
    if (this.activeView === 'board')
      return '留言板';
    if (this.activeView === 'friends')
      return this.selectedFeedItem?.title || this.activeFeedLabel();
    return this.selectedLink?.name || '链接详情';
  },
  detailSubtitle() {
    if (this.activeView === 'apply' || this.activeView === 'board')
      return '';
    if (this.activeView === 'friends') {
      if (this.selectedFeedItem)
        return this.selectedFeedItem.author || 'RSS 动态';
      if (this.feedLoading && this.feedReplacing)
        return '正在更新…';
      return `${this.feedItemCount} 条动态`;
    }
    return this.selectedLink ? readableHost(this.selectedLink.url) : '';
  },
  isGroupActive(key) {
    return (this.selectedGroup || '') === (key || '');
  },
  isFeedGroupActive(key) {
    return !this.feedLinkName && this.feedGroupName === String(key || '');
  },
  isFeedLinkActive(key) {
    return !this.feedGroupName && this.feedLinkName === String(key || '');
  },
  matchesLink(link) {
    if (!link || this.activeView === 'friends')
      return false;
    if (this.selectedGroup && link.groupKey !== this.selectedGroup)
      return false;
    const query = normalizeText(this.searchQuery);
    if (!query)
      return true;
    return [link.name, link.description, link.url].map(normalizeText).join(' ').includes(query);
  },
  shouldShowLink(el) {
    const key = el?.dataset?.linkKey || '';
    const link = this._linkByKey.get(key) || this.links.find((item) => item.key === key);
    return this.matchesLink(link);
  },
  hasVisibleGroup(groupKey) {
    return this.links.some((link) => link.groupKey === groupKey && this.matchesLink(link));
  },
  groupVisibleCount(groupKey) {
    return this.links.filter((link) => link.groupKey === groupKey && this.matchesLink(link)).length;
  },
  visibleCount() {
    return this.links.filter((link) => this.matchesLink(link)).length;
  },
  linkHost(el) {
    return readableHost(el?.dataset?.linkUrl || '');
  },
  sortedVisibleLinks() {
    const cacheKey = `${this.activeView}|${this.selectedGroup}|${this.sortMode}|${this.searchQuery}|${this.links.length}`;
    if (this._sortedCacheKey === cacheKey)
      return this._sortedCacheList;
    const sorted = this.links.filter((link) => this.matchesLink(link)).slice().sort((left, right) => {
      if (this.sortMode === 'name')
        return normalizeText(left.name).localeCompare(normalizeText(right.name), 'zh-CN');
      if (this.sortMode === 'recent') {
        const leftTime = left.createdAt ? Date.parse(left.createdAt) : 0;
        const rightTime = right.createdAt ? Date.parse(right.createdAt) : 0;
        if (leftTime !== rightTime)
          return rightTime - leftTime;
        return normalizeText(left.name).localeCompare(normalizeText(right.name), 'zh-CN');
      }
      if (left.priority !== right.priority)
        return Number(right.priority || 0) - Number(left.priority || 0);
      return normalizeText(left.name).localeCompare(normalizeText(right.name), 'zh-CN');
    });
    const orderMap = new Map();
    for (let i = 0; i < sorted.length; i += 1)
      orderMap.set(sorted[i].key, i);
    this._sortedCacheKey = cacheKey;
    this._sortedCacheList = sorted;
    this._orderByKey = orderMap;
    return sorted;
  },
  activeGroupLabel() {
    if (!this.selectedGroup)
      return this.allLinksTitle;
    return this.groups.find((group) => group.key === this.selectedGroup)?.label || '当前分组';
  },
  activeFeedLabel() {
    if (this.feedScope === 'favorite')
      return '收藏';
    if (this.feedScope === 'later')
      return '稍后阅读';
    if (this.feedScope === 'unread')
      return '未读动态';
    if (this.feedLinkName)
      return this.feedSources.find((source) => source.key === this.feedLinkName)?.label || '当前来源';
    if (this.feedGroupName)
      return this.feedGroups.find((group) => group.key === this.feedGroupName)?.label || '当前分组动态';
    return '朋友圈';
  },
  activeHeaderTitle() {
    if (this.activeView === 'apply')
      return '添加友链';
    if (this.activeView === 'board')
      return '留言板';
    if (this.activeView === 'friends')
      return this.activeFeedLabel();
    return this.activeGroupLabel();
  },
  resultSummary() {
    if (this.activeView === 'apply')
      return '自动识别当前账号可用的提交方式';
    if (this.activeView === 'board')
      return '友链申请与站点留言';
    if (this.activeView === 'friends') {
      if (this.feedLoading && this.feedReplacing)
        return '正在更新动态…';
      if (this.feedStatus === 'disabled')
        return '公开 RSS 动态未开启';
      if (this.feedStatus === 'error')
        return '动态加载失败';
      if (this.feedStatus === 'checking')
        return '正在确认公开状态…';
      return `${this.feedItemCount} 条动态已加载`;
    }
    const count = this.visibleCount();
    if (this.searchQuery.trim())
      return `${count} 个搜索结果`;
    if (this.selectedGroup)
      return `${count} 个友链`;
    return `共 ${this.totalLinks} 个友链`;
  },
  emptyTitle() {
    return this.searchQuery.trim() ? '没有匹配的友链' : '该分组暂无友链';
  },
  emptyText() {
    if (this.searchQuery.trim())
      return `换一个关键词，或者回到${this.allLinksTitle}继续浏览。`;
    return `这个分组还没有收录站点，可以返回${this.allLinksTitle}继续浏览。`;
  },
  feedStatusTitle() {
    if (this.feedScope === 'favorite' && this.feedStatus === 'empty')
      return '还没有收藏内容';
    if (this.feedScope === 'later' && this.feedStatus === 'empty')
      return '稍后阅读是空的';
    if (this.feedScope === 'unread' && this.feedStatus === 'empty')
      return '动态都已读完';
    if (this.feedStatus === 'disabled')
      return '朋友圈暂未公开';
    if (this.feedStatus === 'error')
      return '朋友圈加载失败';
    if (this.feedStatus === 'empty')
      return this.feedGroupName || this.feedLinkName ? '当前来源暂无动态' : '这里还没有 RSS 动态';
    if (this.feedStatus === 'checking' || this.feedStatus === 'unknown')
      return '正在确认朋友圈状态';
    return '这里还没有 RSS 动态';
  },
  feedStatusText() {
    if (this.feedStatusMessage)
      return this.feedStatusMessage;
    if (this.feedStatus === 'disabled')
      return '管理员可在链接管理插件的 RSS 订阅设置中开启公开动态。';
    if (this.feedStatus === 'empty')
      return this.feedGroupName || this.feedLinkName
        ? '可以切换到全部动态，或等待该来源下次同步。'
        : this.canReadFeed
          ? '收藏或稍后阅读的内容会保存在 PluginLinks 中；未读状态也会在这里同步。'
          : '请在 PluginLinks 中启用友链 RSS 和公开动态；完成首次抓取后，内容会显示在这里。';
    if (this.feedStatus === 'checking' || this.feedStatus === 'unknown')
      return '不会显示骨架屏，确认完成后会直接展示结果。';
    return '请稍后重试。';
  },
  feedStatusIcon() {
    if (this.feedScope === 'favorite')
      return 'icon-[lucide--star]';
    if (this.feedScope === 'later')
      return 'icon-[lucide--bookmark]';
    if (this.feedScope === 'unread')
      return 'icon-[lucide--mail-check]';
    if (this.feedStatus === 'disabled')
      return 'icon-[lucide--lock-keyhole]';
    if (this.feedStatus === 'error')
      return 'icon-[lucide--circle-alert]';
    if (this.feedStatus === 'checking' || this.feedStatus === 'unknown')
      return 'icon-[lucide--loader-circle] is-spinning';
    return 'icon-[lucide--rss]';
  },
  cardOrder(el) {
    const key = el?.dataset?.linkKey || '';
    if (!key)
      return 0;
    this.sortedVisibleLinks();
    return this._orderByKey.get(key) ?? 0;
  }
};
