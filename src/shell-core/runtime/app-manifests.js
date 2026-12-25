// @ts-check
import { authAppManifest } from '../../apps/auth/manifest.js';
import { bangumisAppManifest } from '../../apps/bangumis/manifest.js';
import { doubanAppManifest } from '../../apps/douban/manifest.js';
import { docsmeAppManifest } from '../../apps/docsme/manifest.js';
import { equipmentsAppManifest } from '../../apps/equipments/manifest.js';
import { explorerArchivesAppManifest } from '../../apps/explorer/archives/manifest.js';
import { explorerAuthorAppManifest } from '../../apps/explorer/author/manifest.js';
import { explorerCategoriesAppManifest } from '../../apps/explorer/categories/manifest.js';
import { explorerTagsAppManifest } from '../../apps/explorer/tags/manifest.js';
import { linksAppManifest } from '../../apps/links/manifest.js';
import { momentsAppManifest } from '../../apps/moments/manifest.js';
import { photosAppManifest } from '../../apps/photos/manifest.js';
import { readerAppManifest } from '../../apps/reader/manifest.js';
import { shopAppManifest } from '../../apps/shop/manifest.js';
import { steamAppManifest } from '../../apps/steam/manifest.js';

export const APP_MANIFESTS = [
  readerAppManifest,
  momentsAppManifest,
  linksAppManifest,
  bangumisAppManifest,
  doubanAppManifest,
  docsmeAppManifest,
  steamAppManifest,
  equipmentsAppManifest,
  photosAppManifest,
  shopAppManifest,
  authAppManifest,
  explorerTagsAppManifest,
  explorerCategoriesAppManifest,
  explorerAuthorAppManifest,
  explorerArchivesAppManifest
];

export function getKnownAppIds() {
  return APP_MANIFESTS.map((manifest) => manifest.appId);
}

/** @param {string} appId */
export function getAppManifest(appId) {
  return APP_MANIFESTS.find((manifest) => manifest.appId === appId) || null;
}

// These declarations are consumed by both the build and the browser loader.
// Keep source entries and output directory aliases in the individual manifests.
/** @param {unknown} appId */
export function getAppAssetSegment(appId) {
  return getAppManifest(typeof appId === 'string' ? appId.trim() : '')?.assetDirectory || '';
}

export function getAppEntryPaths() {
  return Object.fromEntries([
    ['shell-core', 'src/shell-core/entry.js'],
    ...APP_MANIFESTS.map(({ appId, entry }) => [appId, entry])
  ]);
}

/**
 * @param {string} entryName
 * @param {'js' | 'css'} kind
 */
function getEntryAssetPath(entryName, kind) {
  if (entryName === 'shell-core') return `${kind}/shell-core/index.${kind}`;
  const segment = getAppAssetSegment(entryName);
  if (!segment) throw new Error(`Unknown app asset entry: ${entryName}`);
  return `${kind}/apps/${segment}/index.${kind}`;
}

/** @param {string} entryName */
export function getEntryJsPath(entryName) {
  return getEntryAssetPath(entryName, 'js');
}

/** @param {string} entryName */
export function getEntryCssPath(entryName) {
  return getEntryAssetPath(entryName, 'css');
}

/** @param {string} appId */
export function supportsSameVariantContentSwitch(appId) {
  return !!getAppManifest(appId)?.supportsSameAppPjax;
}

/**
 * @param {string} appId
 * @param {string} pageMode
 */
export function isContentSwitchAllowed(appId, pageMode) {
  const allowedModes = getAppManifest(appId)?.sameVariantPageModes || [];
  if (!appId || !pageMode) return false;
  return allowedModes.includes(pageMode);
}
