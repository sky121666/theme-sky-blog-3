import { runtimeErrorMessages } from '../browser-runtime-errors.mjs';
import {
  appLoadedFlagName as defaultAppLoadedFlagName,
  optionalSkipReason as defaultOptionalSkipReason,
  rememberSmokeFailure,
  smokeDiagnosticUrl as defaultSmokeDiagnosticUrl,
  toAbsoluteUrl as defaultToAbsoluteUrl
} from './config.mjs';
import {
  DESKTOP_LINKS_FEED_CARD,
  ORB_BLOCKED_IMAGE_ERROR,
  assertExternalMediaAttribution,
  attributeDetachedImageAborts,
  attributeLoadedMediaAborts,
  externalImageOrbRegistration
} from './media-attribution.mjs';
import { createRuntimeErrorCollector } from './runtime-collector.mjs';

export async function navigate(ctx, route) {
  const {
    page,
    baseUrl,
    toAbsoluteUrl = (target) => defaultToAbsoluteUrl(target, baseUrl),
    appLoadedFlagName = defaultAppLoadedFlagName
  } = ctx;

  const runtimeErrors = createRuntimeErrorCollector(ctx, route);
  let observedStatus = null;
  let domContentLoaded = false;
  const onDomContentLoaded = () => { domContentLoaded = true; };
  page.on('domcontentloaded', onDomContentLoaded);

  try {
    const response = await page.goto(toAbsoluteUrl(route.target), {
      waitUntil: 'commit', timeout: 20_000
    });
    const status = response?.status() ?? 0;
    observedStatus = response ? status : null;
    if (status < 400) {
      await page.waitForFunction(() => document.readyState !== 'loading', null, { timeout: 15_000 });
      await page.locator('body[data-page-mode]').waitFor({ timeout: 15_000 });
      if (route.expectedPageMode !== 'auth') {
        await page.waitForFunction(
          () => window.__THEME_MAIN_LOADED__ === true
            && window.__THEME_ALPINE_STARTED__ === true
            && window.__THEME_BOOTSTRAP_CANCELLED__ !== true,
          null,
          { timeout: 15_000 }
        );
      }
      const appLoadedFlag = appLoadedFlagName(route.expectedAppId);
      if (appLoadedFlag) {
        await page.waitForFunction((flag) => window[flag] === true, appLoadedFlag, { timeout: 10_000 });
      }
      // Auth hydration is scheduled on DOMContentLoaded by auth/entry.js.
      if (route.expectedPageMode === 'auth') {
        await page.waitForLoadState('domcontentloaded', { timeout: 15_000 });
      }
      await page.waitForTimeout(route.settleTimeMs ?? 1200);
    }

    const shellState = status >= 400 ? {
      appId: '', pageMode: '', windowVariant: '', mainLoaded: false
    } : await page.evaluate(() => ({
      appId: document.body?.dataset.appId || '',
      pageMode: document.body?.dataset.pageMode || '',
      windowVariant: document.body?.dataset.windowVariant || '',
      mainLoaded: window.__THEME_MAIN_LOADED__ === true
        && window.__THEME_ALPINE_STARTED__ === true
        && window.__THEME_BOOTSTRAP_CANCELLED__ !== true
    }));
    const documentReadyState = status >= 400 ? null : await page.evaluate(() => document.readyState);

    return {
      status, shellState, ...runtimeErrors.snapshot(),
      waitUntil: 'commit', usedFallback: false, domContentLoaded, documentReadyState
    };
  } catch (error) {
    const documentReadyState = observedStatus === null ? null
      : await page.evaluate(() => document.readyState).catch(() => null);
    rememberSmokeFailure(error, {
      ...runtimeErrors.snapshot(), status: observedStatus,
      domContentLoaded: observedStatus === null ? null : domContentLoaded,
      documentReadyState
    });
    throw error;
  } finally {
    page.off('domcontentloaded', onDomContentLoaded);
    runtimeErrors.stop();
  }
}

export async function validateRoute(ctx, route) {
  const {
    page,
    baseUrl,
    skipped = [],
    appLoadedFlagName = defaultAppLoadedFlagName,
    optionalSkipReason = defaultOptionalSkipReason,
    smokeDiagnosticUrl = (value) => defaultSmokeDiagnosticUrl(value, baseUrl),
    navigateFn = (r) => navigate(ctx, r)
  } = ctx;

  // Keep observing through protocol and selector checks: a pending plugin
  // resource can fail after the theme has become ready.
  const runtimeErrors = createRuntimeErrorCollector(ctx, route, { recordExpectedGlobally: false });
  let nav = null;
  let routeSnapshot = null;
  try {
    nav = await navigateFn(route);
    const { status, shellState, waitUntil, usedFallback, domContentLoaded, documentReadyState } = nav;

    if (status >= 400) {
      const skipReason = optionalSkipReason(route, status);
      if (skipReason) {
        skipped.push(`${route.name}: ${skipReason}`);
        return false;
      }
      throw new Error(`HTTP ${status}`);
    }

    if (shellState.appId !== route.expectedAppId) {
      throw new Error(`appId 不匹配，期望 ${route.expectedAppId}，实际 ${shellState.appId}`);
    }
    if (shellState.pageMode !== route.expectedPageMode) {
      throw new Error(`pageMode 不匹配，期望 ${route.expectedPageMode}，实际 ${shellState.pageMode}`);
    }
    if (shellState.windowVariant !== route.expectedWindowVariant) {
      throw new Error(`windowVariant 不匹配，期望 ${route.expectedWindowVariant}，实际 ${shellState.windowVariant}`);
    }

    if (route.expectedPageMode !== 'auth' && !shellState.mainLoaded) {
      throw new Error('shell core loaded flag 未就绪');
    }

    const appLoadedFlag = appLoadedFlagName(route.expectedAppId);
    if (appLoadedFlag) {
      const appLoaded = await page.evaluate((flag) => Boolean(window[flag]), appLoadedFlag);
      if (!appLoaded) {
        throw new Error(`${appLoadedFlag} 未就绪`);
      }
    }

    if (route.appRootSelector) {
      const count = await page.locator(route.appRootSelector).count();
      if (count < 1) {
        throw new Error(`缺少 app root: ${route.appRootSelector}`);
      }
    }

    if (route.appPropsSelector) {
      const count = await page.locator(route.appPropsSelector).count();
      if (count < 1) {
        throw new Error(`缺少 app props: ${route.appPropsSelector}`);
      }
    }

    const contentRootCount = await page.locator('[data-window-content-root]').count();
    if (route.expectedAppId && route.expectedAppId !== 'auth' && contentRootCount < 1) {
      throw new Error('缺少 data-window-content-root');
    }

    for (const selector of route.extraSelectors || []) {
      const count = await page.locator(selector).count();
      if (count < 1) {
        throw new Error(`缺少选择器: ${selector}`);
      }
    }

    // The links-feed card can redraw while the blocked author logo is still in
    // flight: the same registered URL is re-requested before the fallback class
    // lands, so the DOM still looks healthy although the 404+ORB already
    // happened. Only that exact overlap gets one bounded wait for the same card
    // image to finish or disappear; the collector keeps observing and the
    // attribution below still decides pass/fail on its own evidence.
    const awaitRedrawnOrbCardImage = async () => {
      const observed = runtimeErrors.snapshot();
      const inflightImages = new Set(observed.pendingRequests
        .filter((pending) => pending.method === 'GET' && pending.resourceType === 'image')
        .map((pending) => pending.url));
      const redrawnUrls = [...new Set(observed.requestFailures
        .filter((failure) => failure.method === 'GET'
          && failure.resourceType === 'image'
          && failure.errorText === ORB_BLOCKED_IMAGE_ERROR
          && externalImageOrbRegistration(failure.url)
          && inflightImages.has(smokeDiagnosticUrl(failure.url)))
        .map((failure) => smokeDiagnosticUrl(failure.url)))];
      if (!redrawnUrls.length) return;
      await page.waitForFunction(({ urls, cardSelector }) => {
        const images = [...document.querySelectorAll(`${cardSelector} img.wg-friends-bg`)];
        return urls.every((url) => {
          const matches = images.filter((image) => image.currentSrc === url
            || image.src === url || image.getAttribute('src') === url);
          return !matches.length
            || matches.some((image) => image.matches('.is-broken[hidden]') && image.naturalWidth === 0);
        });
      }, { urls: redrawnUrls, cardSelector: DESKTOP_LINKS_FEED_CARD }, { timeout: 2_000, polling: 'raf' }).catch((error) => {
        // On timeout the original ORB failure still needs to pass the evidence check.
        if (error?.name !== 'TimeoutError') throw error;
      });
    };
    await awaitRedrawnOrbCardImage();
    await runtimeErrors.attributeExternalImageOrbFailures();
    routeSnapshot = runtimeErrors.snapshot();
    const errorFields = ['pageErrors', 'consoleErrors', 'requestFailures', 'responseErrors', 'expectedErrors'];
    const observedCounts = new Map(errorFields.map((key) => [key, routeSnapshot[key].length]));
    const abortedImageAttribution = await attributeDetachedImageAborts(page, routeSnapshot);
    const mediaAbortAttribution = route.expectedAppId === 'reader'
      ? await attributeLoadedMediaAborts(page, routeSnapshot)
      : [];
    const externalMediaAttribution = await assertExternalMediaAttribution(page, routeSnapshot);
    const settledSnapshot = runtimeErrors.snapshot();
    for (const key of errorFields) routeSnapshot[key].push(...settledSnapshot[key].slice(observedCounts.get(key)));
    if (mediaAbortAttribution.length && settledSnapshot.mediaDocument !== routeSnapshot.mediaDocument) {
      throw new Error('阅读页在媒体归因期间切换了文档');
    }
    const routeErrors = runtimeErrorMessages(routeSnapshot);
    if (routeErrors.length) {
      throw new Error(`页面存在运行时错误: ${routeErrors.join(' | ')}`);
    }

    return {
      status,
      appId: shellState.appId,
      pageMode: shellState.pageMode,
      windowVariant: shellState.windowVariant,
      waitUntil,
      usedFallback,
      domContentLoaded,
      documentReadyState,
      pageErrors: routeSnapshot.pageErrors,
      consoleErrors: routeSnapshot.consoleErrors,
      responseErrors: routeSnapshot.responseErrors,
      expectedErrors: routeSnapshot.expectedErrors,
      requestFailures: routeSnapshot.requestFailures,
      abortedImageAttribution,
      mediaAbortAttribution,
      externalMediaAttribution,
      pluginResources: routeSnapshot.pluginResources
    };
  } catch (error) {
    // Prefer the attributed snapshot so a failure caused by another error
    // reports the same expectedErrors/requestFailures split as the gate.
    rememberSmokeFailure(error, { ...nav, ...(routeSnapshot || runtimeErrors.snapshot()), status: nav?.status });
    throw error;
  } finally {
    runtimeErrors.stop();
  }
}

export async function discoverHref(ctx, pagePath, selectors, matcher) {
  const {
    page,
    baseUrl,
    discoveryErrors = [],
    failures = [],
    toAbsoluteUrl = (target) => defaultToAbsoluteUrl(target, baseUrl),
    smokeDiagnosticUrl = (value) => defaultSmokeDiagnosticUrl(value, baseUrl)
  } = ctx;

  let response = null;
  let documentResponse = null;
  let documentRequest = null;
  // Let the context's preview-theme handler select the same theme as the live checks.
  const ssrOnly = (route) => route.request().resourceType() === 'document'
    ? route.fallback()
    : route.abort();
  const runtimeErrors = createRuntimeErrorCollector(ctx, null, { recordExpectedGlobally: false });
  const recordDocumentResponse = (candidate) => {
    if (candidate.request().resourceType() !== 'document') return;
    documentRequest = candidate.request();
    documentResponse = {
      url: smokeDiagnosticUrl(candidate.url()),
      status: candidate.status(),
      observedAt: new Date().toISOString(),
      bodyCompletion: 'unknown'
    };
  };
  const recordDocumentFinished = (request) => {
    if (request === documentRequest) documentResponse.bodyCompletion = 'finished';
  };
  const recordDocumentFailed = (request) => {
    if (request === documentRequest) documentResponse.bodyCompletion = 'failed';
  };
  const networkSnapshot = () => {
    const snapshot = runtimeErrors.snapshot();
    return {
      snapshotAt: snapshot.snapshotAt,
      pageErrors: snapshot.pageErrors,
      consoleErrors: snapshot.consoleErrors,
      requestFailures: snapshot.requestFailures.map((failure) => ({
        ...failure, url: smokeDiagnosticUrl(failure.url)
      })),
      responseErrors: snapshot.responseErrors.map((failure) => ({
        ...failure, url: smokeDiagnosticUrl(failure.url)
      })),
      pendingRequests: snapshot.pendingRequests
    };
  };
  page.on('response', recordDocumentResponse);
  page.on('requestfinished', recordDocumentFinished);
  page.on('requestfailed', recordDocumentFailed);
  // Discovery reads server-rendered links only. Avoid waiting for unrelated
  // plugin styles or scripts before the parser reaches those links.
  await page.route('**/*', ssrOnly);
  try {
    response = await page.goto(toAbsoluteUrl(pagePath), {
      // A plugin's deferred script can delay DOMContentLoaded after the
      // theme's document has parsed. Discovery only needs server HTML links.
      waitUntil: 'commit',
      timeout: 20_000
    });
    await page.waitForFunction(() => document.readyState !== 'loading', null, { timeout: 10_000 });
  } catch (error) {
    const message = String(error?.message || error);
    discoveryErrors.push({
      pagePath, phase: 'navigation', message,
      documentResponse, networkSnapshot: networkSnapshot()
    });
    failures.push(`sample-discovery ${pagePath}: ${message}`);
    return { href: null, status: null, candidateCount: 0, pagePath, outcome: 'discovery-failed' };
  } finally {
    await page.unroute('**/*', ssrOnly);
    page.off('response', recordDocumentResponse);
    page.off('requestfinished', recordDocumentFinished);
    page.off('requestfailed', recordDocumentFailed);
    runtimeErrors.stop();
  }
  if ((response?.status() ?? 0) >= 400) {
    if (response.status() !== 404) {
      discoveryErrors.push({
        pagePath, phase: 'http', status: response.status(),
        documentResponse, networkSnapshot: networkSnapshot()
      });
      failures.push(`sample-discovery ${pagePath}: HTTP ${response.status()}`);
    }
    return {
      href: null, status: response.status(), candidateCount: 0, pagePath,
      outcome: response.status() === 404 ? 'page-unavailable' : 'discovery-failed'
    };
  }

  // Read each selector in declaration order so a specific archive-entry link
  // wins over a generic nav link when both match the sample matcher.
  let candidateCount = 0;
  let href = null;
  for (const selector of selectors) {
    const values = await page.$$eval(selector, (elements) => (
      elements.map((element) => element.getAttribute('href')).filter(Boolean)
    ));
    candidateCount += values.length;
    if (!href) href = values.find((value) => matcher(value)) || null;
  }

  return {
    href, status: response.status(), candidateCount, pagePath,
    outcome: href ? 'found' : 'no-matching-sample'
  };
}

export function recordSampleDiscovery(sampleDiscovery, name, result) {
  const entry = {
    name,
    pagePath: result?.pagePath ?? null,
    status: result?.status ?? null,
    candidateCount: result?.candidateCount ?? 0,
    matchedHref: result?.href || null,
    outcome: result?.outcome || 'no-matching-sample'
  };
  sampleDiscovery.push(entry);
  return result?.href || null;
}

export function missingSampleReason(name, entry) {
  if (!entry) return 'sample unavailable (no discovery recorded)';
  if (entry.outcome === 'discovery-failed') return 'sample discovery failed (see discoveryErrors)';
  if (entry.outcome === 'page-unavailable') return `sample page unavailable (HTTP ${entry.status})`;
  if (entry.outcome === 'dependency-unavailable') return `sample unavailable (required ${entry.dependency})`;
  if (entry.outcome === 'no-matching-sample') {
    return `sample unavailable (${entry.pagePath} HTTP ${entry.status}, ${entry.candidateCount} candidate links)`;
  }
  return 'sample unavailable (no matching sample)';
}

export async function discoverSample(ctx, name, envKey, pagePath, selectors, matcher, env = process.env) {
  const override = (env[envKey] || '').trim();
  if (override) {
    ctx.sampleDiscovery.push({
      name, pagePath: `env:${envKey}`, status: null, candidateCount: 0,
      matchedHref: override, outcome: 'found', source: 'env'
    });
    return override;
  }
  return recordSampleDiscovery(ctx.sampleDiscovery, name, await discoverHref(ctx, pagePath, selectors, matcher));
}

export function buildDiscoveredRoutes(discovered) {
  return [
    discovered.reader
      ? {
          name: 'reader-detail',
          target: discovered.reader,
          optional: false,
          expectedAppId: 'reader',
          expectedPageMode: 'browser-reader',
          expectedWindowVariant: 'browser',
          appRootSelector: '[data-app-root="reader"]',
          appPropsSelector: 'script[data-app-props="reader"]'
        }
      : null,
    discovered.tagDetail
      ? {
          name: 'tag-detail',
          target: discovered.tagDetail,
          optional: false,
          expectedAppId: 'explorer-tags',
          expectedPageMode: 'browser-list',
          expectedWindowVariant: 'browser',
          appRootSelector: '[data-app-root="explorer-tags"]',
          appPropsSelector: 'script[data-app-props="explorer-tags"]'
        }
      : null,
    discovered.categoryDetail
      ? {
          name: 'category-detail',
          target: discovered.categoryDetail,
          optional: false,
          expectedAppId: 'explorer-categories',
          expectedPageMode: 'browser-list',
          expectedWindowVariant: 'browser',
          appRootSelector: '[data-app-root="explorer-categories"]',
          appPropsSelector: 'script[data-app-props="explorer-categories"]'
        }
      : null,
    discovered.authorDetail
      ? {
          name: 'author-detail',
          target: discovered.authorDetail,
          optional: false,
          expectedAppId: 'explorer-author',
          expectedPageMode: 'browser-list',
          expectedWindowVariant: 'browser',
          appRootSelector: '[data-app-root="explorer-author"]',
          appPropsSelector: 'script[data-app-props="explorer-author"]'
        }
      : null,
    discovered.momentDetail
      ? {
          name: 'moment-detail',
          target: discovered.momentDetail,
          optional: false,
          expectedAppId: 'moments',
          expectedPageMode: 'browser-moments',
          expectedWindowVariant: 'moments',
          appRootSelector: '[data-app-root="moments"]',
          appPropsSelector: 'script[data-app-props="moments"]'
        }
      : null,
    discovered.photosAlbums
      ? {
          name: 'photos-albums',
          target: discovered.photosAlbums,
          optional: false,
          expectedAppId: 'photos',
          expectedPageMode: 'browser-list',
          expectedWindowVariant: 'photos',
          appRootSelector: '[data-app-root="photos"]',
          appPropsSelector: 'script[data-app-props="photos"]'
        }
      : null,
    discovered.photosGroup
      ? {
          name: 'photos-group',
          target: discovered.photosGroup,
          optional: false,
          expectedAppId: 'photos',
          expectedPageMode: 'browser-list',
          expectedWindowVariant: 'photos',
          appRootSelector: '[data-app-root="photos"]',
          appPropsSelector: 'script[data-app-props="photos"]'
        }
      : null,
    discovered.photoDetail
      ? {
          name: 'photo-detail',
          target: discovered.photoDetail,
          optional: false,
          expectedAppId: 'photos',
          expectedPageMode: 'browser-list',
          expectedWindowVariant: 'photos',
          appRootSelector: '[data-app-root="photos"]',
          appPropsSelector: 'script[data-app-props="photos"]',
          extraSelectors: [
            '.photos-detail-shell',
            '.photos-detail-shell > .photos-sidebar[aria-label="图库导航"]',
            '.photos-detail-image',
            '.photos-detail-filmstrip',
            '.photos-detail-neighbor[aria-current="true"]'
          ]
        }
      : null
  ].filter(Boolean);
}
