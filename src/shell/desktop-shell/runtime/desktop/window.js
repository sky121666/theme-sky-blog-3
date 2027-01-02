import { constrainDesktopRect, desktopBounds, initialDesktopRect } from './window-placement.js';
import { cancelWindowMorph, playWindowMotion } from '../../../../core/motion/continuity.ts';
import { isNavigationReady, navigate, SKY_VISIT_ABORT_EVENT, SKY_VISIT_READY_EVENT, SKY_VISIT_START_EVENT } from '../../../../core/navigation/client.js';
import { copyText } from '../../../../shared/utils.js';
function hasPointerPosition(event) {
  return Number.isFinite(event?.clientX) && Number.isFinite(event?.clientY);
}
function readHeadAttribute(selectors, attribute = 'content') {
  for (const selector of selectors) {
    const node = document.head.querySelector(selector);
    const value = node?.getAttribute(attribute)?.trim();
    if (value) {
      return value;
    }
  }
  return '';
}
function getSharePayload() { const url = readHeadAttribute(["link[rel='canonical']"], 'href') || window.location.href; return { url }; }
function getShareMetadata() {
  const url = getSharePayload().url;
  const title = readHeadAttribute(["meta[property='og:title']", "meta[name='twitter:title']"]) || document.title;
  const description = readHeadAttribute([
    "meta[property='og:description']", "meta[name='twitter:description']", "meta[name='description']"
  ]) || '';
  const image = readHeadAttribute(["meta[property='og:image']", "meta[name='twitter:image']"]) || '';
  let host = '';
  try {
    host = new URL(url, window.location.origin).host;
  }
  catch (_error) {
    host = window.location.host;
  }
  return { url, title, description, image, host };
}
function createGenieGhost(sourceWindowEl) {
  const ghostWrapper = document.createElement('div');
  const ghostInner = document.createElement('div');
  const sourceStyle = window.getComputedStyle(sourceWindowEl);
  ghostWrapper.className = 'genie-ghost-wrapper';
  ghostInner.className = 'genie-ghost-window';
  Object.assign(ghostWrapper.style, {
    position: 'fixed', left: '0px', top: '0px', width: '0px', height: '0px', zIndex: '10001',
    pointerEvents: 'none', overflow: 'visible'
  });
  Object.assign(ghostInner.style, {
    position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', margin: '0', resize: 'none', pointerEvents: 'none', visibility: 'visible',
    overflow: 'hidden', backgroundColor: sourceStyle.backgroundColor, backgroundImage: sourceStyle.backgroundImage, border: sourceStyle.border, borderRadius: sourceStyle.borderRadius, boxShadow: sourceStyle.boxShadow
  });
  ghostWrapper.appendChild(ghostInner);
  document.body.appendChild(ghostWrapper);
  return { ghostWrapper, ghostInner };
}
const activeGenieMotions = new WeakMap();
export function runGenieAnimation({ windowEl, dockEl, action, duration = 480, onBeforeFinish, signal }) {
  if (!windowEl || !dockEl || signal?.aborted)
    return Promise.resolve(false);
  const interrupted = activeGenieMotions.get(windowEl)?.interrupt();
  const startPosition = interrupted?.position ?? (action === 'minimize' ? 0 : 1);
  const endPosition = action === 'minimize' ? 1 : 0;
  const motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const finishNow = () => {
    if (typeof onBeforeFinish === 'function')
      onBeforeFinish();
    return Promise.resolve(true);
  };
  if (motionPreference?.matches)
    return finishNow();
  const windowRect = windowEl.getBoundingClientRect();
  const targetGraphic = dockEl.querySelector('svg') || dockEl;
  const dockRect = targetGraphic.getBoundingClientRect();
  const sourceWidth = windowRect.width;
  const sourceHeight = windowRect.height;
  const targetWidth = dockRect.width;
  const targetHeight = dockRect.height;
  // Zero or missing geometry has nowhere to morph to: settle right away instead of
  // leaving a 1px ghost on screen and a window stuck in its busy state.
  if (!(sourceWidth > 0 && sourceHeight > 0 && targetWidth > 0 && targetHeight > 0))
    return finishNow();
  const { ghostWrapper, ghostInner } = createGenieGhost(windowEl);
  ghostWrapper.style.left = `${windowRect.left}px`;
  ghostWrapper.style.top = `${windowRect.top}px`;
  ghostWrapper.style.width = `${sourceWidth}px`;
  ghostWrapper.style.height = `${sourceHeight}px`;
  const windowCenterX = windowRect.left + sourceWidth / 2;
  const windowCenterY = windowRect.top + sourceHeight / 2;
  const dockCenterX = dockRect.left + targetWidth / 2;
  const dockCenterY = dockRect.top + targetHeight / 2;
  const destX = dockCenterX - windowCenterX;
  const destY = dockCenterY - windowCenterY;
  const scaleX = targetWidth / sourceWidth;
  const scaleY = targetHeight / sourceHeight;
  const easeIn = 'cubic-bezier(0.62, 0, 1, 1)';
  const easeOut = 'cubic-bezier(0, 0, 0.22, 1)';
  const yFrames = action === 'minimize'
    ? [{ transform: 'translateY(0px)' }, { transform: `translateY(${destY}px)` }]
    : [{ transform: `translateY(${destY}px)` }, { transform: 'translateY(0px)' }];
  const xFrames = action === 'minimize'
    ? [{ transform: 'translateX(0px) scale(1, 1)' },
    { transform: `translateX(${destX}px) scale(${scaleX}, ${scaleY})` }
    ]
    : [
      { transform: `translateX(${destX}px) scale(${scaleX}, ${scaleY})` },
      { transform: 'translateX(0px) scale(1, 1)' }
    ];
  if (interrupted) {
    const { base, visible: seen } = interrupted;
    const drifted = base && ['left', 'top', 'width', 'height'].some((key) => Math.abs(base[key] - windowRect[key]) > 0.5);
    if (drifted && seen) {
      // The old ghost sat on a mid-morph frame: start the new ghost on that visible frame.
      yFrames[0].transform = 'translateY(0px)';
      xFrames[0].transform = `translate(${seen.left + seen.width / 2 - windowCenterX}px, ${seen.top + seen.height / 2 - windowCenterY}px) scale(${Number((seen.width / sourceWidth).toFixed(4))}, ${Number((seen.height / sourceHeight).toFixed(4))})`;
    }
    else {
      yFrames[0].transform = interrupted.wrapperTransform;
      xFrames[0].transform = interrupted.innerTransform;
    }
    const distance = Math.abs(endPosition - startPosition);
    duration = Math.min(duration, Math.max(120, duration * distance));
  }
  let wrapperAnimation;
  let innerAnimation;
  try {
    wrapperAnimation = ghostWrapper.animate(yFrames, { duration, easing: action === 'minimize' ? easeIn : easeOut, fill: 'forwards' });
    innerAnimation = ghostInner.animate(xFrames, {
      duration,
      easing: action === 'minimize' ? easeOut : easeIn, fill: 'forwards'
    });
  }
  catch (_error) {
    wrapperAnimation?.cancel();
    ghostWrapper.remove();
    return finishNow();
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (completed) => {
      if (settled)
        return;
      settled = true;
      if (activeGenieMotions.get(windowEl) === motion)
        activeGenieMotions.delete(windowEl);
      motionPreference?.removeEventListener?.('change', finishIfReduced);
      signal?.removeEventListener('abort', abort);
      wrapperAnimation.cancel();
      innerAnimation.cancel();
      ghostWrapper.remove();
      if (!completed) {
        resolve(false);
        return;
      }
      try {
        if (typeof onBeforeFinish === 'function')
          onBeforeFinish();
        resolve(true);
      }
      catch (error) {
        reject(error);
      }
    };
    const abort = () => finish(false);
    const finishIfReduced = () => {
      if (motionPreference.matches) finish(true);
    };
    const motion = {
      interrupt() {
        const progress = innerAnimation.effect?.getComputedTiming()?.progress
          ?? Math.min(1, Math.max(0, Number(innerAnimation.currentTime || 0) / duration));
        const snapshot = {
          wrapperTransform: window.getComputedStyle(ghostWrapper).transform, innerTransform: window.getComputedStyle(ghostInner).transform,
          position: startPosition + (endPosition - startPosition) * progress,
          base: windowRect, visible: ghostInner.getBoundingClientRect?.()
        };
        finish(false);
        return snapshot;
      }
    };
    activeGenieMotions.set(windowEl, motion);
    innerAnimation.onfinish = () => finish(true);
    wrapperAnimation.oncancel = abort;
    innerAnimation.oncancel = abort;
    motionPreference?.addEventListener?.('change', finishIfReduced);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted)
      abort();
  });
}
export function registerWindowComponents(Alpine) {
  Alpine.data('windowTitlebar', () => ({
    title: document.title, shareOpen: false, shareGeneration: 0, shareFocusGeneration: 0, shareView: 'actions', shareFeedback: '', shareFeedbackTimer: null,
    wechatQrDataUrl: '', wechatQrPending: null, wechatQrError: '',
    get wechatQrLoading() { return !!this.wechatQrPending; },
    shareMeta: { url: '', title: '', description: '', image: '', host: '' }, init() { this.sync(); }, sync() {
      this.title = document.title;
      const previousUrl = this.shareMeta.url;
      this.shareMeta = getShareMetadata();
      if (previousUrl && previousUrl !== this.shareMeta.url) {
        this.resetShareAction();
        this.wechatQrDataUrl = '';
        this.wechatQrError = '';
      }
    }, resetShareAction() {
      this.wechatQrPending = null;
      this.setShareFeedback('');
      return ++this.shareGeneration;
    }, setShareFeedback(message) {
      this.shareFeedback = message || '';
      if (this.shareFeedbackTimer) {
        window.clearTimeout(this.shareFeedbackTimer);
        this.shareFeedbackTimer = null;
      }
      if (!this.shareFeedback)
        return;
      this.shareFeedbackTimer = window.setTimeout(() => { this.shareFeedback = ''; this.shareFeedbackTimer = null; }, 1800);
    }, openSharePanel() {
      this.resetShareAction();
      this.sync();
      this.shareView = 'actions';
      this.shareOpen = true;
      this.focusShareAction();
    }, focusShareAction(selector = '.share-panel-actions button') {
      if (!this.shareOpen)
        return;
      const generation = ++this.shareFocusGeneration;
      this.$nextTick(() => {
        if (!this.shareOpen || generation !== this.shareFocusGeneration)
          return;
        const target = Array.from(this.$refs.sharePanel?.querySelectorAll(selector) || [])
          .find((element) => !element.disabled && element.getClientRects().length > 0);
        target?.focus({ preventScroll: true });
      });
    }, closeSharePanel({ restoreFocus = true } = {}) {
      const ownsFocus = this.$refs.sharePanel?.contains(document.activeElement);
      this.shareFocusGeneration += 1;
      this.resetShareAction();
      this.shareOpen = false;
      this.shareView = 'actions';
      if (restoreFocus && ownsFocus)
        this.$refs.shareTrigger?.focus({ preventScroll: true });
    }, handleShareEscape(event) {
      if (!this.shareOpen)
        return; event.preventDefault(); event.stopPropagation(); this.closeSharePanel();
    },
    toggleSharePanel() {
      if (this.shareOpen) {
        this.closeSharePanel();
        return;
      }
      this.openSharePanel();
    }, async copyLink(feedback = '链接已复制') {
      const generation = this.resetShareAction();
      let copied = false;
      try {
        copied = await copyText(this.shareMeta.url);
      }
      catch (_error) { }
      if (generation !== this.shareGeneration)
        return false;
      if (copied)
        this.closeSharePanel();
      this.setShareFeedback(copied ? feedback : '复制失败');
      return copied;
    }, backToShareActions() {
      this.resetShareAction();
      this.shareView = 'actions';
      this.focusShareAction();
    }, openWeChatShare() {
      this.sync();
      this.shareView = 'wechat';
      this.focusShareAction('.share-panel-back');
      return this.prepareWeChatQr();
    }, async prepareWeChatQr() {
      const pending = this.wechatQrPending;
      const generation = this.resetShareAction();
      this.wechatQrError = '';
      if (this.wechatQrDataUrl)
        return generation;
      const url = this.shareMeta.url;
      this.wechatQrPending = pending || import('qrcode').then(({ default: QRCode }) =>
        QRCode.toDataURL(url, {
          errorCorrectionLevel: 'M', margin: 1, width: 264, color: {
            dark: '#111827',
            light: '#0000'
          }
        }));
      let dataUrl = '';
      try {
        dataUrl = await this.wechatQrPending;
      }
      catch (_error) { }
      if (generation === this.shareGeneration) {
        this.wechatQrPending = null;
        this.wechatQrDataUrl = dataUrl;
        if (!dataUrl)
          this.wechatQrError = '二维码生成失败';
      }
      return generation;
    }, async saveWeChatQr() {
      this.sync();
      if (this.wechatQrDataUrl)
        this.resetShareAction();
      else {
        const generation = await this.prepareWeChatQr();
        if (generation !== this.shareGeneration)
          return;
        if (!this.wechatQrDataUrl) {
          this.setShareFeedback('暂无可保存二维码');
          return;
        }
      }
      const safeTitle = (this.shareMeta.title || 'share').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'share';
      const link = document.createElement('a');
      link.href = this.wechatQrDataUrl;
      link.download = `${safeTitle}-wechat-qrcode.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      this.setShareFeedback('二维码已保存');
    }, async shareToQQ() { await this.copyLink('已复制链接，请在 QQ 中粘贴发送'); }, openExternalShare(url) {
      if (!url)
        return;
      const width = 720;
      const height = 640;
      const left = Math.max(0, Math.round((window.innerWidth - width) / 2));
      const top = Math.max(0, Math.round((window.innerHeight - height) / 2));
      window.open(url, 'share-panel', `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,status=no,scrollbars=yes,resizable=yes,noopener,noreferrer`);
      this.closeSharePanel();
    }, shareToTelegram() {
      const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(this.shareMeta.url)}`;
      this.openExternalShare(shareUrl);
    }, shareToX() {
      const shareUrl = `https://twitter.com/intent/tweet?url=${encodeURIComponent(this.shareMeta.url)}` +
        `&text=${encodeURIComponent(this.shareMeta.title)}`;
      this.openExternalShare(shareUrl);
    }, shareToEmail() {
      const body = this.shareMeta.description
        ? `${this.shareMeta.title}\n\n${this.shareMeta.description}\n\n${this.shareMeta.url}`
        : `${this.shareMeta.title}\n\n${this.shareMeta.url}`;
      window.location.href =
        `mailto:?subject=${encodeURIComponent(this.shareMeta.title)}&body=${encodeURIComponent(body)}`;
      this.closeSharePanel();
    }, async shareCurrent() {
      this.sync();
      const generation = this.resetShareAction();
      if (navigator.share) {
        try {
          await navigator.share({ url: this.shareMeta.url });
        }
        catch (error) {
          if (generation === this.shareGeneration && error?.name !== 'AbortError')
            await this.copyLink();
          return;
        }
        if (generation === this.shareGeneration) {
          this.closeSharePanel();
          this.setShareFeedback('已调起分享');
        }
        return;
      }
      await this.copyLink();
    }, destroy() {
      this.shareFocusGeneration += 1;
      this.resetShareAction();
    }
  }));
  Alpine.data('draggableWindow', () => ({
    isDragging: false, isResizing: false, isMaximized: false, x: 0, y: 0, width: 0, height: 0, startX: 0, startY: 0, initialX: 0, initialY: 0, preMaxX: 0, preMaxY: 0, preMaxWidth: 0, preMaxHeight: 0,
    resizeDirection: '', resizeStartWidth: 0, resizeStartHeight: 0, resizeStartWindowX: 0, resizeStartWindowY: 0, isDesktop: window.innerWidth > 768, windowEl: null, metricsKey: 'none', _resizeObserver: null, _resizeReadFrame: 0,
    _resizeSyncTimer: 0, _viewportResizeTimer: 0, _viewportResizeHandler: null, _viewportModeQuery: null, _viewportModeHandler: null, _viewportResizing: false, _lifecycleInstalled: false, _closeHomeTimer: 0,
    _pendingRestore: null, _pointerId: null, _pointerStyles: null, _pointerMoves: null, _pointerBlurHandler: null,
    _closeHomeNavigationHandler: null, _closeHomeSettledHandler: null, _closeHomePending: false, _closeHomeGeneration: 0, naturalMinWidth: 0, naturalMinHeight: 0, applyResizeMode() {
      if (!this.windowEl)
        return;
      this.windowEl.style.resize = 'none';
      if (!this.isDesktop) {
        this.windowEl.style.borderRadius = '';
        return;
      }
      if (this.isMaximized) {
        this.windowEl.style.borderRadius = '0';
        return;
      }
      this.windowEl.style.borderRadius = '';
    }, getMinWidth(style = this.windowEl && window.getComputedStyle(this.windowEl)) {
      const computed = Number.parseFloat(style?.minWidth);
      return Number.isFinite(computed) && computed > 0 ? computed : 400;
    }, getMinHeight(style = this.windowEl && window.getComputedStyle(this.windowEl)) {
      const computed = Number.parseFloat(style?.minHeight);
      return Number.isFinite(computed) && computed > 0 ? computed : 400;
    }, desktopViewportBounds({ maximized = false } = {}) { return desktopBounds(window, document, maximized); },
    applyDesktopMinimumConstraints(bounds = this.desktopViewportBounds()) {
      if (!this.windowEl)
        return;
      const naturalMinWidth = this.naturalMinWidth || 400;
      const naturalMinHeight = this.naturalMinHeight || 400;
      this.windowEl.style.minWidth = `${Math.min(naturalMinWidth, bounds.width)}px`;
      this.windowEl.style.minHeight = `${Math.min(naturalMinHeight, bounds.height)}px`;
    }, constrainWindowRectToViewport() {
      if (!this.isDesktop || !this.windowEl || this.isMaximized)
        return;
      const bounds = this.desktopViewportBounds();
      this.applyDesktopMinimumConstraints(bounds);
      const style = window.getComputedStyle(this.windowEl);
      const minWidth = Math.min(this.getMinWidth(style), bounds.width);
      const minHeight = Math.min(this.getMinHeight(style), bounds.height);
      Object.assign(this, constrainDesktopRect(this, bounds, minWidth, minHeight));
    }, applyMaximizedRect() {
      if (!this.isDesktop || !this.windowEl)
        return;
      const bounds = this.desktopViewportBounds({ maximized: true });
      this.applyDesktopMinimumConstraints(bounds);
      this.setWindowRect({
        x: bounds.left, y: bounds.top, width: bounds.width,
        height: bounds.height
      });
    }, getResizeCursor(direction) {
      if (direction === 'n' || direction === 's')
        return 'ns-resize';
      if (direction === 'e' || direction === 'w')
        return 'ew-resize';
      if (direction === 'ne' || direction === 'sw')
        return 'nesw-resize';
      return 'nwse-resize';
    }, setWindowRect({ x = this.x, y = this.y, width = this.width, height = this.height } = {}) {
      this.x = x;
      this.y = y;
      this.width = width;
      this.height = height;
      if (!this.windowEl || !this.isDesktop)
        return;
      this.applyWindowPosition();
      this.windowEl.style.width = `${this.width}px`;
      this.windowEl.style.height = `${this.height}px`;
      this.windowEl.style.transform = 'none';
    }, applyWindowPosition() {
      this.windowEl.style.left = `${this.x}px`;
      this.windowEl.style.top = `${this.y}px`;
    }, syncState() {
      this.syncNarrowState();
      if (!this.isDesktop)
        return;
      if (this.metricsKey === 'none')
        return;
      localStorage.setItem(`theme-window-metrics-${this.metricsKey}`, JSON.stringify({
        minWidth: this.naturalMinWidth, minHeight: this.naturalMinHeight, viewportWidth: window.innerWidth, viewportHeight: window.innerHeight, x: this.x, y: this.y, width: this.width, height: this.height, isMaximized: this.isMaximized,
        preMaxX: this.preMaxX, preMaxY: this.preMaxY, preMaxWidth: this.preMaxWidth, preMaxHeight: this.preMaxHeight
      }));
    }, syncNarrowState() {
      const isNarrow = !this.isDesktop || (this.width > 0 && this.width < 768);
      if (isNarrow && this.windowEl.dataset.windowNarrow !== 'true') {
        this.windowEl.dataset.windowNarrow = 'true';
      }
      else if (!isNarrow && this.windowEl.dataset.windowNarrow === 'true') {
        delete this.windowEl.dataset.windowNarrow;
      }
    },
    init() {
      if (this._lifecycleInstalled) {
        this.destroy();
      }
      this.windowEl = this.$el;
      this.metricsKey = this.windowEl.dataset.windowMetricsKey || 'none';
      const initialStyle = window.getComputedStyle(this.windowEl);
      this.naturalMinWidth = Number.parseFloat(initialStyle.minWidth) || 400;
      this.naturalMinHeight = Number.parseFloat(initialStyle.minHeight) || 400;
      try {
        if (this.metricsKey !== 'none') {
          const storedStr = localStorage.getItem(`theme-window-metrics-${this.metricsKey}`);
          if (storedStr) {
            const stored = JSON.parse(storedStr);
            this.x = stored.x || 0;
            this.y = stored.y || 0;
            this.width = stored.width || 0;
            this.height = stored.height || 0;
            this.isMaximized = stored.isMaximized || false;
            this.preMaxX = stored.preMaxX || 0;
            this.preMaxY = stored.preMaxY || 0;
            this.preMaxWidth = stored.preMaxWidth || 0;
            this.preMaxHeight = stored.preMaxHeight || 0;
          }
        }
      }
      catch (e) { }
      if (this.windowEl.dataset.windowWidth) {
        const forcedWidth = parseInt(this.windowEl.dataset.windowWidth, 10);
        const resizableMode = this.windowEl.dataset.windowResizable || 'true';
        if (!isNaN(forcedWidth) && forcedWidth > 0 && (resizableMode === 'y' || resizableMode === 'false')) {
          const expectedWidth = Math.min(forcedWidth, window.innerWidth);
          if (this.width !== expectedWidth && this.width !== 0) {
            const centerDiff = (this.width - expectedWidth) / 2;
            this.width = expectedWidth;
            this.x += centerDiff;
          }
        }
      }
      if (this.width === 0)
        this.updateMeasurements();
      else if (this.isDesktop) {
        if (this.isMaximized) {
          this.applyMaximizedRect();
        }
        else {
          this.constrainWindowRectToViewport();
          this.setWindowRect();
        }
      }
      this.syncNarrowState();
      this.applyResizeMode();
      if (this.isDesktop && window.ResizeObserver) {
        this._resizeObserver = new window.ResizeObserver((entries) => {
          if (this._viewportResizing || !this.isDesktop || this.isMaximized || this.isResizing)
            return;
          const entry = entries?.[entries.length - 1];
          const box = entry?.borderBoxSize?.[0];
          const observedW = box ? Math.round(box.inlineSize) : 0;
          const observedH = box ? Math.round(box.blockSize) : 0;
          if (observedW > 0 && observedH > 0) {
            if (this.width === observedW && this.height === observedH) return;
            this.width = observedW;
            this.height = observedH;
            window.clearTimeout(this._resizeSyncTimer);
            this._resizeSyncTimer = window.setTimeout(() => {
              this._resizeSyncTimer = 0;
              this.syncState();
            }, 400);
            return;
          }
          if (this._resizeReadFrame) return;
          this._resizeReadFrame = window.requestAnimationFrame(() => {
            this._resizeReadFrame = 0;
            if (!this.windowEl?.isConnected || this._viewportResizing || !this.isDesktop || this.isMaximized || this.isResizing)
              return;
            const newW = this.windowEl.offsetWidth;
            const newH = this.windowEl.offsetHeight;
            if (!newW || !newH || (this.width === newW && this.height === newH))
              return;
            this.width = newW;
            this.height = newH;
            window.clearTimeout(this._resizeSyncTimer);
            this._resizeSyncTimer = window.setTimeout(() => {
              this._resizeSyncTimer = 0;
              this.syncState();
            }, 400);
          });
        });
        this._resizeObserver.observe(this.windowEl);
      }
      this._viewportResizing = false;
      this._pointerBlurHandler = () => this.onPointerEnd();
      window.addEventListener('blur', this._pointerBlurHandler);
      this._viewportResizeHandler = () => {
        cancelWindowMorph(this.windowEl);
        this.onPointerEnd();
        this._viewportResizing = true;
        window.clearTimeout(this._viewportResizeTimer);
        this._viewportResizeTimer = window.setTimeout(() => {
          this._viewportResizeTimer = 0;
          this._viewportResizing = false;
          if (this.isDesktop && this.isMaximized) {
            this.applyMaximizedRect();
            this.syncState();
          }
          if (this.isDesktop && !this.isMaximized) {
            this.constrainWindowRectToViewport();
            this.setWindowRect();
          }
          this.applyResizeMode();
        }, 150);
      };
      window.addEventListener('resize', this._viewportResizeHandler);
      this._viewportModeQuery = window.matchMedia('(min-width: 769px)');
      this._viewportModeHandler = (e) => {
        cancelWindowMorph(this.windowEl);
        this.onPointerEnd();
        this.isDesktop = e.matches;
        this.syncNarrowState();
        if (!this.isDesktop) {
          this.windowEl.style.transform = '';
          this.windowEl.style.left = '';
          this.windowEl.style.top = '';
          this.windowEl.style.width = '100%';
          this.windowEl.style.height = '100%';
          this.windowEl.style.minWidth = '0px';
          this.windowEl.style.minHeight = '0px';
        }
        else {
          if (this.width === 0) {
            this.updateMeasurements();
          }
          else {
            if (this.isMaximized) {
              this.applyMaximizedRect();
            }
            else {
              const bounds = this.desktopViewportBounds();
              const maxW = bounds.width;
              const forcedW = parseInt(this.windowEl.dataset.windowWidth, 10);
              if (forcedW > 0 && (this.windowEl.dataset.windowResizable === 'y' || this.windowEl.dataset.windowResizable === 'false')) {
                this.width = Math.min(forcedW, maxW);
              }
              this.constrainWindowRectToViewport();
            }
            this.setWindowRect();
            this.syncState();
          }
        }
        this.applyResizeMode();
      };
      this._viewportModeQuery.addEventListener('change', this._viewportModeHandler);
      this._lifecycleInstalled = true;
      const isHome = window.location.pathname === '/';
      if (!isHome) {
        this.$store.windowManager.minimized = false;
        this.$store.windowManager.open(document.title);
      }
      else {
        this.$store.windowManager.showDesktop();
        this.windowEl.style.transition = 'none';
        this.windowEl.style.opacity = '0';
        this.windowEl.style.visibility = 'hidden';
        this.windowEl.style.pointerEvents = 'none';
        this.windowEl.style.transform = 'none';
      }
    }, destroy() {
      cancelWindowMorph(this.windowEl);
      this.releasePointer();
      if (this._pointerBlurHandler)
        window.removeEventListener('blur', this._pointerBlurHandler);
      this._pointerBlurHandler = null;
      this.cancelCloseHomeNavigation();
      if (this._viewportResizeHandler) {
        window.removeEventListener('resize', this._viewportResizeHandler);
      }
      if (this._viewportModeQuery && this._viewportModeHandler) {
        this._viewportModeQuery.removeEventListener('change', this._viewportModeHandler);
      }
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
      }
      if (this._resizeReadFrame)
        window.cancelAnimationFrame(this._resizeReadFrame);
      this._resizeReadFrame = 0;
      window.clearTimeout(this._resizeSyncTimer);
      window.clearTimeout(this._viewportResizeTimer);
      this._resizeObserver = null;
      this._resizeSyncTimer = 0;
      this._viewportResizeTimer = 0;
      this._viewportResizeHandler = null;
      this._viewportModeQuery = null;
      this._viewportModeHandler = null;
      this._viewportResizing = false;
      this._lifecycleInstalled = false;
    }, updateMeasurements() {
      if (this.isDesktop) {
        const bounds = this.desktopViewportBounds();
        this.applyDesktopMinimumConstraints(bounds);
        this.setWindowRect(initialDesktopRect(window, bounds, this.windowEl.dataset.windowWidth, this.windowEl.dataset.windowHeight));
        this.applyResizeMode();
        this.syncState();
      }
    }, clampPositions({ innerWidth, innerHeight } = window) {
      if (!this.isDesktop || this.isMaximized)
        return;
      const maxX = innerWidth - 80;
      const maxY = innerHeight - 40;
      const minX = -this.width + 80;
      const minY = 25;
      if (this.x > maxX)
        this.x = maxX;
      if (this.x < minX)
        this.x = minX;
      if (this.y > maxY)
        this.y = maxY;
      if (this.y < minY)
        this.y = minY;
    },
    animateWindowRect(first) {
      const winEl = this.windowEl;
      const last = winEl.getBoundingClientRect();
      if (!first.width || !first.height || !last.width || !last.height)
        return;
      // The window surface scales around its center. Keep the layout at its final size.
      const dx = first.left - last.left + (first.width - last.width) / 2;
      const dy = first.top - last.top + (first.height - last.height) / 2;
      const sx = first.width / last.width;
      const sy = first.height / last.height;
      if (!dx && !dy && sx === 1 && sy === 1)
        return;
      playWindowMotion(winEl, [
        { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})` },
        { transform: 'translate3d(0, 0, 0) scale(1, 1)' }
      ], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none' });
    }, restoreWindowRect() {
      this.isMaximized = false;
      this.width = this.preMaxWidth;
      this.height = this.preMaxHeight;
      this.x = this.preMaxX;
      this.y = this.preMaxY;
      this.constrainWindowRectToViewport();
    }, toggleMaximize() {
      if (!this.isDesktop || !this.windowEl)
        return;
      if (this.windowEl.dataset.windowMaximizable === 'false')
        return;
      const winEl = this.windowEl;
      this.onPointerEnd();
      // Sample the visible frame before cancelling either animation on reversal.
      const first = typeof winEl.animate === 'function' && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
        ? winEl.getBoundingClientRect() : null;
      cancelWindowMorph(this.windowEl);
      if (this.isMaximized) {
        this.restoreWindowRect();
        this.setWindowRect();
      }
      else {
        this.preMaxWidth = winEl.offsetWidth;
        this.preMaxHeight = winEl.offsetHeight;
        this.preMaxX = this.x;
        this.preMaxY = this.y;
        this.isMaximized = true;
        this.applyMaximizedRect();
      }
      this.applyResizeMode();
      this.syncState();
      if (first)
        this.animateWindowRect(first);
    }, beginPointer(e, limits) {
      cancelWindowMorph(this.windowEl);
      this._pointerId = e.pointerId;
      this.startX = e.clientX;
      this.startY = e.clientY;
      const { userSelect, cursor } = document.body.style;
      this._pointerStyles = { userSelect, cursor, transition: this.windowEl.style.transition };
      // Keep high-frequency samples outside Alpine. A late callback owns only this gesture.
      let pending, frame;
      let lastX = e.clientX;
      let lastY = e.clientY;
      const paint = () => {
        const sample = pending;
        pending = null;
        if (!sample || (lastX === sample.clientX && lastY === sample.clientY)) return;
        lastX = sample.clientX;
        lastY = sample.clientY;
        this.applyPointerMove(sample, limits);
      };
      this._pointerMoves = {
        queue(event) {
          const queued = pending;
          pending = event;
          if (queued) return;
          if (typeof window.requestAnimationFrame === 'function') frame = window.requestAnimationFrame(paint);
          else paint();
        },
        finish(commit, event) {
          if (pending) window.cancelAnimationFrame?.(frame);
          if (!commit) pending = null;
          else if (hasPointerPosition(event)) pending = event;
          if (pending) paint();
        }
      };
      document.body.style.userSelect = 'none';
      this.windowEl.style.transition = 'none';
    }, beginDrag(e) {
      const viewport = { innerWidth: window.innerWidth, innerHeight: window.innerHeight };
      this.beginPointer(e, viewport);
      if (this._pendingRestore) {
        const { ratio, offsetY } = this._pendingRestore;
        this._pendingRestore = null;
        this.restoreWindowRect();
        this.x = e.clientX - this.width * ratio;
        this.y = e.clientY - offsetY;
        this.clampPositions(viewport);
        this.setWindowRect();
        this.applyResizeMode();
        this.syncNarrowState();
      }
      this.isDragging = true;
      this.initialX = this.x;
      this.initialY = this.y;
    }, onDragStart(e) {
      if (!this.isDesktop || !this.windowEl || this.isDragging || this.isResizing || this._pendingRestore || e.button !== 0 || e.isPrimary === false)
        return;
      if (e.target.closest('button, a, input, select, textarea, label, [role="button"], .traffic-lights, svg, .desktop-icon, .window-resize-handle'))
        return;
      if (this.isMaximized) {
        if (e.pointerType === 'touch' || this.windowEl.dataset.windowMaximizable === 'false' || !e.target.closest('[data-window-titlebar]'))
          return;
        const rect = this.windowEl.getBoundingClientRect();
        if (!rect.width || !rect.height)
          return;
        this._pointerId = e.pointerId;
        this._pendingRestore = {
          x: e.clientX, y: e.clientY,
          ratio: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
          offsetY: (e.clientY - rect.top) * this.windowEl.offsetHeight / rect.height
        };
        return;
      }
      this.beginDrag(e);
    }, startResize(direction, e) {
      if (!this.isDesktop || this.isMaximized || !this.windowEl || this.isDragging || this.isResizing || e.button !== 0 || e.isPrimary === false)
        return;
      const resizableMode = this.windowEl.dataset.windowResizable;
      if (resizableMode === 'false')
        return;
      const style = window.getComputedStyle(this.windowEl);
      this.resizeStartWidth = this.windowEl.offsetWidth;
      this.resizeStartHeight = this.windowEl.offsetHeight;
      this.beginPointer(e, {
        minWidth: this.getMinWidth(style), minHeight: this.getMinHeight(style),
        bounds: this.desktopViewportBounds(), resizableMode
      });
      this.isResizing = true;
      this.resizeDirection = direction;
      this.resizeStartWindowX = this.x;
      this.resizeStartWindowY = this.y;
      document.body.style.cursor = this.getResizeCursor(direction);
    }, onPointerMove(e) {
      if (this._pointerId !== e.pointerId)
        return;
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        this.onPointerEnd();
        return;
      }
      if (!hasPointerPosition(e)) return;
      if (this._pendingRestore) {
        const { x, y } = this._pendingRestore;
        if (Math.hypot(e.clientX - x, e.clientY - y) >= 6)
          this.beginDrag(e);
        return;
      }
      this._pointerMoves?.queue(e);
    }, applyPointerMove(e, limits) {
      const dx = e.clientX - this.startX;
      const dy = e.clientY - this.startY;
      if (this.isResizing) {
        const direction = this.resizeDirection;
        const { minWidth, minHeight, bounds, resizableMode } = limits;
        let nextX = this.resizeStartWindowX;
        let nextY = this.resizeStartWindowY;
        let nextWidth = this.resizeStartWidth;
        let nextHeight = this.resizeStartHeight;
        if (resizableMode !== 'y') {
          if (direction.includes('e'))
            nextWidth = this.resizeStartWidth + dx;
          if (direction.includes('w')) {
            nextWidth = this.resizeStartWidth - dx;
            nextX = this.resizeStartWindowX + dx;
          }
        }
        if (resizableMode !== 'x') {
          if (direction.includes('s'))
            nextHeight = this.resizeStartHeight + dy;
          if (direction.includes('n')) {
            nextHeight = this.resizeStartHeight - dy;
            nextY = this.resizeStartWindowY + dy;
          }
        }
        if (nextWidth < minWidth) {
          if (direction.includes('w'))
            nextX += nextWidth - minWidth;
          nextWidth = minWidth;
        }
        if (nextHeight < minHeight) {
          if (direction.includes('n'))
            nextY += nextHeight - minHeight;
          nextHeight = minHeight;
        }
        const maxWidth = bounds.width;
        const maxHeight = bounds.height;
        if (nextWidth > maxWidth) {
          if (direction.includes('w'))
            nextX += nextWidth - maxWidth;
          nextWidth = maxWidth;
        }
        if (nextHeight > maxHeight) {
          if (direction.includes('n'))
            nextY += nextHeight - maxHeight;
          nextHeight = maxHeight;
        }
        if (direction.includes('w') && nextX < bounds.left) {
          nextWidth += nextX - bounds.left;
          nextX = bounds.left;
        }
        if (direction.includes('e') && nextX + nextWidth > bounds.left + bounds.width) {
          nextWidth = bounds.left + bounds.width - nextX;
        }
        if (direction.includes('s') && nextY + nextHeight > bounds.top + bounds.height) {
          nextHeight = bounds.top + bounds.height - nextY;
        }
        if (direction.includes('n') && nextY < bounds.top) {
          nextHeight += nextY - bounds.top;
          nextY = bounds.top;
          if (nextHeight < minHeight)
            nextHeight = minHeight;
        }
        if (nextX === this.x && nextY === this.y && nextWidth === this.width && nextHeight === this.height)
          return;
        this.setWindowRect({ x: nextX, y: nextY, width: nextWidth, height: nextHeight });
        return;
      }
      if (!this.isDragging)
        return;
      const prevX = this.x;
      const prevY = this.y;
      this.x = this.initialX + dx;
      this.y = this.initialY + dy;
      this.clampPositions(limits);
      if (this.x === prevX && this.y === prevY)
        return;
      // Compositor-only transform during drag: zero Layout per frame; committed to left/top on release.
      this._dragTransformActive = true;
      this.windowEl.style.transform = `translate3d(${this.x - this.initialX}px, ${this.y - this.initialY}px, 0)`;
    }, releasePointer(commit = false, event = null) {
      this._pointerMoves?.finish(commit, event);
      this._pointerMoves = null;
      this._pendingRestore = null;
      this._pointerId = null;
      this.isDragging = false;
      this.isResizing = false;
      this.resizeDirection = '';
      if (this._dragTransformActive && this.windowEl && this.isDesktop) {
        this._dragTransformActive = false;
        this.applyWindowPosition();
        this.windowEl.style.transform = 'none';
      } else {
        this._dragTransformActive = false;
      }
      if (this._pointerStyles) {
        const { userSelect, cursor, transition } = this._pointerStyles;
        if (document.body) {
          document.body.style.userSelect = userSelect;
          document.body.style.cursor = cursor;
        }
        this.windowEl.style.transition = transition;
        this._pointerStyles = null;
      }
    }, onPointerEnd(e) {
      if (e && e.pointerId !== this._pointerId)
        return;
      const changed = this.isDragging || this.isResizing;
      this.releasePointer(e && e.type !== 'pointercancel', e);
      if (!changed)
        return;
      this.width = this.windowEl.offsetWidth;
      this.height = this.windowEl.offsetHeight;
      this.syncState();
    }, cancelCloseHomeNavigation({ keepPreventAutoOpen = false } = {}) {
      this._closeHomeGeneration += 1;
      window.clearTimeout(this._closeHomeTimer);
      if (this._closeHomeNavigationHandler) {
        document.removeEventListener(SKY_VISIT_START_EVENT, this._closeHomeNavigationHandler);
      }
      if (this._closeHomeSettledHandler) {
        document.removeEventListener(SKY_VISIT_READY_EVENT, this._closeHomeSettledHandler);
        document.removeEventListener(SKY_VISIT_ABORT_EVENT, this._closeHomeSettledHandler);
      }
      if ((this._closeHomePending || this._closeHomeSettledHandler) && !keepPreventAutoOpen) {
        window.preventAutoOpen = false;
      }
      this._closeHomeTimer = 0;
      this._closeHomeNavigationHandler = null;
      this._closeHomeSettledHandler = null;
      this._closeHomePending = false;
    }, closeWindow() {
      this.cancelCloseHomeNavigation();
      const shouldReturnHome = window.location.pathname !== '/';
      const manager = this.$store.windowManager;
      const restoreFocus = this.windowEl?.contains?.(document.activeElement) ? document.activeElement : null;
      manager.hide();
      if (shouldReturnHome && isNavigationReady()) {
        const closedPath = window.location.pathname;
        window.preventAutoOpen = true;
        this._closeHomePending = true;
        const closeGeneration = this._closeHomeGeneration;
        this._closeHomeNavigationHandler = (event) => {
          let isHomeNavigation = false;
          try {
            const target = new URL(event?.detail?.toUrl, window.location.origin);
            isHomeNavigation = target.origin === window.location.origin && target.pathname === '/';
          }
          catch (_error) { }
          this.cancelCloseHomeNavigation({ keepPreventAutoOpen: isHomeNavigation });
          if (!isHomeNavigation)
            return;
          this._closeHomeSettledHandler = (settledEvent) => {
            const completed = settledEvent?.type === SKY_VISIT_READY_EVENT || settledEvent?.detail?.abortedToNative === true;
            this.cancelCloseHomeNavigation({ keepPreventAutoOpen: completed });
          };
          document.addEventListener(SKY_VISIT_READY_EVENT, this._closeHomeSettledHandler);
          document.addEventListener(SKY_VISIT_ABORT_EVENT, this._closeHomeSettledHandler);
        };
        document.addEventListener(SKY_VISIT_START_EVENT, this._closeHomeNavigationHandler);
        this._closeHomeTimer = window.setTimeout(() => {
          if (!this._closeHomePending || this._closeHomeGeneration !== closeGeneration)
            return;
          if (window.location.pathname !== closedPath || manager.show || !isNavigationReady()) {
            this.cancelCloseHomeNavigation();
            return;
          }
          this._closeHomeTimer = 0;
          const restoreIfVetoed = () => {
            if (!this._closeHomePending || this._closeHomeGeneration !== closeGeneration) return;
            this.cancelCloseHomeNavigation();
            if (manager.show || !this.windowEl?.isConnected || window.location.pathname !== closedPath) return;
            manager.revealAfterNavigation(document.title);
            queueMicrotask(() => window.requestAnimationFrame(() => {
              if (restoreFocus?.isConnected && manager.show && document.activeElement === document.body)
                restoreFocus.focus({ preventScroll: true });
            }));
          };
          Promise.resolve(navigate('/')).then(result => {
            if (result === false) restoreIfVetoed();
          }, restoreIfVetoed);
        }, 180);
      }
    }
  }));
}
