import { openLazyPanel } from '../../../../lazy-panels/loader.ts';
import { openOverlay } from '../../../../../core/overlay/index.ts';
import { NOTIFICATION_GROUP_PAGE_SIZE, groupNotifications } from './notification-api.js';

export function createNotificationPanelMethods({ wmLog }) {
  return {
    toggleNotificationCenter() {
      if (this.notificationCenterOpen) {
        void this.closeNotificationCenter();
        return;
      }
      void this.openNotificationCenter();
    },
    resetNotificationCollection() {
      this.notificationMoreController?.abort();
      this.notificationItems = [];
      this.notificationGroups = [];
      this.notificationExpandedGroupKey = '';
      this.notificationGroupDisplayLimits = {};
      this.notificationGroupMenuKey = '';
      this.notificationGroupConfirmKey = '';
      this.notificationLoadedCount = 0;
      this.notificationHasMore = false;
      this.notificationNextPage = 2;
      this.notificationLoadingMore = false;
      this.notificationLoadMoreError = '';
      this.notificationUnreadCount = 0;
      this.notificationTotalCount = 0;
    },
    loadNotificationPanel() {
      return openLazyPanel('notification-center');
    },
    loadNotificationMotion() {
      return import('../notification-center-motion.js');
    },
    async openNotificationCenter(_options = {}) {
      if (this.notificationWidgetsDisposed)
        return;
      this.dismissMenus();
      const alreadyOpen = this.notificationCenterOpen && this.notificationCenterVisible;
      this.notificationCenterOpen = true;
      if (alreadyOpen) {
        this.syncNotificationWidgets();
        void this.ensureNotificationWidgetData();
        if (this.notificationCenterAuthenticated) {
          void this.loadNotifications();
        }
        return;
      }
      const activeElement = document.activeElement;
      this.notificationCenterRestoreFocusEl = activeElement && activeElement !== document.body
        && !this.$refs.notificationCenterPanel?.contains(activeElement)
        ? activeElement
        : this.notificationCenterRestoreFocusEl || this.$refs.notificationCenterTrigger || this.$refs.notificationCenterFallbackTrigger || null;
      const token = ++this.notificationMotionToken;
      if (!this.notificationMotion && !this.notificationMotionPromise) {
        this.notificationMotionPromise = this.loadNotificationMotion().catch((error) => {
          wmLog('notification motion unavailable', error?.message);
          this.notificationMotionPromise = null;
          return null;
        });
      }
      const motion = this.notificationMotionPromise;
      try {
        await this.loadNotificationPanel();
      }
      catch (error) {
        if (token !== this.notificationMotionToken)
          return;
        wmLog('notification panel unavailable', error?.message);
        this.notificationCenterOpen = false;
        this.notificationCenterRestoreFocusEl = null;
        this.notificationCenterAnimating = false;
        this.notificationCenterMotionPhase = 'idle';
        return;
      }
      if (token !== this.notificationMotionToken)
        return;
      if (motion && !this.notificationMotion) {
        const ready = motion.then((module) => {
          if (module && token === this.notificationMotionToken && !this.notificationMotion) {
            this.notificationMotion = module.createNotificationCenterMotion();
          }
        }).catch((error) => wmLog('notification motion initialization failed', error?.message));
        // Give the parallel import a short head start without blocking on a slow network.
        let timer;
        await Promise.race([ready, new Promise((resolve) => { timer = window.setTimeout(resolve, 50); })]);
        window.clearTimeout(timer);
        if (token !== this.notificationMotionToken)
          return;
      }
      this.syncNotificationWidgets();
      void this.ensureNotificationWidgetData();
      this.notificationExpandedGroupKey = '';
      this.notificationGroupDisplayLimits = {};
      this.notificationGroupMenuKey = '';
      this.notificationGroupConfirmKey = '';
      this.notificationOpenScrollPending = true;
      this.notificationCenterVisible = true;
      if (!this._notificationOverlayHandle?.isOpen?.()) {
        this._notificationOverlayHandle = openOverlay({
          id: 'notification-center',
          triggerEl: this.notificationCenterRestoreFocusEl || null,
          panelEl: this.$refs.notificationCenterPanel || null,
          restoreFocus: false,
          onClose: () => {
            if (this.notificationCenterOpen || this.notificationCenterVisible) {
              void this.closeNotificationCenter({ restoreFocus: true });
            }
          }
        });
      }
      this.scheduleNotificationWeatherRefresh();
      this.notificationCenterAnimating = true;
      this.notificationCenterMotionPhase = 'opening';
      document.body.classList.add('notification-center-open');
      await this.$nextTick();
      if (token !== this.notificationMotionToken || !this.notificationCenterOpen)
        return;
      if (this.$refs.notificationCenterScroll) {
        this.$refs.notificationCenterScroll.scrollTop = 0;
      }
      else if (this.$refs.notificationCenterPanel) {
        this.$refs.notificationCenterPanel.scrollTop = 0;
      }
      this.$refs.notificationCenterClose?.focus?.({ preventScroll: true });
      if (token !== this.notificationMotionToken)
        return;
      if (this.notificationCenterAuthenticated || !this.notificationCenterAuthResolved) {
        void this.loadNotifications();
      }
      else {
        this.resetNotificationCollection();
        this.notificationLoaded = true;
        this.notificationUsername = '';
        this.setNotificationState('guest', '');
      }
      await this.notificationMotion?.open?.(this.$refs.notificationCenterPanel);
      if (token !== this.notificationMotionToken)
        return;
      this.notificationCenterAnimating = false;
      this.notificationCenterMotionPhase = 'idle';
      const panel = this.$refs.notificationCenterPanel;
      if (panel && !panel.contains(document.activeElement)) {
        // Alpine may reveal x-show on the next frame after reduced motion settles.
        requestAnimationFrame(() => {
          if (token !== this.notificationMotionToken || panel.contains(document.activeElement))
            return;
          (this.$refs.notificationCenterClose || panel).focus({ preventScroll: true });
        });
      }
    },
    async closeNotificationCenter({ restoreFocus = true } = {}) {
      if (!this.notificationCenterVisible && !this.notificationCenterOpen)
        return;
      if (!restoreFocus)
        this.notificationCenterRestoreFocusEl = null;
      const token = ++this.notificationMotionToken;
      this.notificationGroupMotionToken += 1;
      this.notificationOpenScrollPending = false;
      this.notificationGroupMenuKey = '';
      this.notificationGroupConfirmKey = '';
      this.notificationCenterOpen = false;
      if (!this.notificationCenterVisible) {
        this.notificationCenterRestoreFocusEl = null;
        return;
      }
      const overlayHandle = this._notificationOverlayHandle;
      this._notificationOverlayHandle = null;
      overlayHandle?.close({ restoreFocus: false });
      this.notificationCenterAnimating = true;
      this.notificationCenterMotionPhase = 'closing';
      await this.$nextTick();
      if (token !== this.notificationMotionToken)
        return;
      await this.notificationMotion?.close?.(this.$refs.notificationCenterPanel);
      if (token !== this.notificationMotionToken)
        return;
      this.notificationCenterVisible = false;
      this.clearNotificationWeatherRefreshTimer();
      this.notificationCenterAnimating = false;
      this.notificationCenterMotionPhase = 'idle';
      if (this.notificationLoadingStatusTimer) {
        window.clearTimeout(this.notificationLoadingStatusTimer);
        this.notificationLoadingStatusTimer = null;
      }
      document.body.classList.remove('notification-center-open');
      const restoreTarget = this.notificationCenterRestoreFocusEl;
      this.notificationCenterRestoreFocusEl = null;
      const activeElement = document.activeElement;
      const panelOwnsFocus = activeElement === document.body
        || this.$refs.notificationCenterPanel?.contains(activeElement);
      if (restoreFocus && panelOwnsFocus && restoreTarget?.isConnected && typeof restoreTarget.focus === 'function') {
        restoreTarget.focus({ preventScroll: true });
      }
    },
    handleNotificationScroll() {
      const scrollEl = this.$refs.notificationCenterScroll;
      if (this.notificationOpenScrollPending && scrollEl?.scrollTop > 1) {
        this.notificationOpenScrollPending = false;
      }
    },
    notificationFocusableElements() {
      const panel = this.$refs.notificationCenterPanel;
      if (!panel)
        return [];
      return Array.from(panel.querySelectorAll([
        'button:not([disabled])',
        'a[href]',
        '[role="link"][tabindex="0"]',
        '[role="button"][tabindex="0"]',
        '[tabindex]:not([tabindex="-1"])'
      ].join(','))).filter((element) => (
        element.getAttribute('aria-hidden') !== 'true'
        && element.getClientRects().length > 0
      ));
    },
    handleNotificationFocusTrap(event) {
      if (event.key !== 'Tab' || !this.notificationCenterVisible)
        return;
      const focusable = this.notificationFocusableElements();
      if (focusable.length === 0) {
        event.preventDefault();
        this.$refs.notificationCenterPanel?.focus?.({ preventScroll: true });
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !this.$refs.notificationCenterPanel?.contains(active))) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      }
      else if (!event.shiftKey && (active === last || !this.$refs.notificationCenterPanel?.contains(active))) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    },
    setNotificationState(status, text = '') {
      this.notificationStatus = status;
      this.notificationStatusText = text;
    },
    setNotificationActionMessage(message = '') {
      this.notificationActionMessage = message;
      if (this.notificationActionMessageTimer) {
        window.clearTimeout(this.notificationActionMessageTimer);
      }
      this.notificationActionMessageTimer = message
        ? window.setTimeout(() => {
          this.notificationActionMessage = '';
          this.notificationActionMessageTimer = null;
        }, 4500)
        : null;
    },
    notificationCenterDisplayTitle() {
      if (!this.notificationCenterAuthResolved || this.notificationCenterAuthenticated) {
        return this.notificationCenterTitle;
      }
      return this.notificationCenterGuestTitle;
    },
    notificationVisibleGroups() {
      if (this.notificationExpandedGroupKey) {
        return this.notificationGroups.filter((group) => group.key === this.notificationExpandedGroupKey)
          .filter((group) => this.notificationGroupItems(group).length > 0);
      }
      return this.notificationGroups.filter((group) => this.notificationGroupItems(group).length > 0);
    },
    notificationGroupItems(group) {
      return group.items.filter((item) => !item.dismissed && (this.notificationShowRead || item.unread));
    },
    notificationExpandedItems(group) {
      const limit = this.notificationGroupDisplayLimits[group?.key] || NOTIFICATION_GROUP_PAGE_SIZE;
      return this.notificationGroupItems(group).slice(0, limit);
    },
    notificationGroupRemainingCount(group) {
      return Math.max(0, this.notificationGroupItems(group).length - this.notificationExpandedItems(group).length);
    },
    showMoreNotificationGroupItems(group) {
      if (!group?.key)
        return;
      const current = this.notificationGroupDisplayLimits[group.key] || NOTIFICATION_GROUP_PAGE_SIZE;
      this.notificationGroupDisplayLimits = {
        ...this.notificationGroupDisplayLimits,
        [group.key]: current + NOTIFICATION_GROUP_PAGE_SIZE
      };
    },
    notificationGroupUnreadCount(group) {
      return group?.items?.filter((item) => !item.dismissed && item.unread).length || 0;
    },
    notificationGroupReadCount(group) {
      return group?.items?.filter((item) => !item.dismissed && !item.unread).length || 0;
    },
    notificationItemActionLabel(item) {
      return item?.unread ? '标为已读' : '删除此通知';
    },
    isNotificationGroupMenuOpen(group) {
      return !!group?.key && this.notificationGroupMenuKey === group.key;
    },
    toggleNotificationGroupMenu(group) {
      if (!group?.key)
        return;
      const nextKey = this.notificationGroupMenuKey === group.key ? '' : group.key;
      this.notificationGroupMenuKey = nextKey;
      this.notificationGroupConfirmKey = '';
    },
    closeNotificationGroupMenu() {
      this.notificationGroupMenuKey = '';
      this.notificationGroupConfirmKey = '';
    },
    requestNotificationGroupClear(group) {
      if (!group?.key || this.notificationGroupReadCount(group) <= 0)
        return;
      this.notificationGroupConfirmKey = group.key;
    },
    cancelNotificationGroupClear() {
      this.notificationGroupConfirmKey = '';
    },
    notificationSummaryText() {
      if (this.notificationTotalCount <= 0 && this.notificationUnreadCount <= 0)
        return '';
      if (this.notificationUnreadCount > 0) {
        return `${this.notificationUnreadCount} 条未读 · ${this.notificationTotalCount} 条通知`;
      }
      return this.notificationShowRead ? `${this.notificationTotalCount} 条通知` : '暂无未读通知';
    },
    notificationEmptyText() {
      if (this.notificationLoading || this.notificationStatus === 'loading')
        return '';
      if (!this.notificationLoaded)
        return '';
      if (['unauthenticated', 'unsupported', 'error'].includes(this.notificationStatus))
        return '';
      if (this.notificationVisibleGroups().length > 0)
        return '';
      return this.notificationShowRead ? '暂无通知' : '暂无未读通知';
    },
    async setNotificationReadFilter(showRead = false) {
      const nextValue = showRead === true;
      if (this.notificationShowRead === nextValue)
        return;
      const token = ++this.notificationFilterMotionToken;
      this.notificationGroupMotionToken += 1;
      this.notificationMotion?.prepareFilterSwitch(this.$refs.notificationCenterPanel);
      this.notificationFilterSwitching = true;
      this.notificationShowRead = nextValue;
      this.notificationExpandedGroupKey = '';
      this.notificationGroupDisplayLimits = {};
      this.closeNotificationGroupMenu();
      await this.$nextTick();
      if (token !== this.notificationFilterMotionToken)
        return;
      this.notificationMotion?.finishFilterSwitch(this.$refs.notificationCenterPanel, nextValue ? 'all' : 'unread');
      window.setTimeout(() => {
        if (token === this.notificationFilterMotionToken) {
          this.notificationFilterSwitching = false;
        }
      }, 240);
    },
    toggleNotificationReadFilter() {
      this.setNotificationReadFilter(!this.notificationShowRead);
    },
    isNotificationGroupExpanded(group) {
      return !!group?.key && this.notificationExpandedGroupKey === group.key;
    },
    async openNotificationGroup(group) {
      if (!group?.key)
        return;
      if (this.notificationExpandedGroupKey === group.key)
        return;
      const token = ++this.notificationGroupMotionToken;
      this.notificationGroupDisplayLimits = {
        ...this.notificationGroupDisplayLimits,
        [group.key]: NOTIFICATION_GROUP_PAGE_SIZE
      };
      this.closeNotificationGroupMenu();
      const escapedKey = window.CSS?.escape ? CSS.escape(group.key) : group.key;
      const collapsedEl = this.$refs.notificationCenterPanel?.querySelector(`[data-notification-group-key="${escapedKey}"]`);
      await this.notificationMotion?.expandStack(collapsedEl);
      if (token !== this.notificationGroupMotionToken)
        return;
      this.notificationExpandedGroupKey = group.key;
      await this.$nextTick();
      if (token !== this.notificationGroupMotionToken)
        return;
      const expandedEl = this.$refs.notificationCenterPanel?.querySelector(`[data-notification-group-key="${escapedKey}"]`);
      await this.notificationMotion?.revealExpandedGroup(expandedEl);
    },
    async collapseNotificationGroup() {
      const activeKey = this.notificationExpandedGroupKey;
      if (!activeKey)
        return;
      const token = ++this.notificationGroupMotionToken;
      this.closeNotificationGroupMenu();
      const escapedKey = window.CSS?.escape ? CSS.escape(activeKey) : activeKey;
      const expandedEl = this.$refs.notificationCenterPanel?.querySelector(`[data-notification-group-key="${escapedKey}"]`);
      await this.notificationMotion?.collapseExpandedGroup(expandedEl);
      if (token !== this.notificationGroupMotionToken)
        return;
      this.notificationExpandedGroupKey = '';
      const nextLimits = { ...this.notificationGroupDisplayLimits };
      delete nextLimits[activeKey];
      this.notificationGroupDisplayLimits = nextLimits;
      await this.$nextTick();
      if (token !== this.notificationGroupMotionToken)
        return;
      const collapsedEl = this.$refs.notificationCenterPanel?.querySelector(`[data-notification-group-key="${escapedKey}"]`);
      await this.notificationMotion?.revealCollapsedGroup(collapsedEl);
    },
    toggleNotificationGroup(group) {
      if (this.isNotificationGroupExpanded(group)) {
        void this.collapseNotificationGroup();
        return;
      }
      void this.openNotificationGroup(group);
    },
    syncNotificationGroups() {
      this.notificationGroups = groupNotifications(this.notificationItems.filter((item) => !item.dismissed));
      if (!this.notificationExpandedGroupKey)
        return;
      const activeGroup = this.notificationGroups.find((group) => group.key === this.notificationExpandedGroupKey);
      if (!activeGroup || this.notificationGroupItems(activeGroup).length === 0) {
        this.notificationExpandedGroupKey = '';
        this.closeNotificationGroupMenu();
      }
    }
  };
}
