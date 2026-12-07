export type LazyPanelId = 'theme-settings' | 'notification-center' | 'widget-editor';
export type LazyPanelHandler<T = HTMLElement | null> = () => Promise<T>;
export interface LazyPanelLoader {
  openLazyPanel<T = HTMLElement | null>(panelId: LazyPanelId): Promise<T>;
  isPanelLoaded(panelId: LazyPanelId): boolean;
}
export function createLazyPanelLoader(handlers: Partial<Record<LazyPanelId, LazyPanelHandler<any>>>): LazyPanelLoader {
  const inflight = new Map<LazyPanelId, Promise<any>>();
  const completed = new Map<LazyPanelId, any>();
  return {
    isPanelLoaded(panelId: LazyPanelId): boolean { return completed.has(panelId); },
    openLazyPanel<T = HTMLElement | null>(panelId: LazyPanelId): Promise<T> {
      if (completed.has(panelId)) {
        return Promise.resolve(completed.get(panelId) as T);
      }
      const pending = inflight.get(panelId);
      if (pending) {
        return pending as Promise<T>;
      }
      const handler = handlers[panelId];
      if (!handler) {
        return Promise.reject(new Error(`Unknown lazy panel: ${panelId}`));
      }
      const promise = Promise.resolve().then(() => handler()).then((result) => { completed.set(panelId, result); return result as T; }).finally(() => { inflight.delete(panelId); });
      inflight.set(panelId, promise);
      return promise;
    }
  };
}
const defaultLoader = createLazyPanelLoader({
  'theme-settings': async () => { const mod = await import('./theme-settings-island.ts'); return mod.mountThemeSettingsIsland(); },
  'notification-center': async () => {
    if (!(import.meta as any).env) {
      return typeof document !== 'undefined' ? document.getElementById('notification-center-panel') : null;
    }
    const mod = await import('./notification-center-island.ts');
    return mod.mountNotificationCenterStyles();
  }, 'widget-editor': async () => {
    if (!(import.meta as any).env) {
      return typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.desktop-widget-center') : null;
    }
    const mod = await import('./widget-editor-island.ts');
    return mod.mountWidgetEditorStyles();
  }
});
export function openLazyPanel<T = HTMLElement | null>(panelId: LazyPanelId): Promise<T> {
  return defaultLoader.openLazyPanel<T>(panelId);
}
