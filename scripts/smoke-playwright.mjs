import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { readLiveBuildContext } from './lib/live-build-context.mjs';
import {
  buildStaticRoutes,
  captureFailure,
  createSmokeConfig,
  realChromeUserAgent,
  smokeFailureResult,
  toPathname,
  verifyServedAssetRevision,
  writeReport
} from './lib/smoke-playwright/config.mjs';
import {
  validateBangumiInvalidPage,
  validateLinksInteractions,
  validateSearchInteraction
} from './lib/smoke-playwright/interactions.mjs';
import {
  buildDiscoveredRoutes,
  discoverHref,
  discoverSample,
  missingSampleReason,
  recordSampleDiscovery,
  validateRoute
} from './lib/smoke-playwright/route-checks.mjs';

export async function recordCaseFailure(ctx, name, target, error) {
  const { page, outputDir, routeResults, failures, captureFailureFn = (p, n) => captureFailure(p, n, outputDir) } = ctx;
  const result = smokeFailureResult(name, target, error, null);
  routeResults.push(result);
  const failureIndex = failures.push(`${name}: ${result.error.message}`) - 1;
  try {
    result.screenshot = await captureFailureFn(page, name);
    failures[failureIndex] += ` [${result.screenshot}]`;
  } catch (screenshotError) {
    result.screenshotError = String(screenshotError?.message || screenshotError);
  }
}

async function main() {
  const config = createSmokeConfig();
  const { baseUrl, previewTheme, requirePluginRoutes, outputDir } = config;

  if (!baseUrl) {
    if (requirePluginRoutes) {
      throw new Error('严格插件 smoke 缺少 SMOKE_BASE_URL');
    }
    console.log('跳过 Playwright smoke：未设置 SMOKE_BASE_URL');
    process.exit(0);
  }

  const assetRevision = await verifyServedAssetRevision(config);
  const buildContext = await readLiveBuildContext(baseUrl, { previewTheme });
  const expectedRuntimeErrors = [];
  console.log(`Assets revision 已对齐: ${assetRevision.version}/${assetRevision.revision}`);

  const routes = buildStaticRoutes(requirePluginRoutes);

  const browser = await chromium.launch({ headless: true });
  let context, page, cdp;
  try {
    context = await browser.newContext({
      viewport: { width: 1440, height: 960 },
      // The Douban image proxy blocks HeadlessChrome while serving a valid JPEG
      // to ordinary Chrome. Keep the engine headless but use a real-user UA.
      userAgent: realChromeUserAgent(browser)
    });
    if (previewTheme) {
      const baseOrigin = new URL(baseUrl).origin;
      await context.route(
        (u) => u.origin === baseOrigin && !u.searchParams.has('preview-theme')
          && !/^\/(?:themes|plugins|upload|apis|music)(?:\/|$)/.test(u.pathname),
        async (route) => {
          const u = new URL(route.request().url());
          u.searchParams.set('preview-theme', previewTheme);
          await route.continue({ url: u.toString() });
        }
      );
    }
    page = await context.newPage();
    cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

    const failures = [];
    const skipped = [];
    const discovered = {};
    const discoveryErrors = [];
    const sampleDiscovery = [];
    const routeResults = [];

    const ctx = {
      ...config,
      context,
      page,
      cdp,
      expectedRuntimeErrors,
      failures,
      skipped,
      discoveryErrors,
      sampleDiscovery,
      routeResults
    };

    for (const route of routes) {
      try {
        routeResults.push({ name: route.name, target: route.target, ...(await validateRoute(ctx, route)) });
      } catch (error) {
        await recordCaseFailure(ctx, route.name, route.target, error);
      }
    }

    discovered.reader = await discoverSample(
      ctx, 'reader-detail', 'SMOKE_READER_PATH', '/archives',
      ['a.archive-entry[href]', 'a[href]'],
      (href) => {
        const normalized = toPathname(href, baseUrl);
        if (!normalized.startsWith('/archives/') || normalized === '/archives/') return false;
        if (normalized.startsWith('/archives/page/')) return false;
        // Archive timeline links (/archives/2026, /archives/2026/02) render the
        // archives list, not the reader app. Select an actual post path instead.
        const rest = normalized.slice('/archives/'.length).replace(/\/$/, '');
        const [first] = rest.split('/');
        return Boolean(first) && !/^\d+$/.test(first);
      }
    );

    discovered.tagDetail = await discoverSample(
      ctx, 'tag-detail', 'SMOKE_TAG_DETAIL_PATH', '/tags', ['a[href]'],
      (href) => {
        const normalized = toPathname(href, baseUrl);
        return normalized.startsWith('/tags/') && normalized !== '/tags/';
      }
    );

    discovered.categoryDetail = await discoverSample(
      ctx, 'category-detail', 'SMOKE_CATEGORY_DETAIL_PATH', '/categories', ['a[href]'],
      (href) => {
        const normalized = toPathname(href, baseUrl);
        return normalized.startsWith('/categories/') && normalized !== '/categories/';
      }
    );

    const authorOverride = (process.env.SMOKE_AUTHOR_PATH || '').trim();
    if (authorOverride) {
      discovered.authorDetail = authorOverride;
      sampleDiscovery.push({
        name: 'author-detail', pagePath: 'env:SMOKE_AUTHOR_PATH', status: null,
        candidateCount: 0, matchedHref: authorOverride, outcome: 'found', source: 'env'
      });
    } else if (discovered.reader) {
      discovered.authorDetail = recordSampleDiscovery(
        sampleDiscovery,
        'author-detail',
        await discoverHref(ctx, discovered.reader, ['a[href]'], (href) => {
          const normalized = toPathname(href, baseUrl);
          return normalized.startsWith('/authors/') && normalized !== '/authors/';
        })
      );
    } else {
      sampleDiscovery.push({
        name: 'author-detail', pagePath: null, status: null, candidateCount: 0,
        matchedHref: null, outcome: 'dependency-unavailable', dependency: 'reader-detail'
      });
    }

    discovered.momentDetail = await discoverSample(
      ctx, 'moment-detail', 'SMOKE_MOMENT_DETAIL_PATH', '/moments', ['a[href]'],
      (href) => {
        const normalized = toPathname(href, baseUrl);
        return normalized.startsWith('/moments/') && normalized !== '/moments/';
      }
    );

    discovered.photosAlbums = await discoverSample(
      ctx, 'photos-albums', '', '/photos', ['a[href]'],
      (href) => toPathname(href, baseUrl).includes('/photos?view=albums')
    );
    discovered.photosGroup = await discoverSample(
      ctx, 'photos-group', '', '/photos', ['a[href]'],
      (href) => toPathname(href, baseUrl).startsWith('/photos?group=')
    );
    discovered.photoDetail = await discoverSample(
      ctx, 'photo-detail', 'SMOKE_PHOTO_DETAIL_PATH', '/photos', ['a[data-photo-name][href]'],
      (href) => {
        const normalized = toPathname(href, baseUrl);
        return normalized.startsWith('/photos/') && normalized !== '/photos/';
      }
    );

    for (const [name, target] of Object.entries({
      'reader-detail': discovered.reader,
      'tag-detail': discovered.tagDetail,
      'category-detail': discovered.categoryDetail,
      'author-detail': discovered.authorDetail,
      'moment-detail': discovered.momentDetail,
      'photos-albums': discovered.photosAlbums,
      'photos-group': discovered.photosGroup,
      'photo-detail': discovered.photoDetail
    })) {
      if (!target) {
        skipped.push(`${name}: ${missingSampleReason(name, sampleDiscovery.find((entry) => entry.name === name))}`);
      }
    }

    const discoveredRoutes = buildDiscoveredRoutes(discovered);

    for (const route of discoveredRoutes) {
      try {
        routeResults.push({ name: route.name, target: route.target, ...(await validateRoute(ctx, route)) });
      } catch (error) {
        await recordCaseFailure(ctx, route.name, route.target, error);
      }
    }

    try {
      const interactionResult = await validateLinksInteractions(ctx);
      if (interactionResult) {
        routeResults.push({ name: 'links-interactions', target: '/links', ...interactionResult });
      }
    } catch (error) {
      await recordCaseFailure(ctx, 'links-interactions', '/links', error);
    }

    try {
      const invalidPageResult = await validateBangumiInvalidPage(ctx);
      if (invalidPageResult) {
        routeResults.push({
          name: 'bangumis-invalid-page',
          target: '/bangumis/page/not-a-number',
          ...invalidPageResult
        });
      }
    } catch (error) {
      await recordCaseFailure(ctx, 'bangumis-invalid-page', '/bangumis/page/not-a-number', error);
    }

    try {
      const searchResult = await validateSearchInteraction(ctx);
      if (searchResult) {
        routeResults.push({ name: 'search-interaction', target: '/', ...searchResult });
      }
    } catch (error) {
      await recordCaseFailure(ctx, 'search-interaction', '/', error);
    }

    const reportFile = await writeReport({
      baseUrl,
      cacheDisabled: true,
      assetRevision,
      buildContext,
      expectedRuntimeErrors,
      skipped,
      discovered,
      discoveryErrors,
      sampleDiscovery,
      routes: routeResults,
      failures
    }, outputDir);

    if (skipped.length) {
      console.log(`可选路由跳过: ${skipped.join(', ')}`);
    }

    if (failures.length) {
      console.error('\nPlaywright smoke 失败:\n');
      failures.forEach((failure) => console.error(`- ${failure}`));
      console.error(`\n详细报告: ${reportFile}`);
      process.exitCode = 1;
      return;
    }

    console.log(`Playwright smoke 通过\n详细报告: ${reportFile}`);
    process.exitCode = 0;
  } finally {
    await Promise.allSettled([
      cdp?.detach(), page?.close(), context?.close(), browser.close()
    ]);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
