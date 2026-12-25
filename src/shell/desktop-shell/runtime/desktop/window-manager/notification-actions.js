import {
  NOTIFICATION_PAGE_SIZE,
  assertNotificationMutationResponse,
  buildDeleteNotificationUrl,
  buildMarkNotificationReadUrl,
  buildUserNotificationUrl,
  fetchNotificationWithTimeout,
  formatNotificationActionFailure,
  isJsonResponse,
  normalizeNotification,
  resolveCurrentUsername
} from './notification-api.js';

export function createNotificationActionMethods({ wmLog }) {
  return {
    async loadNotifications({ force = false, animate = false } = {}) {
      if (!this.notificationCenterAuthenticated && this.notificationCenterAuthResolved) {
        this.notificationController?.abort();
        this.notificationLoading = false;
        this.resetNotificationCollection();
        this.notificationLoaded = true;
        this.notificationUsername = '';
        this.setNotificationState('guest', '');
        return;
      }
      if (this.notificationLoading)
        return;
      if (this.notificationLoaded && !force) {
        this.notificationOpenScrollPending = false;
        return;
      }
      this.notificationLoading = true;
      this.notificationMoreController?.abort();
      this.notificationLoadingMore = false;
      this.notificationLoadMoreError = '';
      this.notificationController?.abort();
      this.notificationController = new AbortController();
      if (this.notificationLoadingStatusTimer) {
        window.clearTimeout(this.notificationLoadingStatusTimer);
        this.notificationLoadingStatusTimer = null;
      }
      this.setNotificationState('loading', '');
      this.notificationLoadingStatusTimer = window.setTimeout(() => {
        this.notificationLoadingStatusTimer = null;
        if (this.notificationLoading && this.notificationCenterVisible && this.notificationStatus === 'loading') {
          this.notificationStatusText = '正在加载通知...';
        }
      }, 450);
      try {
        const user = await resolveCurrentUsername(this.notificationController.signal);
        if (user.status === 'unauthenticated') {
          this.notificationCenterAuthenticated = false;
          this.notificationCenterAuthResolved = true;
          if (this.$el?.dataset) {
            this.$el.dataset.notificationCenterAuthenticated = 'false';
          }
          this.resetNotificationCollection();
          this.notificationLoaded = true;
          this.notificationUsername = '';
          this.setNotificationState('unauthenticated', '登录后查看通知');
          return;
        }
        if (user.status === 'unsupported') {
          this.notificationCenterAuthenticated = false;
          this.notificationCenterAuthResolved = true;
          if (this.$el?.dataset) {
            this.$el.dataset.notificationCenterAuthenticated = 'false';
          }
          this.resetNotificationCollection();
          this.notificationLoaded = true;
          this.notificationUsername = '';
          this.setNotificationState('unsupported', '当前 Halo 未开放用户通知接口');
          return;
        }
        if (user.status !== 'authenticated') {
          throw new Error('Unable to resolve current user');
        }
        this.notificationCenterAuthenticated = true;
        this.notificationCenterAuthResolved = true;
        if (this.$el?.dataset) {
          this.$el.dataset.notificationCenterAuthenticated = 'true';
        }
        this.notificationUsername = user.username;
        const requestOptions = {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
          signal: this.notificationController.signal
        };
        const [result, unreadResult] = await Promise.all([
          fetchNotificationWithTimeout(buildUserNotificationUrl(user.username, { unreadOnly: false, page: 1, pageSize: NOTIFICATION_PAGE_SIZE }), requestOptions),
          fetchNotificationWithTimeout(buildUserNotificationUrl(user.username, { unreadOnly: true, page: 1, pageSize: 1 }), requestOptions).catch(() => null)
        ]);
        const { response, body } = result;
        const { response: unreadResponse, body: unreadBody } = unreadResult || {};
        if (response.status === 401 || response.status === 403 || response.redirected) {
          this.notificationCenterAuthenticated = false;
          this.notificationCenterAuthResolved = true;
          if (this.$el?.dataset) {
            this.$el.dataset.notificationCenterAuthenticated = 'false';
          }
          this.resetNotificationCollection();
          this.notificationLoaded = true;
          this.notificationUsername = '';
          this.setNotificationState('unauthenticated', '登录后查看通知');
          return;
        }
        if (response.status === 404) {
          this.notificationCenterAuthenticated = false;
          this.notificationCenterAuthResolved = true;
          if (this.$el?.dataset) {
            this.$el.dataset.notificationCenterAuthenticated = 'false';
          }
          this.resetNotificationCollection();
          this.notificationLoaded = true;
          this.notificationUsername = '';
          this.setNotificationState('unsupported', '当前 Halo 未开放用户通知接口');
          return;
        }
        if (!response.ok || !isJsonResponse(response)) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = JSON.parse(body);
        const items = Array.isArray(data.items) ? data.items.map(normalizeNotification) : [];
        const parsedTotalCount = Number(data.total);
        const totalCount = Number.isFinite(parsedTotalCount)
          ? Math.max(items.length, parsedTotalCount)
          : items.length;
        let unreadCount = items.filter((item) => item.unread).length;
        if (unreadResponse?.ok && isJsonResponse(unreadResponse)) {
          const unreadData = JSON.parse(unreadBody);
          const parsedUnreadCount = Number(unreadData.total);
          if (Number.isFinite(parsedUnreadCount)) {
            unreadCount = Math.max(0, parsedUnreadCount);
          }
        }
        this.notificationItems = items;
        this.notificationLoadedCount = items.length;
        this.notificationHasMore = items.length < totalCount;
        this.notificationNextPage = 2;
        this.notificationLoadMoreError = '';
        this.syncNotificationGroups();
        this.notificationUnreadCount = unreadCount;
        this.notificationTotalCount = totalCount;
        this.notificationLoaded = true;
        this.setNotificationState(items.length ? 'ready' : 'empty', '');
      }
      catch (error) {
        if (error?.name !== 'AbortError') {
          this.setNotificationState('error', '通知加载失败，稍后重试');
          wmLog('notification center load failed', error?.message || String(error || ''));
        }
      }
      finally {
        if (this.notificationLoadingStatusTimer) {
          window.clearTimeout(this.notificationLoadingStatusTimer);
          this.notificationLoadingStatusTimer = null;
        }
        this.notificationLoading = false;
        if (this.notificationCenterVisible) {
          await this.$nextTick();
          const scrollEl = this.$refs.notificationCenterScroll;
          if (this.notificationOpenScrollPending && (!scrollEl || scrollEl.scrollTop <= 1)) {
            if (scrollEl)
              scrollEl.scrollTop = 0;
            this.notificationOpenScrollPending = false;
          }
          if (animate) {
            this.notificationMotion?.refreshContent(this.$refs.notificationCenterPanel);
          }
        }
      }
    },
    async loadMoreNotifications() {
      if (this.notificationLoading
        || this.notificationLoadingMore
        || !this.notificationHasMore
        || !this.notificationUsername)
        return;
      const page = this.notificationNextPage;
      this.notificationLoadingMore = true;
      this.notificationLoadMoreError = '';
      this.notificationMoreController?.abort();
      this.notificationMoreController = new AbortController();
      try {
        const { response, body } = await fetchNotificationWithTimeout(buildUserNotificationUrl(this.notificationUsername, {
          unreadOnly: false,
          page,
          pageSize: NOTIFICATION_PAGE_SIZE
        }), {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
          signal: this.notificationMoreController.signal
        });
        if (!response.ok || !isJsonResponse(response)) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = JSON.parse(body);
        const nextItems = Array.isArray(data.items) ? data.items.map(normalizeNotification) : [];
        const mergedItems = new Map(this.notificationItems.map((item) => [item.key, item]));
        nextItems.forEach((item) => mergedItems.set(item.key, item));
        this.notificationItems = Array.from(mergedItems.values());
        this.notificationLoadedCount = this.notificationItems.length;
        const parsedTotalCount = Number(data.total);
        if (Number.isFinite(parsedTotalCount)) {
          this.notificationTotalCount = Math.max(this.notificationLoadedCount, parsedTotalCount);
        }
        this.notificationNextPage = page + 1;
        this.notificationHasMore = (nextItems.length > 0
          && this.notificationLoadedCount < this.notificationTotalCount);
        this.syncNotificationGroups();
        await this.$nextTick();
        this.notificationMotion?.refreshContent(this.$refs.notificationCenterPanel);
      }
      catch (error) {
        if (error?.name !== 'AbortError') {
          this.notificationLoadMoreError = '更多通知加载失败，请重试';
          wmLog('notification center load-more failed', error?.message || String(error || ''));
        }
      }
      finally {
        this.notificationLoadingMore = false;
      }
    },
    async markNotificationAsRead(item) {
      if (!item?.id || !item.unread)
        return true;
      item.unread = false;
      this.notificationUnreadCount = Math.max(0, this.notificationUnreadCount - 1);
      this.syncNotificationGroups();
      if (!this.notificationUsername) {
        if (!this.notificationShowRead && this.notificationVisibleGroups().length === 0) {
          this.setNotificationState('empty', '暂无未读通知');
        }
        return true;
      }
      try {
        const { response } = await fetchNotificationWithTimeout(buildMarkNotificationReadUrl(this.notificationUsername, item.id), {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        });
        assertNotificationMutationResponse(response);
        if (!this.notificationShowRead && this.notificationVisibleGroups().length === 0) {
          this.setNotificationState('empty', '暂无未读通知');
        }
        return true;
      }
      catch (error) {
        item.unread = true;
        this.notificationUnreadCount += 1;
        this.syncNotificationGroups();
        this.setNotificationState('ready', '');
        this.setNotificationActionMessage(formatNotificationActionFailure(error, '标记已读'));
        wmLog('notification mark-as-read failed', error?.message || String(error || ''));
        return false;
      }
    },
    async deleteNotification(item) {
      if (!item)
        return false;
      item.dismissed = true;
      this.syncNotificationGroups();
      if (!this.notificationUsername || !item.id) {
        this.notificationItems = this.notificationItems.filter((entry) => entry !== item);
        this.notificationLoadedCount = Math.max(0, this.notificationLoadedCount - 1);
        this.notificationTotalCount = Math.max(0, this.notificationTotalCount - 1);
        this.notificationHasMore = this.notificationLoadedCount < this.notificationTotalCount;
        return true;
      }
      try {
        const { response } = await fetchNotificationWithTimeout(buildDeleteNotificationUrl(this.notificationUsername, item.id), {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        });
        assertNotificationMutationResponse(response);
        this.notificationItems = this.notificationItems.filter((entry) => entry !== item);
        this.notificationLoadedCount = Math.max(0, this.notificationLoadedCount - 1);
        this.notificationTotalCount = Math.max(0, this.notificationTotalCount - 1);
        this.notificationHasMore = this.notificationLoadedCount < this.notificationTotalCount;
        this.syncNotificationGroups();
        return true;
      }
      catch (error) {
        wmLog('notification delete failed', error?.message || String(error || ''));
        item.dismissed = false;
        this.syncNotificationGroups();
        this.setNotificationActionMessage(formatNotificationActionFailure(error, '删除通知'));
        return false;
      }
    },
    async dismissNotification(item, event) {
      if (!item)
        return;
      const card = event?.currentTarget?.closest('.notification-center-card');
      if (item.unread) {
        if (!this.notificationShowRead && card) {
          await this.notificationMotion?.dismissCard(card);
        }
        const marked = await this.markNotificationAsRead(item);
        if (!marked) {
          await this.$nextTick();
          this.notificationMotion?.refreshContent(this.$refs.notificationCenterPanel);
        }
        return;
      }
      if (card) {
        await this.notificationMotion?.dismissCard(card);
      }
      const deleted = await this.deleteNotification(item);
      if (deleted && this.notificationHasMore) {
        await this.loadNotifications({ force: true });
      }
    },
    async markNotificationGroupAsRead(group, event) {
      if (!group?.key || this.notificationGroupActionBusyKey)
        return;
      const unreadItems = group.items.filter((item) => !item.dismissed && item.unread);
      if (unreadItems.length === 0) {
        this.closeNotificationGroupMenu();
        return;
      }
      this.notificationGroupActionBusyKey = group.key;
      const groupEl = event?.currentTarget?.closest('.notification-center-group');
      const unreadKeys = new Set(unreadItems.map((item) => item.key));
      const cards = !this.notificationShowRead && groupEl
        ? Array.from(groupEl.querySelectorAll('.notification-center-card')).filter((card) => unreadKeys.has(card.dataset.notificationItemKey))
        : [];
      try {
        this.closeNotificationGroupMenu();
        if (cards.length > 0) {
          await this.notificationMotion?.dismissCards(cards);
        }
        await Promise.allSettled(unreadItems.map((item) => this.markNotificationAsRead(item)));
        this.syncNotificationGroups();
        if (!this.notificationShowRead && this.notificationVisibleGroups().length === 0) {
          this.setNotificationState('empty', '暂无未读通知');
        }
      }
      finally {
        this.notificationGroupActionBusyKey = '';
      }
    },
    async clearReadNotificationGroup(group, event) {
      if (!group?.key
        || this.notificationGroupConfirmKey !== group.key
        || this.notificationGroupActionBusyKey)
        return;
      const readItems = group.items.filter((item) => !item.dismissed && !item.unread);
      if (readItems.length === 0) {
        this.closeNotificationGroupMenu();
        return;
      }
      this.notificationGroupActionBusyKey = group.key;
      const groupEl = event?.currentTarget?.closest('.notification-center-group');
      const readKeys = new Set(readItems.map((item) => item.key));
      const cards = this.notificationShowRead && groupEl
        ? Array.from(groupEl.querySelectorAll('.notification-center-card')).filter((card) => readKeys.has(card.dataset.notificationItemKey))
        : [];
      try {
        this.closeNotificationGroupMenu();
        if (cards.length > 0) {
          await this.notificationMotion?.dismissCards(cards);
        }
        const results = await Promise.all(readItems.map((item) => this.deleteNotification(item)));
        if (results.some(Boolean) && this.notificationHasMore) {
          await this.loadNotifications({ force: true });
        }
        this.syncNotificationGroups();
      }
      finally {
        this.notificationGroupActionBusyKey = '';
      }
    },
    async markAllNotificationsAsRead() {
      if (this.notificationMarkingAllRead || this.notificationUnreadCount <= 0)
        return;
      this.notificationMarkingAllRead = true;
      const panel = this.$refs.notificationCenterPanel;
      if (panel && !this.notificationShowRead) {
        const cards = Array.from(panel.querySelectorAll('.notification-center-card.is-unread'));
        if (cards.length > 0) {
          await this.notificationMotion?.dismissCards(cards);
        }
      }
      const unreadItems = this.notificationGroups.flatMap((group) => group.items).filter((item) => item.unread);
      try {
        await Promise.allSettled(unreadItems.map((item) => this.markNotificationAsRead(item)));
        this.syncNotificationGroups();
        if (!this.notificationShowRead && this.notificationVisibleGroups().length === 0) {
          this.setNotificationState('empty', '暂无未读通知');
        }
      }
      finally {
        this.notificationMarkingAllRead = false;
      }
    }
  };
}
