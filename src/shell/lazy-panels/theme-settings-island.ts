import '../desktop-shell/styles/desktop/theme-settings-bundle.css';
import settingsWindowHtml from 'virtual:theme-settings-html';
import { registerThemeSettings as registerFullThemeSettings } from '../desktop-shell/runtime/desktop/theme-settings.js';
function upgradeStoreInPlace(targetProxy: Record<string, any>, sourceDefinition: Record<string, any>): void {
  const descriptors = Object.getOwnPropertyDescriptors(sourceDefinition);
  for (const [key, descriptor] of Object.entries(descriptors)) {
    if ('value' in descriptor) {
      targetProxy[key] = descriptor.value;
    }
    else {
      Object.defineProperty(targetProxy, key, descriptor);
    }
  }
}
export function mountThemeSettingsIsland(): HTMLElement | null {
  if (typeof document === 'undefined')
    return null;
  const alpine = (window as Window & {
    Alpine?: {
      store: (name: string, value?: any) => any;
      initTree?: (el: HTMLElement) => void;
    };
  }).Alpine;
  if (alpine) {
    const existingSettings = alpine.store('themeSettings');
    if (existingSettings && !existingSettings._upgraded) {
      const captured = new Map<string, Record<string, any>>();
      registerFullThemeSettings({
        store(name: string, value?: Record<string, any>) {
          if (value !== undefined) {
            captured.set(name, value);
          }
          return captured.get(name) || alpine.store(name);
        }
      });
      const fullSettings = captured.get('themeSettings');
      const fullAssets = captured.get('themeAssets');
      if (fullAssets) {
        const existingAssets = alpine.store('themeAssets');
        if (existingAssets) {
          upgradeStoreInPlace(existingAssets, fullAssets);
        }
        else {
          alpine.store('themeAssets', fullAssets);
        }
      }
      if (fullSettings) {
        upgradeStoreInPlace(existingSettings, fullSettings);
        existingSettings._upgraded = true;
        existingSettings.init?.();
      }
    }
  }
  const existing = document.querySelector<HTMLElement>('[data-theme-settings-window]');
  if (existing)
    return existing;
  let host = document.getElementById('theme-settings-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'theme-settings-host';
    host.dataset.lazyIsland = 'theme-settings';
    document.body?.appendChild(host);
  }
  host.innerHTML = settingsWindowHtml;
  alpine?.initTree?.(host);
  return host.querySelector<HTMLElement>('[data-theme-settings-window]') || host;
}
