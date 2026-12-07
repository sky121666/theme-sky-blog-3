function normalizeAssetRoute(url, expectedPattern, label) {
  const value = String(url || '');
  const marker = '/assets/';
  const offset = value.indexOf(marker);
  if (offset < 0 || !expectedPattern.test(value.slice(offset))) {
    throw new Error(`Unexpected build asset for ${label}: ${value}`);
  }
  return value.slice(offset);
}
function escapeInlineJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
export function renderBuildScripts(manifest) {
  const { version, revision, query } = manifest?.__meta || {};
  const expected = version && revision ? new URLSearchParams({ v: version, r: revision }).toString() : '';
  if (!expected || query !== expected) {
    throw new Error('Build scripts identity mismatch');
  }
  const escapedQuery = expected.replaceAll('&', '&amp;');
  const shellJs = manifest['shell-core']?.js;
  if (!Array.isArray(shellJs) || shellJs.length !== 1) {
    throw new Error('Missing build JS: shell-core');
  }
  const shellRoute = normalizeAssetRoute(shellJs[0], /^\/assets\/js\/shell-core\/index\.js$/, 'shell-core');
  const entries = {};
  for (const [id, record] of Object.entries(manifest)) {
    if (id === '__meta')
      continue;
    entries[id] = {
      js: Array.isArray(record?.js) ? record.js : [],
      css: Array.isArray(record?.css) ? record.css : []
    };
  }
  const pageApps = Object.keys(manifest)
    .filter((id) => id !== '__meta' && id !== 'shell-core' && !id.startsWith('lazy-'))
    .sort();
  const preloadLines = [
    `  <link rel="modulepreload" data-shell-core-preload th:href="@{'${shellRoute}?${escapedQuery}'}" />`,
    ...pageApps.map((appId) => {
      const js = manifest[appId]?.js;
      if (!Array.isArray(js) || js.length !== 1) {
        throw new Error(`Missing build JS: ${appId}`);
      }
      const route = normalizeAssetRoute(js[0], /^\/assets\/js\/apps\/[a-z0-9/-]+\.js$/, appId);
      return `  <link th:if="\${pageApp == '${appId}'}" rel="modulepreload" data-initial-app-script data-app-script="${appId}" th:href="@{'${route}?${escapedQuery}'}" />`;
    })
  ];
  const embeddedManifest = escapeInlineJson(manifest);
  const embeddedEntries = escapeInlineJson(entries);
  const inlineBootstrap = `  <script>
    (() => {
      const moduleDeadlineMs = 15000;
      const manifest = Object.freeze(${embeddedManifest});
      const identity = Object.freeze({
        version: ${JSON.stringify(version)},
        revision: ${JSON.stringify(revision)},
        query: ${JSON.stringify(expected)},
        source: 'build',
        entries: Object.freeze(${embeddedEntries})
      });
      window.__THEME_ASSET_MANIFEST__ = manifest;
      window.__THEME_ASSET_IDENTITY__ = identity;
      window.__THEME_BOOTSTRAP_CANCELLED__ = false;

      const shellPreload = document.querySelector('link[data-shell-core-preload]');
      const initialAppLink = document.querySelector('link[data-initial-app-script]');
      const shellUrl = shellPreload?.getAttribute('href') || '${shellRoute}?${expected}';
      const initialAppUrl = initialAppLink?.getAttribute('href') || '';

      const waitForDocument = () => {
        if (document.readyState !== 'loading') return Promise.resolve();
        return new Promise((resolve, reject) => {
          let timeoutId;
          let settled = false;
          const finish = (error) => {
            if (settled) return;
            settled = true;
            clearTimeout(timeoutId);
            document.removeEventListener('DOMContentLoaded', onReady);
            document.removeEventListener('readystatechange', onReady);
            if (error) reject(error);
            else resolve();
          };
          const onReady = () => {
            if (document.readyState !== 'loading') finish();
          };
          document.addEventListener('DOMContentLoaded', onReady, { once: true });
          document.addEventListener('readystatechange', onReady);
          timeoutId = setTimeout(() => finish(new Error('Theme document parsing timed out')), moduleDeadlineMs);
          onReady();
        });
      };

      const importWithDeadline = async (url, label) => {
        let timeoutId;
        try {
          return await Promise.race([
            import(url),
            new Promise((_resolve, reject) => {
              timeoutId = setTimeout(() => {
                window.__THEME_BOOTSTRAP_CANCELLED__ = true;
                reject(new Error(\`Theme \${label} module timed out: \${url}\`));
              }, moduleDeadlineMs);
            })
          ]);
        } finally {
          clearTimeout(timeoutId);
        }
      };

      const showBootstrapRecovery = () => {
        if (document.getElementById('theme-bootstrap-recovery')) return;
        const notice = document.createElement('div');
        notice.id = 'theme-bootstrap-recovery';
        notice.setAttribute('role', 'alert');
        notice.style.cssText = 'position:fixed;inset:auto 16px 16px;z-index:2147483647;max-width:480px;margin:auto;padding:14px 16px;border-radius:10px;background:#202532;color:#fff;box-shadow:0 8px 24px #0005;display:flex;align-items:center;gap:12px;font:14px/1.5 system-ui,sans-serif';
        const message = document.createElement('span');
        message.textContent = '页面交互资源加载失败或超时，请刷新重试。';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = '刷新重试';
        retry.style.cssText = 'flex:none;padding:6px 10px;border:1px solid currentColor;border-radius:6px;background:transparent;color:inherit;cursor:pointer;font:inherit';
        retry.addEventListener('click', () => {
          try {
            window.sessionStorage.setItem(
              'theme:startup:recovery:v1',
              JSON.stringify({ target: window.location.pathname + window.location.search, at: Date.now() })
            );
          } catch (_) {}
          window.location.reload();
        });
        notice.append(message, retry);
        (document.body || document.documentElement).appendChild(notice);
      };

      const start = async () => {
        await waitForDocument();
        if (initialAppUrl) {
          await importWithDeadline(initialAppUrl, 'App');
          if (initialAppLink?.dataset) initialAppLink.dataset.appScriptState = 'ready';
        }
        await importWithDeadline(shellUrl, 'Shell');
      };

      window.__THEME_BOOTSTRAP_READY__ = start().catch((error) => {
        window.__THEME_BOOTSTRAP_CANCELLED__ = true;
        window.__THEME_BOOTSTRAP_ERROR__ = String(error?.message || error);
        window.__THEME_STARTUP__?.finish('failed');
        console.error('Theme bootstrap failed:', error);
        showBootstrapRecovery();
      });
    })();
  </script>`;
  return `<th:block xmlns:th="https://www.thymeleaf.org" th:fragment="scripts(pageApp)">\n${[
    ...preloadLines,
    inlineBootstrap
  ].join('\n')}\n</th:block>\n`;
}
