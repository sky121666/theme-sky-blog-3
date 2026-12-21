import { openLazyPanel } from './loader.ts';
interface AlpineLike {
  store(name: string, value?: Record<string, any>): any;
}
export function registerThemeSettings(Alpine: AlpineLike): void {
  let entryTimer: number | null = null;
  Alpine.store('themeSettings', {
    authenticated: false, endpoint: '', themeName: '', siteLogo: '', siteDarkLogo: '',
    accessStatus: 'idle', canOpen: false, visible: false, open: false, loading: false, saving: false, entryStatusMessage: '', _upgraded: false, setEntryFeedback(message: string) {
      this.entryStatusMessage = String(message || '').trim();
      if (entryTimer !== null)
        window.clearTimeout(entryTimer);
      if (!this.entryStatusMessage)
        return;
      entryTimer = window.setTimeout(() => {
        this.entryStatusMessage = '';
        entryTimer = null;
      }, 4200);
    }, init() {
      const protocol = document.querySelector<HTMLElement>('[data-theme-settings-protocol]');
      this.authenticated = protocol?.dataset?.authenticated === 'true';
      this.endpoint = String(protocol?.dataset?.configEndpoint || '').trim();
      this.themeName = String(protocol?.dataset?.themeName || '').trim();
      this.siteDarkLogo = String(protocol?.dataset?.siteDarkLogo || '').trim();
      this.siteLogo = String(protocol?.dataset?.siteLogo || '').trim();
      this.accessStatus = this.authenticated && this.endpoint ? 'idle' : 'denied';
      this.canOpen = this.authenticated && Boolean(this.endpoint);
      const handleShellOpenEvent = () => {
        if (this._upgraded)
          return;
        void this.requestOpen();
      };
      this._shellOpenHandler = handleShellOpenEvent;
      window.addEventListener('theme-settings-open', handleShellOpenEvent);
      window.addEventListener('theme:open-settings', handleShellOpenEvent);
    }, async requestOpen(): Promise<boolean> {
      const protocol = document.querySelector<HTMLElement>('[data-theme-settings-protocol]');
      this.authenticated = protocol?.dataset?.authenticated === 'true';
      this.endpoint = String(protocol?.dataset?.configEndpoint || '').trim();
      if (!this.authenticated) {
        this.setEntryFeedback('登录后才能使用主题设置。');
        return false;
      }
      if (!this.endpoint) {
        this.accessStatus = 'denied';
        this.canOpen = false;
        this.setEntryFeedback('当前账号没有主题设置权限。');
        return false;
      }
      if (this._shellOpenHandler) {
        window.removeEventListener('theme-settings-open', this._shellOpenHandler);
        window.removeEventListener('theme:open-settings', this._shellOpenHandler);
        this._shellOpenHandler = null;
      }
      try {
        await openLazyPanel('theme-settings');
      }
      catch (error: any) {
        this.setEntryFeedback(error?.message || '主题设置加载失败，请刷新重试。');
        return false;
      }
      const upgraded = Alpine.store('themeSettings');
      if (upgraded?._upgraded && typeof upgraded.requestOpen === 'function') {
        return upgraded.requestOpen();
      }
      return false;
    }, hasDirtyChanges(): boolean { return false; }, close(): void { }
  });
  if (!Alpine.store('themeAssets')) {
    Alpine.store('themeAssets', { visible: false, uploading: false, busy: false, close() { } });
  }
}
