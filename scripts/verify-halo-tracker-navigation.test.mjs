import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright';

async function buildBundle(entryPoint, globalName, footerJs = '') {
  return (await build({
    entryPoints: [entryPoint],
    bundle: true,
    write: false,
    format: 'iife',
    globalName,
    ...(footerJs ? { footer: { js: footerJs } } : {}),
  })).outputFiles[0].text;
}

function pageHtml({ title, path, trackerAttr = '', extraHead = '', mode = 'browser-reader', app = 'reader', variant = 'browser' }) {
  const trackerScript = trackerAttr
    ? `<script async defer src="/halo-tracker.js" ${trackerAttr}></script>`
    : '';
  return `<!doctype html><html><head><title>${title}</title>${extraHead}${trackerScript}<script defer src="/nav.js"></script></head>`
    + `<body data-app-id="${app}" data-page-mode="${mode}" data-window-variant="${variant}">`
    + `<main id="window-frame-root"><section data-window-content-root data-route="${path}"></section></main></body></html>`;
}

test('Swup navigation reports home -> post-a -> post-b -> home accurately without misattribution', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  const nav = await buildBundle('src/core/navigation/index.ts', 'navigation', 'navigation.initNavigation();');
  const origin = 'https://theme.test';
  const counterPayloads = [];

  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (req.method() === 'POST' && url.pathname === '/apis/api.halo.run/v1alpha1/trackers/counter') {
      counterPayloads.push(JSON.parse(req.postData() || '{}'));
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    if (url.pathname === '/nav.js') return route.fulfill({ contentType: 'text/javascript', body: nav });
    if (url.pathname === '/halo-tracker.js') return route.fulfill({ contentType: 'text/javascript', body: '/* noop */' });
    if (url.pathname === '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: pageHtml({ title: 'Home', path: '/', mode: 'browser-home', app: 'home', variant: 'none' }),
      });
    }
    if (url.pathname === '/archives/post-a') {
      return route.fulfill({
        contentType: 'text/html',
        body: pageHtml({
          title: 'Post A',
          path: '/archives/post-a',
          trackerAttr: 'data-group="content.halo.run" data-plural="posts" data-name="post-a"',
        }),
      });
    }
    if (url.pathname === '/archives/post-b') {
      return route.fulfill({
        contentType: 'text/html',
        body: pageHtml({
          title: 'Post B',
          path: '/archives/post-b',
          trackerAttr: 'data-group="content.halo.run" data-plural="posts" data-name="post-b"',
        }),
      });
    }
    return route.abort();
  });

  // 1. Cold load on Home: 0 counter requests
  await page.goto(origin + '/');
  assert.equal(counterPayloads.length, 0, 'home page without tracker script must not report');

  // 2. Home -> Post A
  await page.evaluate(() => { void window.__SKY_NAVIGATE__('/archives/post-a'); });
  await page.waitForFunction(() => document.querySelector('[data-route]')?.dataset.route === '/archives/post-a'
    && !document.documentElement.hasAttribute('data-swup-busy'));
  assert.equal(counterPayloads.length, 1);
  assert.equal(counterPayloads[0].group, 'content.halo.run');
  assert.equal(counterPayloads[0].plural, 'posts');
  assert.equal(counterPayloads[0].name, 'post-a');
  assert.equal(counterPayloads[0].url, '/archives/post-a');
  assert.equal(counterPayloads[0].referrer, '/');

  // 3. Post A -> Post B (must only report post-b, never post-a)
  await page.evaluate(() => { void window.__SKY_NAVIGATE__('/archives/post-b'); });
  await page.waitForFunction(() => document.querySelector('[data-route]')?.dataset.route === '/archives/post-b'
    && !document.documentElement.hasAttribute('data-swup-busy'));
  assert.equal(counterPayloads.length, 2);
  assert.equal(counterPayloads[1].name, 'post-b');
  assert.equal(counterPayloads[1].url, '/archives/post-b');
  assert.equal(counterPayloads[1].referrer, '/archives/post-a');

  // 4. Post B -> Home (0 new requests)
  await page.evaluate(() => { void window.__SKY_NAVIGATE__('/'); });
  await page.waitForFunction(() => document.querySelector('[data-route]')?.dataset.route === '/'
    && !document.documentElement.hasAttribute('data-swup-busy'));
  assert.equal(counterPayloads.length, 2, 'navigating back to home must not fire tracker counter');
});

test('cold-start disarms existing /halo-tracker.js history hijack without double counting', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  const nav = await buildBundle('src/core/navigation/index.ts', 'navigation', 'navigation.initNavigation();');
  const origin = 'https://theme.test';
  const counterPayloads = [];

  // Simulated native /halo-tracker.js that runs BEFORE nav.js, reports post-a once, and hijacks history.pushState
  const nativeTrackerSim = `
    <script>
      (() => {
        window.haloTracker = { track() {} };
        const sendA = () => fetch('/apis/api.halo.run/v1alpha1/trackers/counter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ group: 'content.halo.run', plural: 'posts', name: 'post-a', source: 'native-hijack' })
        });
        sendA();
        const origPush = History.prototype.pushState;
        const origReplace = History.prototype.replaceState;
        window.history.pushState = function(...args) { sendA(); return origPush.apply(this, args); };
        window.history.replaceState = function(...args) { sendA(); return origReplace.apply(this, args); };
      })();
    </script>
  `;

  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (req.method() === 'POST' && url.pathname === '/apis/api.halo.run/v1alpha1/trackers/counter') {
      counterPayloads.push(JSON.parse(req.postData() || '{}'));
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    if (url.pathname === '/nav.js') return route.fulfill({ contentType: 'text/javascript', body: nav });
    if (url.pathname === '/halo-tracker.js') return route.fulfill({ contentType: 'text/javascript', body: '/* noop */' });
    if (url.pathname === '/archives/post-a') {
      return route.fulfill({
        contentType: 'text/html',
        body: pageHtml({
          title: 'Post A',
          path: '/archives/post-a',
          extraHead: nativeTrackerSim,
          trackerAttr: 'data-group="content.halo.run" data-plural="posts" data-name="post-a"',
        }),
      });
    }
    if (url.pathname === '/archives/post-b') {
      return route.fulfill({
        contentType: 'text/html',
        body: pageHtml({
          title: 'Post B',
          path: '/archives/post-b',
          trackerAttr: 'data-group="content.halo.run" data-plural="posts" data-name="post-b"',
        }),
      });
    }
    return route.abort();
  });

  await page.goto(origin + '/archives/post-a');
  const hasOwnHistoryMethods = await page.evaluate(() => ({
    pushState: Object.prototype.hasOwnProperty.call(window.history, 'pushState'),
    replaceState: Object.prototype.hasOwnProperty.call(window.history, 'replaceState'),
  }));
  assert.deepEqual(hasOwnHistoryMethods, { pushState: false, replaceState: false }, 'hijacked own history methods must be deleted');
  assert.equal(counterPayloads.length, 1, 'must not duplicate initial count when window.haloTracker already ran');
  assert.equal(counterPayloads[0].name, 'post-a');

  // Navigate to post-b: must only report post-b, never trigger post-a hijack
  await page.evaluate(() => { void window.__SKY_NAVIGATE__('/archives/post-b'); });
  await page.waitForFunction(() => document.querySelector('[data-route]')?.dataset.route === '/archives/post-b'
    && !document.documentElement.hasAttribute('data-swup-busy'));
  assert.equal(counterPayloads.length, 2);
  assert.equal(counterPayloads[1].name, 'post-b');
});

test('cold-start before /halo-tracker.js disables auto-track and sends single initial counter', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  const nav = await buildBundle('src/core/navigation/index.ts', 'navigation', 'navigation.initNavigation();');
  const origin = 'https://theme.test';
  const counterPayloads = [];

  let releaseTracker;
  const trackerReady = new Promise((resolve) => { releaseTracker = resolve; });

  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (req.method() === 'POST' && url.pathname === '/apis/api.halo.run/v1alpha1/trackers/counter') {
      counterPayloads.push(JSON.parse(req.postData() || '{}'));
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    if (url.pathname === '/nav.js') return route.fulfill({ contentType: 'text/javascript', body: nav });
    if (url.pathname === '/halo-tracker.js') {
      await trackerReady;
      // Delayed native script checks data-auto-track="false" just like Halo's halo-tracker.js
      return route.fulfill({
        contentType: 'text/javascript',
        body: `
          (() => {
            const s = document.querySelector('script[src*="/halo-tracker.js"]');
            window.haloTracker = {};
            if (s && s.getAttribute('data-auto-track') !== 'false') {
              fetch('/apis/api.halo.run/v1alpha1/trackers/counter', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: 'duplicate-from-late-native' })
              });
            }
          })();
        `,
      });
    }
    return route.fulfill({
      contentType: 'text/html',
      body: pageHtml({
        title: 'Post A',
        path: '/archives/post-a',
        trackerAttr: 'data-group="content.halo.run" data-plural="posts" data-name="post-a"',
      }),
    });
  });

  await page.goto(origin + '/archives/post-a', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.__SKY_NAVIGATE__ === 'function');
  releaseTracker();
  await page.waitForFunction(() => Boolean(window.haloTracker));
  const autoTrackAttr = await page.evaluate(() =>
    document.querySelector('script[src*="/halo-tracker.js"]')?.getAttribute('data-auto-track')
  );
  assert.equal(autoTrackAttr, 'false');
  assert.equal(counterPayloads.length, 1);
  assert.equal(counterPayloads[0].name, 'post-a');
});

test('halo-tracker guards respect disabled storage, auto-track=false, DNT, domains, and hostUrl', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  const trackerBundle = await buildBundle('src/core/navigation/halo-tracker.ts', 'haloTrackerBridge');
  await page.addScriptTag({ content: trackerBundle });

  const results = await page.evaluate(() => {
    const calls = [];
    const fakeFetch = (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return Promise.resolve({ ok: true });
    };

    const makeDoc = (attrs) => {
      const doc = document.implementation.createHTMLDocument('T');
      if (attrs !== null) {
        const s = doc.createElement('script');
        s.setAttribute('src', '/halo-tracker.js');
        for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
        doc.head.appendChild(s);
      }
      return doc;
    };

    const makeWin = ({ disabled = null, dnt = null, hostname = 'blog.example.com' } = {}) => ({
      location: { hostname, pathname: '/archives/p1', search: '' },
      navigator: { language: 'zh-CN', doNotTrack: dnt },
      screen: { width: 1440, height: 900 },
      localStorage: { getItem: (k) => (k === 'haloTracker.disabled' ? disabled : null) },
      fetch: fakeFetch,
    });

    // Missing plural/name -> null
    const missingConfig = window.haloTrackerBridge.readHaloTrackerConfig(makeDoc({ 'data-group': 'content.halo.run' }));

    // data-auto-track="false" -> blocked
    const autoFalseCfg = window.haloTrackerBridge.readHaloTrackerConfig(makeDoc({
      'data-group': 'content.halo.run', 'data-plural': 'posts', 'data-name': 'p1', 'data-auto-track': 'false'
    }));
    const autoFalseSent = window.haloTrackerBridge.sendHaloTrackerCounter(autoFalseCfg, { win: makeWin() });

    // localStorage haloTracker.disabled=1 -> blocked
    const normalCfg = window.haloTrackerBridge.readHaloTrackerConfig(makeDoc({
      'data-group': 'content.halo.run', 'data-plural': 'posts', 'data-name': 'p1',
      'data-do-not-track': 'true', 'data-domains': 'blog.example.com, alt.example.com',
      'data-host-url': 'https://stats.example.com/'
    }));
    const disabledSent = window.haloTrackerBridge.sendHaloTrackerCounter(normalCfg, { win: makeWin({ disabled: '1' }) });

    // DNT=1 with data-do-not-track="true" -> blocked
    const dntSent = window.haloTrackerBridge.sendHaloTrackerCounter(normalCfg, { win: makeWin({ dnt: '1' }) });

    // Domain mismatch -> blocked
    const domainMismatchSent = window.haloTrackerBridge.sendHaloTrackerCounter(normalCfg, { win: makeWin({ hostname: 'other.test' }) });

    // Allowed -> sent to hostUrl
    const allowedSent = window.haloTrackerBridge.sendHaloTrackerCounter(normalCfg, {
      win: makeWin({ hostname: 'blog.example.com' }),
      referrer: '/',
    });

    return { missingConfig, autoFalseSent, disabledSent, dntSent, domainMismatchSent, allowedSent, calls };
  });

  assert.equal(results.missingConfig, null);
  assert.equal(results.autoFalseSent, false);
  assert.equal(results.disabledSent, false);
  assert.equal(results.dntSent, false);
  assert.equal(results.domainMismatchSent, false);
  assert.equal(results.allowedSent, true);
  assert.equal(results.calls.length, 1);
  assert.equal(results.calls[0].url, 'https://stats.example.com/apis/api.halo.run/v1alpha1/trackers/counter');
  assert.deepEqual(results.calls[0].body, {
    group: 'content.halo.run',
    plural: 'posts',
    name: 'p1',
    hostname: 'blog.example.com',
    screen: '1440x900',
    language: 'zh-CN',
    url: '/archives/p1',
    referrer: '/',
  });
});
