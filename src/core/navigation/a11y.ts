export interface SkyA11yPluginOptions {
  announcements?: {
    visit?: string;
    url?: string;
  };
}

export function createSwupA11yPlugin(options: SkyA11yPluginOptions = {}) {
  const visitTpl = options.announcements?.visit ?? '已打开 {title}';
  const urlTpl = options.announcements?.url ?? '已进入 {url}';
  let announcer: HTMLElement | null = null;
  const disposers: Array<() => void> = [];

  function ensureAnnouncer(): HTMLElement | null {
    if (typeof document === 'undefined' || !document.body) return null;
    if (announcer?.isConnected) return announcer;
    const el = document.createElement('div');
    el.setAttribute('data-sky-a11y-announcer', '');
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    el.style.cssText = 'position:fixed;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0;';
    document.body.appendChild(el);
    announcer = el;
    return el;
  }

  function announce(text: string) {
    const el = ensureAnnouncer();
    if (!el) return;
    el.textContent = '';
    el.textContent = text;
  }

  return {
    name: 'SkyA11yPlugin',
    isSwupPlugin: true as const,
    swup: null as any,
    mount() {
      ensureAnnouncer();
      const swup = this.swup;
      if (!swup?.hooks) return;
      disposers.push(
        swup.hooks.on('visit:start', (visit: any) => {
          if (visit && !visit.a11y) {
            visit.a11y = { focus: true };
          }
        })
      );
      disposers.push(
        swup.hooks.on('visit:end', (visit: any) => {
          if (typeof document === 'undefined') return;
          const title = document.title?.trim();
          const url = typeof window !== 'undefined' ? window.location.pathname : '';
          announce(title ? visitTpl.replace('{title}', title) : urlTpl.replace('{url}', url));

          if (visit?.a11y?.focus === false) return;
          const target = document.querySelector<HTMLElement>('#window-frame-root h1, main h1, h1') || document.body;
          if (!target || typeof target.focus !== 'function') return;
          if (!target.hasAttribute('tabindex')) {
            target.setAttribute('tabindex', '-1');
            target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true });
          }
          target.focus({ preventScroll: true });
        })
      );
    },
    unmount() {
      while (disposers.length) {
        const dispose = disposers.pop();
        try { dispose?.(); } catch { /* ignore */ }
      }
      announcer?.remove();
      announcer = null;
    },
  };
}
