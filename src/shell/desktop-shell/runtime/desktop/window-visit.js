import { morphRectToWindow, playWindowMotion } from '../../../../core/motion/continuity.ts';
import { prefersReducedMotion, SPRING_PRESETS } from '../../../../core/motion/springs.ts';

// Tab stays native. Arrow keys follow the rendered grid, including custom layouts.
export function moveLauncherFocus(event) {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
  if (!horizontal && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  const current = event.target?.closest?.('a.desktop-icon, .dock-icon');
  if (!current || current.closest('[inert], .desktop-widgets-layer.is-editing')) return;
  const dock = current.classList.contains('dock-icon');
  if (dock && !horizontal) return;
  const group = current.closest(dock ? '.dock-bar' : '.desktop-widgets-grid');
  if (!group) return;
  const start = current.getBoundingClientRect();
  const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
  let nearest;
  let best = Infinity;
  for (const icon of group.querySelectorAll(dock ? '.dock-icon:not(:disabled)' : 'a.desktop-icon[href]')) {
    if (icon === current) continue;
    const rect = icon.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const dx = rect.left - start.left + (rect.width - start.width) / 2;
    const dy = rect.top - start.top + (rect.height - start.height) / 2;
    const along = direction * (horizontal ? dx : dy);
    if (along < 1) continue;
    const score = along + (dock ? 0 : 2 * Math.abs(horizontal ? dy : dx));
    if (score < best) {
      nearest = icon;
      best = score;
    }
  }
  if (nearest) {
    event.preventDefault();
    nearest.focus({ preventScroll: dock });
  }
}

// Measure only accepted visits. The desktop can become inert or hidden during the swap.
export function captureLaunchOrigin(source) {
  const launcher = source?.closest?.('a.desktop-icon, a.dock-icon, .desktop-widget-card, [data-notification-item-key]');
  if (!launcher) return null;
  const graphic = launcher.querySelector('.desktop-icon-graphic, .dock-icon-face') || launcher;
  const rect = graphic.getBoundingClientRect();
  return rect.width && rect.height ? rect : null;
}

function enterPostTitle(heading, postTitle) {
  if (!postTitle || !heading?.animate || !heading.matches('h1.post-title') ||
      heading.closest('.post-reader-frame[data-post-name]')?.dataset.postName !== postTitle.key ||
      heading.textContent.trim() !== postTitle.text ||
      heading.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) return;
  const from = postTitle.rect;
  const to = heading.getBoundingClientRect();
  if (!to.width || !to.height || to.bottom <= 0 || to.top >= window.innerHeight ||
      to.right <= 0 || to.left >= window.innerWidth) return;
  const dx = Math.round(from.left - to.left + (from.width - to.width) / 2);
  const dy = Math.round(from.top - to.top + (from.height - to.height) / 2);
  // Preserve glyph proportions when the reader breaks a long title over multiple lines.
  const scale = Math.min(1, from.height / to.height);
  return playWindowMotion(heading, [
    { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`, opacity: 0.75 },
    { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }
  ], SPRING_PRESETS.snappy);
}

function enterContent(surface, { appId, scope, fromUrl, toUrl }, { backwards, postTitle }, heading) {
  // These surfaces own their own shared-element or document transition.
  if (scope === 'content' && (appId === 'photos' || appId === 'docsme')) return;
  if (scope === 'content' && appId === 'reader' && !backwards) {
    const shared = enterPostTitle(heading, postTitle);
    if (shared) return shared;
  }
  const feed = scope === 'moments-feed';
  const target = surface.querySelector(feed ? '[data-moments-feed-content]'
    : appId === 'shop' ? '.shop-main' : '[data-window-content-root]');
  if (!target?.animate) return;
  const samePage = new URL(fromUrl).pathname === new URL(toUrl).pathname;
  const offset = feed || samePage ? '0px 0px' : scope === 'window' ? '0px 5px' : backwards ? '-10px 0px' : '10px 0px';
  return playWindowMotion(target, [
    { translate: offset, opacity: 0.68 },
    { translate: '0px 0px', opacity: 1 }
  ], { duration: feed || samePage ? 120 : 160, easing: SPRING_PRESETS.snappy.easing });
}

export function presentWindowVisit(manager, detail, motion, refractionPool) {
  const surface = document.querySelector('[data-window-surface]');
  if (!surface) return false;
  const generation = manager.animationToken;
  const present = () => {
    if (detail.signal.aborted || motion?.signal?.aborted || !surface.isConnected || !manager.show ||
        manager.minimized || manager.animationToken !== generation) return;
    const root = surface.querySelector('[data-window-content-variant]');
    const heading = root?.querySelector('h1');
    const target = heading?.getClientRects().length ? heading : root;
    if (target && !surface.contains(document.activeElement)) {
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
    if (!motion?.animate || prefersReducedMotion() || document.hidden) return;
    const handle = motion.origin
      ? morphRectToWindow({
        windowEl: surface, sourceRect: motion.origin, direction: 'open',
        onInteractingChange: active => refractionPool.setWindowInteracting(active)
      })
      : enterContent(surface, detail, motion, heading);
    if (!handle) return;
    const cancel = () => handle.cancel();
    const signals = [detail.signal, motion.signal].filter(Boolean);
    for (const signal of signals) signal.addEventListener('abort', cancel, { once: true });
    void handle.done.then(() => {
      for (const signal of signals) signal.removeEventListener('abort', cancel);
    });
  };
  // Alpine's x-show schedules its reveal at the next paint after its reactive flush.
  // Already visible windows must start in this task, before a frame of new content leaks.
  if (surface.closest('.window-layer')?.style.display === 'none') {
    queueMicrotask(() => requestAnimationFrame(present));
  } else {
    present();
  }
  return true;
}
