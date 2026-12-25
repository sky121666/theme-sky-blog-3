import fs from 'node:fs/promises';
import path from 'node:path';

export function createSmokeConfig(env = process.env, root = process.cwd()) {
  const outputDir = path.resolve(root, (env.SMOKE_OUTPUT_DIR || 'output/playwright').trim());
  const localAssetManifestFile = path.join(root, 'templates', 'assets', 'asset-manifest.json');
  const baseUrl = (env.SMOKE_BASE_URL || '').trim();
  const previewTheme = /^(?:1|true)$/i.test(String(env.HALO_THEME_PREVIEW || '').trim())
    ? (String(env.HALO_THEME_NAME || '').trim() || 'theme-sky-blog-3')
    : '';
  const requirePluginRoutes = /^(?:1|true)$/i.test(String(env.SMOKE_REQUIRE_PLUGIN_ROUTES || '').trim());
  return { root, outputDir, localAssetManifestFile, baseUrl, previewTheme, requirePluginRoutes };
}

export function toAbsoluteUrl(target, baseUrl) {
  return new URL(target, baseUrl).toString();
}

export function withPreviewQuery(target, baseUrl, previewTheme) {
  const url = new URL(target, baseUrl);
  if (previewTheme && url.origin === new URL(baseUrl).origin && !url.searchParams.has('preview-theme')
    && !/^\/(?:themes|plugins|upload|apis)\//.test(url.pathname)) {
    url.searchParams.set('preview-theme', previewTheme);
  }
  return url.toString();
}

export function realChromeUserAgent(browser) {
  const version = String(browser.version() || '').trim() || '142.0.0.0';
  return `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version} Safari/537.36`;
}

export function toPathname(value, baseUrl) {
  try {
    return new URL(value, baseUrl).pathname + new URL(value, baseUrl).search;
  } catch {
    return '';
  }
}

export function assetManifestPath(manifest) {
  const shellAsset = String(manifest?.['shell-core']?.js?.[0] || '');
  const marker = '/assets/';
  const markerIndex = shellAsset.indexOf(marker);
  if (markerIndex < 0) {
    throw new Error('本地 asset-manifest 缺少可解析的 shell-core 资源路径');
  }
  return `${shellAsset.slice(0, markerIndex + marker.length)}asset-manifest.json`;
}

export function readAssetMeta(manifest, source) {
  const version = String(manifest?.__meta?.version || '').trim();
  const revision = String(manifest?.__meta?.revision || '').trim();
  const query = String(manifest?.__meta?.query || '').trim().replace(/^\?/, '');
  if (!version || !revision || !query) {
    throw new Error(`${source} asset-manifest 缺少 __meta.version/revision/query`);
  }
  const queryParams = new URLSearchParams(query);
  if (queryParams.get('v') !== version || queryParams.get('r') !== revision) {
    throw new Error(`${source} asset-manifest 的 query 与 version/revision 不一致`);
  }
  return { version, revision, query };
}

export async function verifyServedAssetRevision({ baseUrl, previewTheme, localAssetManifestFile }) {
  const localManifest = JSON.parse(await fs.readFile(localAssetManifestFile, 'utf8'));
  const localMeta = readAssetMeta(localManifest, '本地');
  const manifestPath = assetManifestPath(localManifest);
  const response = await fetch(toAbsoluteUrl(manifestPath, baseUrl), {
    headers: {
      Accept: 'application/json',
      'Cache-Control': 'no-cache'
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) {
    throw new Error(`服务端 asset-manifest 请求失败: HTTP ${response.status} (${manifestPath})`);
  }
  const remoteMeta = readAssetMeta(await response.json(), '服务端');
  if (remoteMeta.version !== localMeta.version || remoteMeta.revision !== localMeta.revision) {
    throw new Error(
      `服务端 assets 与本地构建不一致: server=${remoteMeta.version}/${remoteMeta.revision}, `
      + `local=${localMeta.version}/${localMeta.revision}`
    );
  }
  // A mounted theme's assets can be current while another theme renders the site.
  // This suite follows normal navigation, so require the target theme at its entry.
  const homeResponse = await fetch(withPreviewQuery('/', baseUrl, previewTheme), {
    headers: { Accept: 'text/html', 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(10_000)
  });
  const homeHtml = await homeResponse.text();
  const shellAsset = String(localManifest['shell-core']?.js?.[0] || '');
  const shellPath = new URL(shellAsset, baseUrl).pathname;
  if (!homeResponse.ok || !homeHtml.replaceAll('\\/', '/').includes(shellPath)) {
    throw new Error(`当前首页未渲染目标主题 (${shellPath})；完整导航 smoke 需要目标主题运行环境，不能使用其他主题结果代替`);
  }
  return { manifestPath, ...localMeta };
}

export function appLoadedFlagName(appId) {
  if (!appId) return '';
  return `__THEME_APP_${String(appId).replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase()}_LOADED__`;
}

export function optionalSkipReason(route, status) {
  if (!route.optional) return '';
  if (route.optionalFailure === 'plugin-unavailable' && status === 404) {
    return 'plugin unavailable (HTTP 404)';
  }
  if (route.optionalFailure === 'sample-missing' && (status === 404 || status === 410)) {
    return `sample missing (HTTP ${status})`;
  }
  return '';
}

export function buildOptionalRoute(name, envKey, expectedAppId, expectedPageMode, expectedWindowVariant, env = process.env) {
  const value = (env[envKey] || '').trim();
  if (!value) return null;
  return {
    name,
    target: value,
    optional: false,
    expectedAppId,
    expectedPageMode,
    expectedWindowVariant,
    appRootSelector: `[data-app-root="${expectedAppId}"]`,
    appPropsSelector: `script[data-app-props="${expectedAppId}"]`
  };
}

export async function captureFailure(page, name, outputDir, fsModule = fs) {
  await fsModule.mkdir(outputDir, { recursive: true });
  const safeName = name.replace(/[^a-zA-Z0-9-_]+/g, '-');
  const file = path.join(outputDir, `${safeName}.png`);
  // The caller reports screenshotError without masking the original case.
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

export async function writeReport(report, outputDir) {
  await fs.mkdir(outputDir, { recursive: true });
  const file = path.join(outputDir, 'smoke-report.json');
  await fs.writeFile(file, JSON.stringify(report, null, 2), 'utf8');
  return file;
}

const smokeFailureSnapshots = new WeakMap();

export function rememberSmokeFailure(error, snapshot) {
  if (error && (typeof error === 'object' || typeof error === 'function')) {
    const previous = smokeFailureSnapshots.get(error) || {};
    // An outer collector covers more events, but may not know the document
    // response observed by an inner navigation/route check.
    const observed = Object.fromEntries(Object.entries(snapshot).filter(([, value]) => value != null));
    smokeFailureSnapshots.set(error, structuredClone({ ...previous, ...observed }));
  }
}

export function smokeFailureResult(name, target, error, screenshot) {
  const snapshot = error && (typeof error === 'object' || typeof error === 'function')
    ? smokeFailureSnapshots.get(error) : null;
  return {
    name, target, status: 'failed',
    error: { name: String(error?.name || 'Error'), message: String(error?.message || error) },
    screenshot,
    runtimeSnapshotAvailable: Boolean(snapshot),
    snapshotAt: snapshot?.snapshotAt || null,
    httpStatus: typeof snapshot?.status === 'number' ? snapshot.status : null,
    domContentLoaded: snapshot?.domContentLoaded ?? null,
    documentReadyState: snapshot?.documentReadyState ?? null,
    pageErrors: snapshot?.pageErrors ?? null,
    consoleErrors: snapshot?.consoleErrors ?? null,
    requestFailures: snapshot?.requestFailures ?? null,
    responseErrors: snapshot?.responseErrors ?? null,
    expectedErrors: snapshot?.expectedErrors ?? null,
    pendingRequests: snapshot?.pendingRequests ?? null,
    pluginResources: snapshot?.pluginResources ?? null,
    networkObservation: snapshot
      ? 'Only observed events are recorded; missing response/body progress remains unknown.'
      : 'unknown: no runtime/network snapshot was collected for this failure'
  };
}

export function smokeDiagnosticUrl(value, baseUrl) {
  try {
    const url = new URL(value, baseUrl);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch { return '<unparseable-url>'; }
}

export function buildStaticRoutes(requirePluginRoutes, env = process.env) {
  const routes = [
    {
      name: 'home',
      target: '/',
      optional: false,
      requireShellLoaded: true,
      expectedAppId: '',
      expectedPageMode: 'browser-home',
      expectedWindowVariant: 'none',
      extraSelectors: ['body[data-page-mode="browser-home"]']
    },
    {
      name: 'archives',
      target: '/archives',
      optional: false,
      requireShellLoaded: true,
      expectedAppId: 'explorer-archives',
      expectedPageMode: 'browser-list',
      expectedWindowVariant: 'browser',
      appRootSelector: '[data-app-root="explorer-archives"]',
      appPropsSelector: 'script[data-app-props="explorer-archives"]'
    },
    {
      name: 'tags',
      target: '/tags',
      optional: false,
      requireShellLoaded: true,
      expectedAppId: 'explorer-tags',
      expectedPageMode: 'browser-list',
      expectedWindowVariant: 'browser',
      appRootSelector: '[data-app-root="explorer-tags"]',
      appPropsSelector: 'script[data-app-props="explorer-tags"]'
    },
    {
      name: 'categories',
      target: '/categories',
      optional: false,
      requireShellLoaded: true,
      expectedAppId: 'explorer-categories',
      expectedPageMode: 'browser-list',
      expectedWindowVariant: 'browser',
      appRootSelector: '[data-app-root="explorer-categories"]',
      appPropsSelector: 'script[data-app-props="explorer-categories"]'
    },
    {
      name: 'auth',
      target: '/login',
      optional: false,
      requireShellLoaded: false,
      expectedAppId: 'auth',
      expectedPageMode: 'auth',
      expectedWindowVariant: 'none',
      appRootSelector: '[data-app-root="auth"]',
      appPropsSelector: 'script[data-app-props="auth"]',
      extraSelectors: ['.halo-form']
    },
    {
      name: 'moments',
      target: '/moments',
      optional: !requirePluginRoutes,
      optionalFailure: 'plugin-unavailable',
      requireShellLoaded: true,
      expectedAppId: 'moments',
      expectedPageMode: 'browser-moments',
      expectedWindowVariant: 'moments',
      appRootSelector: '[data-app-root="moments"]',
      appPropsSelector: 'script[data-app-props="moments"]'
    },
    {
      name: 'links',
      target: '/links',
      optional: !requirePluginRoutes,
      optionalFailure: 'plugin-unavailable',
      requireShellLoaded: true,
      expectedAppId: 'links',
      expectedPageMode: 'browser-links',
      expectedWindowVariant: 'links',
      appRootSelector: '[data-app-root="links"]',
      appPropsSelector: 'script[data-app-props="links"]'
    },
    {
      name: 'bangumis',
      target: '/bangumis',
      optional: !requirePluginRoutes,
      optionalFailure: 'plugin-unavailable',
      requireShellLoaded: true,
      expectedAppId: 'bangumis',
      expectedPageMode: 'browser-bangumis',
      expectedWindowVariant: 'bangumis',
      appRootSelector: '[data-app-root="bangumis"]',
      appPropsSelector: 'script[data-app-props="bangumis"]'
    },
    {
      name: 'douban',
      target: '/douban',
      optional: !requirePluginRoutes,
      optionalFailure: 'plugin-unavailable',
      requireShellLoaded: true,
      expectedAppId: 'douban',
      expectedPageMode: 'browser-douban',
      expectedWindowVariant: 'douban',
      appRootSelector: '[data-app-root="douban"]',
      appPropsSelector: 'script[data-app-props="douban"]'
    },
    {
      name: 'docsme',
      target: '/docs',
      optional: !requirePluginRoutes,
      optionalFailure: 'plugin-unavailable',
      requireShellLoaded: true,
      expectedAppId: 'docsme',
      expectedPageMode: 'browser-docsme',
      expectedWindowVariant: 'docsme',
      appRootSelector: '[data-app-root="docsme"]',
      appPropsSelector: 'script[data-app-props="docsme"]'
    },
    {
      name: 'steam',
      target: '/steam',
      optional: !requirePluginRoutes,
      optionalFailure: 'plugin-unavailable',
      requireShellLoaded: true,
      expectedAppId: 'steam',
      expectedPageMode: 'browser-steam',
      expectedWindowVariant: 'steam',
      appRootSelector: '[data-app-root="steam"]',
      appPropsSelector: 'script[data-app-props="steam"]'
    },
    {
      name: 'equipments',
      target: '/equipments',
      optional: !requirePluginRoutes,
      optionalFailure: 'plugin-unavailable',
      requireShellLoaded: true,
      expectedAppId: 'equipments',
      expectedPageMode: 'browser-equipments',
      expectedWindowVariant: 'equipments',
      appRootSelector: '[data-app-root="equipments"]',
      appPropsSelector: 'script[data-app-props="equipments"]'
    },
    {
      name: 'photos',
      target: '/photos',
      optional: !requirePluginRoutes,
      optionalFailure: 'plugin-unavailable',
      requireShellLoaded: true,
      expectedAppId: 'photos',
      expectedPageMode: 'browser-list',
      expectedWindowVariant: 'photos',
      appRootSelector: '[data-app-root="photos"]',
      appPropsSelector: 'script[data-app-props="photos"]'
    }
  ];

  const extraRoutes = [
    buildOptionalRoute('reader-detail', 'SMOKE_READER_PATH', 'reader', 'browser-reader', 'browser', env),
    buildOptionalRoute('author-detail', 'SMOKE_AUTHOR_PATH', 'explorer-author', 'browser-list', 'browser', env),
    buildOptionalRoute('moment-detail', 'SMOKE_MOMENT_DETAIL_PATH', 'moments', 'browser-moments', 'moments', env)
  ].filter(Boolean);

  routes.push(...extraRoutes);
  return routes;
}
