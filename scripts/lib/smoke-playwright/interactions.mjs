import {
  rememberSmokeFailure,
  toAbsoluteUrl as defaultToAbsoluteUrl,
  withPreviewQuery as defaultWithPreviewQuery
} from './config.mjs';
import { navigate, validateRoute } from './route-checks.mjs';
import { createRuntimeErrorCollector } from './runtime-collector.mjs';

export async function waitForLinksHistoryNavigation(page, navigateHistory, expectedUrl) {
  // A popstate changes the URL before PJAX has fetched and swapped the page.
  // Starting the next history action at that point aborts the old /links XHR.
  // Not every popstate refetches (restored client state can settle without a
  // network request), so wait for a matching response when one starts, and
  // otherwise require the URL plus a non-loading frame.
  const target = new URL(expectedUrl);
  const isXhr = (request) => request.method() === 'GET' && request.resourceType() === 'xhr';
  const matchesUrl = (value) => {
    const requested = new URL(value);
    return requested.origin === target.origin && requested.pathname === target.pathname;
  };
  let observedRequest = null;
  let observedResponse = null;
  const onRequest = (request) => {
    if (isXhr(request) && matchesUrl(request.url())) {
      observedRequest = request;
      observedResponse = null;
    }
  };
  const onResponse = (response) => {
    if (observedRequest && response.request() === observedRequest) {
      observedResponse = response;
    } else if (!observedRequest && isXhr(response.request()) && matchesUrl(response.url())) {
      observedRequest = response.request();
      observedResponse = response;
    }
  };
  page.on('request', onRequest);
  page.on('response', onResponse);
  const responsePromise = page.waitForResponse((candidate) => (
    matchesUrl(candidate.url()) && isXhr(candidate.request())
  ), { timeout: 30_000 }).catch(() => null);
  const awaitObservedResponse = () => (
    observedResponse && observedResponse.request() === observedRequest
      ? Promise.resolve(observedResponse)
      : page.waitForResponse((candidate) => candidate.request() === observedRequest, { timeout: 30_000 })
  );
  try {
    await navigateHistory();
    // Wait briefly for the XHR; a popstate that restores client state never
    // starts one, so fall through to the URL/PJAX settle check instead.
    const response = await Promise.race([
      responsePromise,
      page.waitForTimeout(1_000).then(() => null)
    ]);
    let awaited = response;
    if (!awaited && observedRequest) {
      awaited = await awaitObservedResponse();
    }
    if (awaited) {
      if (!awaited.ok()) throw new Error(`友链历史导航返回 HTTP ${awaited.status()} (${expectedUrl})`);
      const completionError = await awaited.finished();
      if (completionError) throw completionError;
    }
    await page.waitForFunction((url) => {
      const frame = document.getElementById('window-frame-root');
      return window.location.href === url && frame && !frame.classList.contains('pjax-loading');
    }, expectedUrl);
    // A popstate handler can start its fetch after the settle check; finish it
    // before the caller queues the next history action.
    if (!awaited && observedRequest) {
      const late = await awaitObservedResponse();
      if (!late.ok()) throw new Error(`友链历史导航返回 HTTP ${late.status()} (${expectedUrl})`);
      const lateError = await late.finished();
      if (lateError) throw lateError;
    }
  } finally {
    page.off('request', onRequest);
    page.off('response', onResponse);
  }
}

export async function validateLinksInteractions(ctx) {
  const {
    page,
    baseUrl,
    requirePluginRoutes,
    toAbsoluteUrl = (target) => defaultToAbsoluteUrl(target, baseUrl),
    validateRouteFn = (r) => validateRoute(ctx, r)
  } = ctx;

  const route = {
    name: 'links-interactions',
    target: '/links',
    optional: !requirePluginRoutes,
    optionalFailure: 'plugin-unavailable',
    expectedAppId: 'links',
    expectedPageMode: 'browser-links',
    expectedWindowVariant: 'links',
    appRootSelector: '[data-app-root="links"]',
    appPropsSelector: 'script[data-app-props="links"]'
  };

  const runtimeErrors = createRuntimeErrorCollector(ctx);
  // This collector outlives several documents. Attribute each document's ORB
  // evidence on its own DOM before the next full navigation replaces it; the
  // last page must never vouch for a previous document.
  try {
    const baseValidation = await validateRouteFn(route);
    if (!baseValidation) return null;
    await runtimeErrors.attributeExternalImageOrbFailures();

    const firstCard = page.locator('[data-link-card]').first();
    if (await firstCard.count() < 1) {
      await runtimeErrors.attributeExternalImageOrbFailures();
      runtimeErrors.assertEmpty('友链交互');
      return { ...baseValidation, ...runtimeErrors.snapshot() };
    }

    const totalCards = await page.locator('[data-link-card]').count();
    const allLinksButton = page.locator('.links-rail-button[title="链接"]').first();
    const totalBadge = Number(await allLinksButton.locator('.links-rail-badge').innerText());
    if (totalBadge !== totalCards) {
      throw new Error(`全部友链计数不稳定: badge=${totalBadge}, cards=${totalCards}`);
    }

    const renderedDescriptions = await page.locator('.link-card-desc').allTextContents();
    if (renderedDescriptions.some((value) => /<(?:br|strong)\b/i.test(value))) {
      throw new Error('友链描述仍显示上游 HTML 标签文本');
    }

    const firstLinkName = await firstCard.getAttribute('data-link-name') || '';
    await page.locator('.links-search').fill(firstLinkName.slice(0, Math.max(1, Math.min(3, firstLinkName.length))));
    await page.waitForTimeout(250);
    const visibleCards = await page.locator('[data-link-card]:visible').count();
    if (visibleCards < 1) {
      throw new Error('搜索后未保留任何友链卡片');
    }
    await page.locator('.links-search').fill('');

    const firstGroup = page.locator('.links-group-filter option[data-links-group]').first();
    if (await firstGroup.count() > 0) {
      const groupKey = await firstGroup.getAttribute('data-group-key');
      await page.locator('.links-group-filter select').selectOption(groupKey);
      await page.waitForFunction((key) => new URL(window.location.href).searchParams.get('group') === key, groupKey);
      const groupUrl = page.url();
      if (Number(await allLinksButton.locator('.links-rail-badge').innerText()) !== totalCards) {
        throw new Error('切换分组后“全部友链”计数被错误改成筛选结果数');
      }

      await waitForLinksHistoryNavigation(page, () => page.goBack(), toAbsoluteUrl('/links'));
      await page.waitForFunction(() => !new URL(window.location.href).searchParams.has('group'));
      await runtimeErrors.attributeExternalImageOrbFailures();
      await waitForLinksHistoryNavigation(page, () => page.goForward(), groupUrl);
      await page.waitForFunction((key) => new URL(window.location.href).searchParams.get('group') === key, groupKey);
    }

    // The initial /links document is about to be replaced. Attribute its ORB
    // evidence while its own DOM is still live.
    await runtimeErrors.waitForMainFrameImages();
    await runtimeErrors.attributeExternalImageOrbFailures();
    await page.goto(toAbsoluteUrl('/links?group=__missing_group__'), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-app-root="links"]');
    await page.waitForFunction(() => !new URL(window.location.href).searchParams.has('group'));
    await runtimeErrors.waitForMainFrameImages();
    await runtimeErrors.attributeExternalImageOrbFailures();
    if (await allLinksButton.getAttribute('aria-pressed') !== 'true') {
      throw new Error('非法友链分组没有回退到“全部友链”');
    }

    const emptyGroup = page.locator('.links-group-filter option[data-links-group][data-group-count="0"]').first();
    if (await emptyGroup.count() > 0) {
      const emptyGroupKey = await emptyGroup.getAttribute('data-group-key');
      await page.locator('.links-group-filter select').selectOption(emptyGroupKey);
      await page.waitForSelector('.links-list-empty:visible');
      const emptyTitle = await page.locator('.links-list-empty:visible strong').innerText();
      if (!emptyTitle.includes('该分组暂无友链')) {
        throw new Error(`空分组提示不准确: ${emptyTitle}`);
      }
      await page.locator('.links-group-filter select').selectOption('');
    }

    await page.waitForSelector('[data-link-card]:visible');
    const firstLinkKey = await page.locator('[data-link-card]:visible').first().getAttribute('data-link-key');
    const compactWidth = await page.locator('[data-window-surface]').evaluate((element) => element.getBoundingClientRect().width);
    await page.locator('[data-link-card]:visible').first().click();
    await page.waitForFunction((key) => new URL(window.location.href).searchParams.get('link') === key, firstLinkKey);
    const detailUrl = page.url();
    await page.waitForSelector('.links-detail-pane:visible');
    await page.waitForFunction((width) => {
      const surface = document.querySelector('[data-window-surface]');
      return surface && surface.getBoundingClientRect().width > width + 200;
    }, compactWidth);
      await waitForLinksHistoryNavigation(page, () => page.goBack(), toAbsoluteUrl('/links'));
      await page.waitForFunction(() => !new URL(window.location.href).searchParams.has('link'));
      await runtimeErrors.attributeExternalImageOrbFailures();
    await page.waitForFunction((width) => {
      const surface = document.querySelector('[data-window-surface]');
      return surface && surface.getBoundingClientRect().width <= width + 2;
    }, compactWidth);
    await waitForLinksHistoryNavigation(page, () => page.goForward(), detailUrl);
    await page.waitForFunction((key) => new URL(window.location.href).searchParams.get('link') === key, firstLinkKey);
    await page.waitForSelector('.links-detail-pane:visible');
    await page.locator('.links-detail-close').click();
    await page.waitForFunction(() => !new URL(window.location.href).searchParams.has('link'));

    // The server only renders #links-comments when comments are enabled.
    // Wait for its mounted widget, list and optional editor so the board
    // reload cannot abort comment JS, requests or avatar loading mid-flight.
    // Read-only/empty boards have no editor or loading block; skip those.
    const boardCommentsTimeout = 5_500;
    const waitForMountedBoardComments = async () => {
      if (await page.locator('#view-board #links-comments').count() === 0) return;
      const widget = page.locator('#view-board comment-widget').first();
      await widget.waitFor({ state: 'attached', timeout: boardCommentsTimeout });
      // The widget paints a bare editor skeleton before its real content
      // mounts. The skeleton has no list, so the loading block is merely
      // absent and "hidden" would resolve without any list existing. Wait
      // for the list host itself before judging whether it left loading.
      const list = widget.locator('comment-list').first();
      await list.waitFor({ state: 'attached', timeout: boardCommentsTimeout });
      const loading = list.locator('loading-block').first();
      await loading.waitFor({ state: 'hidden', timeout: boardCommentsTimeout });
      // Whether an editor is expected is decided by its host, not by a
      // hydrated descendant: the host may already exist while its own
      // skeleton is still being replaced by the visible editable area.
      const editor = widget.locator('comment-editor').first();
      if (await editor.count() > 0) {
        const editable = editor.locator('[contenteditable]').first();
        await editable.waitFor({ state: 'visible', timeout: boardCommentsTimeout });
      }
    };

    const boardButton = page.locator('#nav-board');
    if (await boardButton.count() > 0) {
      await boardButton.click();
      await page.waitForFunction(() => new URL(window.location.href).searchParams.get('view') === 'board');
      await page.waitForSelector('#view-board:visible');
      await waitForMountedBoardComments();
      // The board view is about to reload a fresh document. Attribute the
      // current document before it is replaced.
      await runtimeErrors.waitForMainFrameImages();
      await runtimeErrors.attributeExternalImageOrbFailures();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#view-board:visible');
      await waitForMountedBoardComments();
      if (new URL(page.url()).searchParams.get('view') !== 'board') {
        throw new Error('留言板刷新后没有保留 view=board 深链状态');
      }
    }

    const feedApiRequests = [];
    await page.route('**/apis/api.link.halo.run/v1alpha1/linkfeeds**', async (requestRoute) => {
      const requestUrl = new URL(requestRoute.request().url());
      feedApiRequests.push(requestUrl);
      const source = requestUrl.searchParams.get('linkName') || '';
      const cursor = requestUrl.searchParams.get('beforeId') || '';
      const items = source
        ? [{
            id: 'feed-source-a',
            linkName: source,
            url: 'https://source-a.example/posts/filtered',
            title: '来源筛选动态',
            summary: '只显示当前来源。',
            author: '来源 A',
            authorUrl: 'https://source-a.example/',
            publishedAt: '2026-07-22T01:00:00Z'
          }]
        : cursor
          ? [{
              id: 'feed-3',
              linkName: 'source-c',
              url: 'https://source-c.example/posts/3',
              title: '游标续载动态',
              summary: '第二页动态。',
              author: '来源 C',
              authorUrl: 'https://source-c.example/',
              publishedAt: '2026-07-20T01:00:00Z'
            }]
          : [
              {
                id: 'feed-1',
                linkName: 'source-a',
                url: 'https://source-a.example/posts/1',
                title: '官方 RSS 动态一',
                summary: 'PluginLinks 公开 feed 第一条。',
                author: '来源 A',
                authorUrl: 'https://source-a.example/',
                publishedAt: '2026-07-22T01:00:00Z'
              },
              {
                id: 'feed-2',
                linkName: 'source-b',
                url: 'https://source-b.example/posts/2',
                title: '官方 RSS 动态二',
                summary: 'PluginLinks 公开 feed 第二条。',
                author: '来源 B',
                authorUrl: 'https://source-b.example/',
                publishedAt: '2026-07-21T01:00:00Z'
              }
            ];
      await requestRoute.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items,
          hasNext: !source && !cursor,
          nextBeforePublishedAt: !source && !cursor ? '2026-07-21T01:00:00Z' : '',
          nextBeforeId: !source && !cursor ? 'feed-2' : ''
        })
      });
    });

    const friendsButton = page.locator('.links-rail-button[aria-controls="view-friends"]').first();
    if (await friendsButton.count() < 1) {
      throw new Error('PluginLinks 2.3.0 友链页缺少朋友圈视图入口');
    }
    await friendsButton.click();
    await page.waitForFunction(() => new URL(window.location.href).searchParams.get('view') === 'friends');
    await page.waitForSelector('.links-feed-all-row:visible');
    if (feedApiRequests.length !== 0) {
      throw new Error('朋友圈来源列表不应提前请求动态正文');
    }

    await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === '/apis/api.link.halo.run/v1alpha1/linkfeeds'),
      page.locator('.links-feed-all-row').click()
    ]);
    await page.waitForFunction(() => new URL(window.location.href).searchParams.get('scope') === 'all');
    await page.waitForSelector('#view-friends:visible');

    const refreshFeedButton = page.locator('.links-detail-action[aria-label="刷新动态"]');
    await page.waitForFunction(() => {
      const button = document.querySelector('.links-detail-action[aria-label="刷新动态"]');
      return button && !button.disabled;
    });
    const beforeRefresh = feedApiRequests.length;
    await Promise.all([
      page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === '/apis/api.link.halo.run/v1alpha1/linkfeeds' && !url.searchParams.has('beforeId');
      }),
      refreshFeedButton.click()
    ]);
    await page.waitForFunction(() => document.querySelectorAll('[data-feed-item]').length >= 2);
    if (await page.locator('.links-feed-skeleton, [data-feed-list] .skeleton').count() > 0) {
      throw new Error('朋友圈切换仍渲染骨架屏');
    }

    // Fixture pagination must follow the rendered cards after refresh.
    // A prior cursor request may have been cancelled by the refresh while
    // remaining in the request log; it does not prove the third card exists.
    await page.waitForFunction(() => {
      if (document.querySelector('[data-feed-list]')?.getAttribute('aria-busy') !== 'false') return false;
      if (document.querySelectorAll('[data-feed-item]').length >= 3) return true;
      const button = document.querySelector('.links-feed-more');
      return button && !button.disabled && getComputedStyle(button).display !== 'none';
    });
    if (await page.locator('[data-feed-item]').count() < 3) {
      await page.locator('.links-feed-more').click();
    }
    await page.waitForFunction(() => document.querySelectorAll('[data-feed-item]').length === 3);
    if (!feedApiRequests.slice(beforeRefresh).some((requestUrl) => requestUrl.searchParams.get('beforePublishedAt')
      && requestUrl.searchParams.get('beforeId') === 'feed-2')) {
      throw new Error('朋友圈继续加载没有携带完整游标');
    }

    const sourceFilterButton = page.locator('[data-feed-item][data-feed-link-name="source-a"] .links-feed-source-action').first();
    await Promise.all([
      page.waitForResponse((response) => {
        const responseUrl = new URL(response.url());
        return responseUrl.pathname === '/apis/api.link.halo.run/v1alpha1/linkfeeds'
          && responseUrl.searchParams.get('linkName') === 'source-a';
      }),
      sourceFilterButton.click()
    ]);
    await page.waitForFunction(() => new URL(window.location.href).searchParams.get('linkName') === 'source-a');
    await page.waitForFunction(() => document.querySelectorAll('[data-feed-item]').length === 1);
    const sourceRequest = feedApiRequests.find((requestUrl) => requestUrl.searchParams.get('linkName') === 'source-a');
    if (!sourceRequest || sourceRequest.searchParams.has('groupName')) {
      throw new Error('朋友圈来源筛选错误地同时发送 linkName 与 groupName');
    }

    const submitButton = page.locator('.links-list-add').first();
    if (await submitButton.count() > 0) {
      const metadataPath = '/__link-metadata-smoke';
      const metadataUrl = toAbsoluteUrl(metadataPath);
      await page.route('**/apis/uc.api.halo.run/v1alpha1/users/-', async (requestRoute) => {
        await requestRoute.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ metadata: { name: 'anonymousUser' }, spec: { displayName: 'Anonymous' } })
        });
      });
      await page.route('**/__link-metadata-smoke*', async (routeHandler) => {
        const url = new URL(routeHandler.request().url());
        if (url.pathname.endsWith('.svg')) {
          await routeHandler.fulfill({
            status: 200,
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="#2563eb"/></svg>'
          });
          return;
        }
        if (url.pathname.endsWith('.json')) {
          await routeHandler.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
          return;
        }
        await routeHandler.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: `<!doctype html><html><head>
              <title>友链识别测试站</title>
              <meta name="description" content="纯前端识别&lt;strong&gt;测试&lt;/strong&gt;">
              <meta name="generator" content="Halo 2.25">
              <link rel="icon" href="${metadataPath}-logo.svg">
              <link rel="alternate" type="application/rss+xml" href="${metadataPath}-rss.xml">
            </head><body></body></html>`
        });
      });

      await submitButton.click();
      await page.waitForFunction(() => new URL(window.location.href).searchParams.get('view') === 'apply');
      await page.waitForSelector('#view-apply:visible');
      await page.locator('[data-link-meta-input]').fill(metadataUrl);
      await page.locator('[data-link-meta-action="autofill"]').click();
      await page.waitForFunction(() => document.querySelector('[data-link-field="displayName"]')?.value === '友链识别测试站');
      const metadataValues = await page.evaluate(() => ({
        description: document.querySelector('[data-link-field="description"]')?.value || '',
        logo: document.querySelector('[data-link-field="logo"]')?.value || '',
        rssUrl: document.querySelector('[data-link-field="rssUrl"]')?.value || '',
        platform: document.querySelector('.links-preview-platform')?.textContent || '',
        result: document.querySelector('.links-submit-result')?.textContent || ''
      }));
      if (metadataValues.description !== '纯前端识别 测试') {
        throw new Error(`友链描述识别或清理异常: ${metadataValues.description}`);
      }
      if (!metadataValues.logo.endsWith(`${metadataPath}-logo.svg`)
        || !metadataValues.rssUrl.endsWith(`${metadataPath}-rss.xml`)
        || !metadataValues.platform.includes('Halo')
        || metadataValues.result.trim() !== '') {
        throw new Error(`友链 Logo/RSS/平台识别异常: ${JSON.stringify(metadataValues)}`);
      }

      await page.locator('[data-link-meta-input]').fill(toAbsoluteUrl(`${metadataPath}.json`));
      await page.locator('[data-link-meta-action="autofill"]').click();
      await page.waitForFunction(() => document.querySelector('.links-submit-result')?.textContent?.includes('网址已保留'));
      if (await page.locator('[data-link-field="description"]').inputValue() !== '') {
        throw new Error('识别新网址失败后仍残留上一站点的描述');
      }
      await page.locator('.links-detail-close').click();
      await page.waitForFunction(() => !new URL(window.location.href).searchParams.has('view'));
      await page.unroute('**/apis/uc.api.halo.run/v1alpha1/users/-');
      await page.unroute('**/__link-metadata-smoke*');
      await page.waitForTimeout(150);
    }

    await page.unroute('**/apis/api.link.halo.run/v1alpha1/linkfeeds**');

    await runtimeErrors.attributeExternalImageOrbFailures();
    runtimeErrors.assertEmpty('友链交互');
    return { ...baseValidation, ...runtimeErrors.snapshot() };
  } catch (error) {
    rememberSmokeFailure(error, runtimeErrors.snapshot());
    throw error;
  } finally {
    runtimeErrors.stop();
  }
}

export async function validateBangumiInvalidPage(ctx) {
  const {
    context,
    baseUrl,
    previewTheme,
    requirePluginRoutes,
    skipped = [],
    withPreviewQuery = (target) => defaultWithPreviewQuery(target, baseUrl, previewTheme)
  } = ctx;

  const baseResponse = await context.request.get(withPreviewQuery('/bangumis'), {
    failOnStatusCode: false
  });
  if (baseResponse.status() === 404) {
    if (requirePluginRoutes) {
      throw new Error('Bangumi 已进入严格插件清单，但 /bangumis 返回 404');
    }
    skipped.push('bangumis-invalid-page: plugin unavailable');
    return null;
  }

  const invalidPath = '/bangumis/page/not-a-number';
  const invalidResponse = await context.request.get(withPreviewQuery(invalidPath), {
    failOnStatusCode: false,
    maxRedirects: 0
  });
  if (invalidResponse.status() !== 404) {
    throw new Error(`Bangumi 1.5.1 非法页码应返回 404，实际 ${invalidResponse.status()}`);
  }

  return {
    status: invalidResponse.status(),
    expectedStatus: 404
  };
}

export function assertSearchState(state) {
  if (state.modalCount !== 1) {
    throw new Error(`搜索打开后应有一个 search-modal，实际 ${state.modalCount}`);
  }
  if (!state.styleInjected) {
    throw new Error('搜索 Shadow DOM 缺少主题样式注入');
  }
  if (!state.inputVisible) {
    throw new Error('搜索组件已创建，但 Shadow DOM 输入框不可见');
  }
}

export async function validateSearchInteraction(ctx) {
  const {
    page,
    requirePluginRoutes,
    skipped = [],
    navigateFn = (r) => navigate(ctx, r)
  } = ctx;

  const runtimeErrors = createRuntimeErrorCollector(ctx);
  let observedStatus = null;
  try {
    const nav = await navigateFn({
      name: 'search-interaction',
      target: '/',
      optional: false
    });
    observedStatus = nav.status;
    if (nav.status >= 400) throw new Error(`HTTP ${nav.status}`);

    const button = page.locator('.menubar-search-btn').first();
    if (await button.count() < 1) {
      await runtimeErrors.attributeExternalImageOrbFailures();
      runtimeErrors.assertEmpty('搜索交互');
      if (requirePluginRoutes) {
        throw new Error('PluginSearchWidget 已进入严格插件清单，但首页缺少搜索入口');
      }
      skipped.push('search-interaction: PluginSearchWidget unavailable or disabled');
      return null;
    }

    await button.click();
    await page.waitForSelector('search-modal', { state: 'attached', timeout: 5_000 });
    await page.waitForFunction(() => {
      const findInput = (root) => {
        if (!root?.querySelectorAll) return null;
        for (const element of root.querySelectorAll('*')) {
          if (element.matches?.('input')) return element;
          const nested = findInput(element.shadowRoot);
          if (nested) return nested;
        }
        return null;
      };
      const input = findInput(document.querySelector('search-modal')?.shadowRoot);
      if (!input) return false;
      const rect = input.getBoundingClientRect();
      const style = getComputedStyle(input);
      return rect.width > 0 && rect.height > 0
        && style.display !== 'none'
        && style.visibility !== 'hidden';
    }, null, { timeout: 5_000 });
    await page.waitForTimeout(200);

    const firstState = await page.evaluate(() => ({
      modalCount: document.querySelectorAll('search-modal').length,
      styleInjected: Array.from(document.querySelectorAll('search-modal'))
        .some((modal) => Boolean(modal.shadowRoot?.getElementById('mac-search-style'))),
      inputVisible: Array.from(document.querySelectorAll('search-modal')).some((modal) => {
        const findInput = (root) => {
          if (!root?.querySelectorAll) return null;
          for (const element of root.querySelectorAll('*')) {
            if (element.matches?.('input')) return element;
            const nested = findInput(element.shadowRoot);
            if (nested) return nested;
          }
          return null;
        };
        const input = findInput(modal.shadowRoot);
        if (!input) return false;
        const rect = input.getBoundingClientRect();
        const style = getComputedStyle(input);
        return rect.width > 0 && rect.height > 0
          && style.display !== 'none'
          && style.visibility !== 'hidden';
      })
    }));
    assertSearchState(firstState);

    await button.click();
    await page.waitForTimeout(100);
    const modalCount = await page.locator('search-modal').count();
    if (modalCount !== 1) {
      throw new Error(`重复打开搜索不得产生多个 search-modal，实际 ${modalCount}`);
    }
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(100);

    await runtimeErrors.attributeExternalImageOrbFailures();
    runtimeErrors.assertEmpty('搜索交互');
    return {
      status: nav.status,
      modalCount,
      styleInjected: firstState.styleInjected,
      inputVisible: firstState.inputVisible,
      ...runtimeErrors.snapshot()
    };
  } catch (error) {
    rememberSmokeFailure(error, { ...runtimeErrors.snapshot(), status: observedStatus });
    throw error;
  } finally {
    runtimeErrors.stop();
  }
}
