import { runGenieAnimation } from '../window.js';
import { cancelWindowMorph } from '../../../../../core/motion/continuity.ts';

export function createWindowManagerStore(Alpine, { wmLog }) {
  return {
    show: false,
    minimized: false,
    title: document.title,
    isAnimating: false,
    animationToken: 0,
    animationController: null,
    animationAction: '',
    animationStarted: false,
    desktopFocusResizeHandler: null,
    init() {
      try {
        const stored = localStorage.getItem('theme-macOS-window-state');
        if (stored) {
          const state = JSON.parse(stored);
          this.show = state.show;
          this.minimized = state.minimized;
        }
      }
      catch (e) { }
      if (window.location.pathname === '/') {
        this.showDesktop();
      }
      else if (document.querySelector('.window-layer[data-reading-entry]')) {
        this.show = true;
        this.minimized = false;
      }
      else if (document.body?.dataset.errorPage !== 'true' && !this.minimized) {
        this.show = true;
      }
      if (this.desktopFocusResizeHandler)
        window.removeEventListener('resize', this.desktopFocusResizeHandler);
      this.desktopFocusResizeHandler = () => this.syncDesktopFocus();
      window.addEventListener('resize', this.desktopFocusResizeHandler);
      this.syncDesktopFocus();
      wmLog('init', { show: this.show, minimized: this.minimized, path: window.location.pathname });
    },
    destroy() {
      this.invalidateAnimation();
      if (this.desktopFocusResizeHandler)
        window.removeEventListener('resize', this.desktopFocusResizeHandler);
      this.desktopFocusResizeHandler = null;
      const surface = document.querySelector('.desktop-surface');
      if (surface)
        surface.inert = false;
    },
    syncDesktopFocus() {
      const surface = document.querySelector('.desktop-surface');
      if (!surface)
        return;
      const covered = window.innerWidth < 768 && this.show && !this.minimized;
      const hadDesktopFocus = surface.contains(document.activeElement);
      surface.inert = Boolean(covered);
      if (covered && hadDesktopFocus) {
        Alpine.nextTick(() => {
          if (!surface.inert || window.innerWidth >= 768 || !this.show || this.minimized)
            return;
          if (document.activeElement !== document.body && !surface.contains(document.activeElement))
            return;
          const content = document.querySelector('[data-window-content-root]');
          if (!content)
            return;
          if (!content.hasAttribute('tabindex'))
            content.setAttribute('tabindex', '-1');
          content.focus({ preventScroll: true });
        });
      }
    },
    sync() {
      this.syncDesktopFocus();
      localStorage.setItem('theme-macOS-window-state', JSON.stringify({ show: this.show, minimized: this.minimized }));
    },
    restoreWindowSurface() {
      const winEl = document.querySelector('[data-window-surface]');
      if (!winEl)
        return null;
      winEl.style.visibility = 'visible';
      winEl.style.opacity = '1';
      winEl.style.pointerEvents = 'auto';
      if (window.innerWidth >= 768) {
        winEl.style.transform = 'none';
      }
      else {
        winEl.style.transform = '';
        winEl.style.left = '';
        winEl.style.top = '';
      }
      const titlebar = winEl.querySelector('[data-window-titlebar]');
      if (titlebar) {
        titlebar.style.opacity = '';
        titlebar.style.backdropFilter = '';
        titlebar.style.webkitBackdropFilter = '';
      }
      return winEl;
    },
    prepareWindowSurfaceForRestore(winEl = document.querySelector('[data-window-surface]')) {
      if (!winEl)
        return null;
      const titlebar = winEl.querySelector('[data-window-titlebar]');
      if (titlebar) {
        titlebar.style.opacity = '';
        titlebar.style.backdropFilter = '';
        titlebar.style.webkitBackdropFilter = '';
      }
      return winEl;
    },
    invalidateAnimation() {
      cancelWindowMorph(document.querySelector('[data-window-surface]'));
      this.animationToken += 1;
      this.animationController?.abort();
      this.animationController = null;
      this.isAnimating = false;
      this.animationAction = '';
      this.animationStarted = false;
      const dockIcon = document.querySelector('#minimized-dock-icon');
      if (dockIcon)
        dockIcon.style.opacity = '';
    },
    revealAfterNavigation(title) {
      if (title)
        this.title = title;
      this.invalidateAnimation();
      this.show = true;
      this.minimized = false;
      this.restoreWindowSurface();
      this.sync();
    },
    showDesktop() {
      wmLog('showDesktop');
      this.show = false;
      this.minimized = false;
      this.invalidateAnimation();
      this.sync();
    },
    open(title) {
      wmLog('open', { title, show: this.show, minimized: this.minimized, isAnimating: this.isAnimating });
      if (title)
        this.title = title;
      if (this.minimized) {
        this.show = true;
        void this.restore(title);
        return;
      }
      this.show = true;
      this.minimized = false;
      this.sync();
      const animationToken = this.animationToken;
      setTimeout(() => {
        if (animationToken !== this.animationToken || !this.show || this.minimized)
          return;
        const winEl = this.restoreWindowSurface();
        if (winEl) {
          winEl.style.transition = 'none';
        }
      }, 0);
    },
    hide() {
      wmLog('hide');
      this.show = false;
      this.minimized = false;
      this.invalidateAnimation();
      this.sync();
    },
    async minimize() {
      wmLog('minimize');
      if (this.minimized && this.animationAction !== 'restore')
        return;
      const winEl = document.querySelector('[data-window-surface]');
      if (!winEl || !this.show)
        return;
      const reversingRestore = this.animationAction === 'restore';
      const previousController = this.animationController;
      const animationToken = ++this.animationToken;
      const controller = new AbortController();
      this.animationController = controller;
      this.animationAction = 'minimize';
      this.animationStarted = false;
      this.minimized = true;
      this.sync();
      this.isAnimating = true;
      if (!reversingRestore) {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }
      if (animationToken !== this.animationToken || !this.minimized || !this.show || winEl.isConnected === false)
        return;
      const dockIcon = document.getElementById('minimized-dock-icon');
      if (!dockIcon) {
        cancelWindowMorph(winEl);
        winEl.style.visibility = 'hidden';
        winEl.style.opacity = '1';
        winEl.style.transform = 'none';
        winEl.style.pointerEvents = 'none';
        this.animationController = null;
        this.isAnimating = false;
        this.animationAction = '';
        previousController?.abort();
        return;
      }
      dockIcon.style.opacity = '';
      this.animationStarted = true;
      const animPromise = runGenieAnimation({ windowEl: winEl, dockEl: dockIcon, action: 'minimize', signal: controller.signal });
      cancelWindowMorph(winEl);
      previousController?.abort();
      winEl.style.visibility = 'hidden';
      const titlebar = winEl.querySelector('[data-window-titlebar]');
      if (titlebar) {
        titlebar.style.opacity = '0';
        titlebar.style.backdropFilter = 'none';
        titlebar.style.webkitBackdropFilter = 'none';
      }
      await animPromise;
      if (animationToken !== this.animationToken) {
        return;
      }
      winEl.style.visibility = 'hidden';
      winEl.style.opacity = '1';
      winEl.style.transform = 'none';
      winEl.style.pointerEvents = 'none';
      this.isAnimating = false;
      this.animationController = null;
      this.animationAction = '';
      this.animationStarted = false;
    },
    async restore(nextTitle) {
      wmLog('restore', { nextTitle });
      if (nextTitle)
        this.title = nextTitle;
      if (this.animationAction === 'restore')
        return;
      if (!this.minimized)
        return;
      if (this.animationAction === 'minimize' && !this.animationStarted) {
        this.revealAfterNavigation(nextTitle);
        return;
      }
      const previousController = this.animationController;
      const animationToken = ++this.animationToken;
      const controller = new AbortController();
      this.animationController = controller;
      this.animationAction = 'restore';
      this.animationStarted = true;
      this.isAnimating = true;
      this.show = true;
      const winEl = document.querySelector('[data-window-surface]');
      const dockIcon = document.getElementById('minimized-dock-icon');
      if (winEl && dockIcon) {
        dockIcon.style.opacity = '0';
        this.prepareWindowSurfaceForRestore(winEl);
        winEl.style.visibility = 'hidden';
        winEl.style.opacity = '1';
        winEl.style.transform = 'none';
        const animPromise = runGenieAnimation({
          windowEl: winEl,
          dockEl: dockIcon,
          action: 'restore',
          signal: controller.signal,
          onBeforeFinish: () => {
            if (animationToken === this.animationToken) {
              this.restoreWindowSurface();
            }
          }
        });
        previousController?.abort();
        await animPromise;
        if (animationToken !== this.animationToken) {
          return;
        }
        this.minimized = false;
        this.isAnimating = false;
        this.animationController = null;
        this.animationAction = '';
        this.animationStarted = false;
        dockIcon.style.opacity = '';
        this.restoreWindowSurface();
        this.sync();
      }
      else {
        if (animationToken !== this.animationToken) {
          return;
        }
        this.restoreWindowSurface();
        previousController?.abort();
        this.minimized = false;
        this.isAnimating = false;
        this.animationController = null;
        this.animationAction = '';
        this.animationStarted = false;
        this.sync();
      }
    }
  };
}
