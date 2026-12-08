/// <reference types="vite/client" />

interface ThemeAssetEntryRecord {
  js?: readonly string[];
  css?: readonly string[];
}

interface ThemeAssetIdentity {
  readonly version: string;
  readonly revision: string;
  readonly query?: string;
  readonly source?: string;
  readonly entries: Readonly<Record<string, ThemeAssetEntryRecord>>;
}

interface Window {
  __THEME_ASSET_IDENTITY__?: ThemeAssetIdentity;
  __THEME_ASSET_MANIFEST__?: Readonly<Record<string, unknown>>;
}

declare module 'virtual:theme-settings-html' {
  const html: string;
  export default html;
}
