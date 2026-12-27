/* @halo-contract plugin=plugin-katex surface=dom-selector,script-injection contract=3.1.0 */
/* @halo-contract plugin=text-diagram surface=dom-selector,script-injection,color-scheme contract=1.6.0 */
import { isInertPjaxPluginScript, markInertPjaxPluginScripts } from './pjax-plugin-scripts.js';
function isDocsmeDebugEnabled() { return document.body?.dataset?.debug === 'true'; }
function warnDocsmeRender(label, payload = {}) {
  if (!isDocsmeDebugEnabled())
    return;
  console.warn(`[docsme] ${label}`, payload);
}
const DOCSME_KATEX_SELECTOR = ['.math-inline', '.math-display', '[math-inline]', '[math-display]', '.katex-inline', '.katex-block'].join(', ');
const DOCSME_MERMAID_SELECTOR = 'text-diagram[data-type="mermaid"], .mermaid:not(svg)';
const DOCSME_KATEX_ASSET = '/plugins/plugin-katex/assets/static/katex.min.js?version=3.1.0';
const DOCSME_MERMAID_ASSET = '/plugins/text-diagram/assets/static/mermaid.min.js?version=1.6.0';
function selectMermaidHosts(root) {
  if (!root?.querySelectorAll) return [];
  return Array.from(root.querySelectorAll(DOCSME_MERMAID_SELECTOR)).filter((node) => (
    String(node?.tagName || '').toLowerCase() !== 'svg'
    && !node?.parentElement?.closest?.(DOCSME_MERMAID_SELECTOR)
  ));
}
const docsmeResourceLoads = new Map();
const mermaidSourceCache = new WeakMap();
const lastMermaidThemeByRuntime = new WeakMap();
let mermaidRenderQueue = Promise.resolve();
function runMermaidSerialized(task) {
  const next = mermaidRenderQueue.then(task, task);
  mermaidRenderQueue = next.then(() => undefined, () => undefined);
  return next;
}
export function resolveDocsmeRichContentTheme(doc = document) {
  const html = doc?.documentElement;
  const body = doc?.body;
  const dataTheme = html?.dataset?.theme;
  if (dataTheme === 'dark')
    return 'dark';
  if (dataTheme === 'light')
    return 'default';
  const isDark = html?.dataset?.colorScheme === 'dark'
    || html?.classList?.contains('dark')
    || body?.dataset?.theme === 'dark'
    || body?.dataset?.colorScheme === 'dark'
    || body?.classList?.contains('dark');
  return isDark ? 'dark' : 'default';
}
function hasRenderedKatex(node) {
  return node?.matches?.('.katex, .katex-display')
    || node?.querySelector?.('.katex, .katex-display, math') != null;
}
function readKatexSource(node) {
  const saved = node.dataset.docsmeKatexSource;
  if (saved)
    return saved;
  const source = node.getAttribute('data-content')
    || node.getAttribute('content')
    || node.textContent
    || '';
  const normalized = source.trim();
  if (normalized)
    node.dataset.docsmeKatexSource = normalized;
  return normalized;
}
function hasUsableMermaidSvg(node) {
  // Text Diagram 1.6.0 bundles Mermaid ^13.0.0, which may leave an error SVG
  // (aria-roledescription="error" or .error-icon/.error-text) before rejecting.
  // Its temporary render container is also not a completed diagram: run() commits a direct SVG.
  const svg = node.querySelector(':scope > svg');
  return Boolean(svg
    && svg.getAttribute?.('aria-roledescription') !== 'error'
    && !svg.querySelector('.error-icon, .error-text'));
}
function readMermaidSource(node) {
  const cached = mermaidSourceCache.get(node);
  if (cached)
    return cached;
  const saved = node.dataset.docsmeMermaidSource;
  if (saved) {
    mermaidSourceCache.set(node, saved);
    return saved;
  }
  const source = node.getAttribute('data-content')
    || (node.querySelector('svg') ? '' : node.textContent)
    || '';
  const normalized = source.trim();
  if (normalized) {
    mermaidSourceCache.set(node, normalized);
    node.dataset.docsmeMermaidSource = normalized;
  }
  return normalized;
}
function clearRichContentFallback(node) {
  node.classList.remove('docsme-rich-content-fallback');
  node.removeAttribute('data-docsme-render-error');
  if (node.hasAttribute('data-docsme-original-title')) {
    const originalTitle = node.dataset.docsmeOriginalTitle || '';
    if (originalTitle) {
      node.setAttribute('title', originalTitle);
    }
    else {
      node.removeAttribute('title');
    }
    node.removeAttribute('data-docsme-original-title');
  }
}
function markRichContentFallback(node, message, source = '') {
  if (source)
    node.textContent = source;
  if (!node.hasAttribute('data-docsme-original-title')) {
    node.dataset.docsmeOriginalTitle = node.getAttribute('title') || '';
  }
  node.classList.add('docsme-rich-content-fallback');
  node.dataset.docsmeRenderError = message;
  node.title = message;
  node.setAttribute('aria-busy', 'false');
}
function renderKatexNodes(root, katexRuntime) {
  const nodes = Array.from(root.querySelectorAll(DOCSME_KATEX_SELECTOR));
  const result = { total: nodes.length, preRendered: 0, rendered: 0, pending: 0, failed: 0 };
  nodes.forEach((node) => {
    if (hasRenderedKatex(node)) {
      node.dataset.docsmeKatexRendered = 'true';
      node.dataset.docsmeKatexState ||= 'pre-rendered';
      clearRichContentFallback(node);
      result.preRendered += 1;
      return;
    }
    const source = readKatexSource(node);
    if (!source)
      return;
    if (!katexRuntime?.render) {
      result.pending += 1;
      return;
    }
    const displayMode = node.classList.contains('math-display')
      || node.classList.contains('katex-block')
      || node.hasAttribute('math-display');
    node.setAttribute('aria-busy', 'true');
    try {
      katexRuntime.render(source, node, { displayMode, throwOnError: false });
      if (!hasRenderedKatex(node)) {
        throw new Error('KaTeX 未生成可识别的渲染 DOM');
      }
      node.dataset.docsmeKatexRendered = 'true';
      node.dataset.docsmeKatexState = 'rendered';
      node.setAttribute('aria-busy', 'false');
      clearRichContentFallback(node);
      result.rendered += 1;
    }
    catch (error) {
      node.dataset.docsmeKatexRendered = 'false';
      node.dataset.docsmeKatexState = 'error';
      markRichContentFallback(node, '公式暂时无法渲染，已显示原始内容。', source);
      warnDocsmeRender('KaTeX 渲染失败。', {
        displayMode,
        message: error?.message || String(error || '')
      });
      result.failed += 1;
    }
  });
  return { nodes, result };
}
function resolvePluginScriptSource(fragment, fallback) {
  const existing = Array.from(document.querySelectorAll('script[src]')).find((script) => {
    if (isInertPjaxPluginScript(script)) return false;
    if (!script.src || !URL.canParse(script.src, window.location.origin)) return false;
    const url = new URL(script.src, window.location.origin);
    return url.origin === window.location.origin && url.pathname === fragment;
  });
  return existing?.src || new URL(fallback, window.location.origin).toString();
}
function loadPluginRuntime(key, src, isReady) {
  if (isReady())
    return Promise.resolve();
  if (docsmeResourceLoads.has(key))
    return docsmeResourceLoads.get(key);
  const promise = new Promise((resolve, reject) => {
    const absoluteSrc = new URL(src, window.location.origin).href;
    const existing = Array.from(document.querySelectorAll('script[src]')).find((script) => {
      if (isInertPjaxPluginScript(script) || !script.src || !URL.canParse(script.src, window.location.origin)) return false;
      return new URL(script.src, window.location.origin).href === absoluteSrc;
    });
    const script = existing || document.createElement('script');
    let settled = false;
    let timeout;
    const finish = (error = null) => {
      if (settled)
        return;
      settled = true;
      window.clearTimeout(timeout);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
      if (error)
        reject(error);
      else if (isReady())
        resolve();
      else
        reject(new Error(`${key} 资源已加载但运行时不可用`));
    };
    const onLoad = () => finish();
    const onError = () => {
      if (!existing || script.dataset.docsmePluginRuntime === key)
        script.remove();
      finish(new Error(`${key} 资源加载失败`));
    };
    script.addEventListener('load', onLoad, { once: true });
    script.addEventListener('error', onError, { once: true });
    // A timeout leaves the pending tag in place: a later attempt reuses it,
    // instead of inserting another script while the original is still loading.
    timeout = window.setTimeout(() => finish(new Error(`${key} 资源加载超时`)), 6000);
    if (!existing) {
      script.src = src;
      script.defer = true;
      script.dataset.docsmePluginRuntime = key;
      document.head.appendChild(script);
    }
    if (isReady())
      finish();
  });
  docsmeResourceLoads.set(key, promise);
  promise.catch(() => docsmeResourceLoads.delete(key));
  return promise;
}
async function ensureKatexRuntime() {
  if (window.katex?.render)
    return window.katex;
  const src = resolvePluginScriptSource('/plugins/plugin-katex/assets/static/katex.min.js', DOCSME_KATEX_ASSET);
  await loadPluginRuntime('katex', src, () => Boolean(window.katex?.render));
  return window.katex;
}
async function ensureMermaidRuntime() {
  if (window.mermaid?.run)
    return window.mermaid;
  const src = resolvePluginScriptSource('/plugins/text-diagram/assets/static/mermaid.min.js', DOCSME_MERMAID_ASSET);
  await loadPluginRuntime('mermaid', src, () => Boolean(window.mermaid?.run));
  return window.mermaid;
}
async function renderMermaidNodes(root, mermaidRuntime, theme, signal) {
  const nodes = selectMermaidHosts(root);
  const result = { total: nodes.length, preRendered: 0, rendered: 0, pending: 0, failed: 0 };
  // One run per source preserves error attribution when only one of several
  // diagrams fails. Mermaid's batch run rejects with only its first error.
  for (const node of nodes) {
    if (signal?.aborted)
      break;
    const source = readMermaidSource(node);
    const renderedTheme = node.dataset.skyMermaidTheme || node.dataset.docsmeMermaidTheme;
    const redraw = hasUsableMermaidSvg(node);
    if (redraw && (!renderedTheme || renderedTheme === theme || !source)) {
      node.dataset.skyMermaidTheme = node.dataset.docsmeMermaidTheme = renderedTheme || theme;
      if (!source) node.dataset.skyMermaidRedraw = 'skipped-no-source';
      else delete node.dataset.skyMermaidRedraw;
      node.dataset.docsmeMermaidState ||= 'pre-rendered';
      node.setAttribute('aria-busy', 'false');
      clearRichContentFallback(node);
      result.preRendered += 1;
      continue;
    }
    if (!source) {
      if (node.querySelector('svg')) {
        node.dataset.docsmeMermaidState = 'error';
        markRichContentFallback(node, '图表渲染失败，原始内容不可用。');
        result.failed += 1;
      }
      continue;
    }
    if (!mermaidRuntime?.run) {
      result.pending += 1;
      continue;
    }
    const doc = root.ownerDocument || document;
    const target = redraw ? doc.createElement('div') : node;
    if (redraw) {
      target.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none';
      target.setAttribute('aria-hidden', 'true');
      doc.body.appendChild(target);
    } else {
      node.dataset.docsmeMermaidState = 'rendering';
      node.setAttribute('aria-busy', 'true');
      clearRichContentFallback(node);
    }
    try {
      const outcome = await runMermaidSerialized(async () => {
        if (signal?.aborted)
          return { aborted: true };
        target.textContent = source;
        target.removeAttribute('data-processed');
        if (lastMermaidThemeByRuntime.get(mermaidRuntime) !== theme) {
          mermaidRuntime.initialize?.({ startOnLoad: false, theme });
          lastMermaidThemeByRuntime.set(mermaidRuntime, theme);
        }
        await mermaidRuntime.run({ nodes: [target] });
        return { aborted: false };
      });
      if (outcome?.aborted || signal?.aborted)
        break;
      if (!hasUsableMermaidSvg(target))
        throw new Error('Mermaid 未生成有效图表');
      if (redraw) {
        if (resolveDocsmeRichContentTheme(doc) !== theme || !node.isConnected) continue;
        node.removeAttribute('data-processed');
        node.replaceChildren(target.querySelector(':scope > svg'));
        node.setAttribute('data-processed', 'true');
      }
      node.dataset.skyMermaidTheme = node.dataset.docsmeMermaidTheme = theme;
      node.dataset.docsmeMermaidState = 'rendered';
      node.setAttribute('aria-busy', 'false');
      clearRichContentFallback(node);
      result.rendered += 1;
    }
    catch (error) {
      if (signal?.aborted)
        break;
      if (!redraw) {
        node.dataset.docsmeMermaidState = 'error';
        markRichContentFallback(node, '图表暂时无法渲染，已显示源内容。', source);
      }
      result.failed += 1;
      warnDocsmeRender('Mermaid 渲染失败。', { message: error?.message || String(error || '') });
    } finally {
      if (redraw) target.remove();
    }
  }
  return { nodes, result };
}
async function performDocsmeRichContentRender(app, options = {}, signal) {
  const allowResourceLoad = options.allowResourceLoad !== false;
  let katexRuntime = Object.hasOwn(options, 'katex') ? options.katex : window.katex;
  let mermaidRuntime = Object.hasOwn(options, 'mermaid') ? options.mermaid : window.mermaid;
  let katex = renderKatexNodes(app, katexRuntime);
  const mermaidTheme = resolveDocsmeRichContentTheme(app.ownerDocument || document);
  let mermaid = await renderMermaidNodes(app, mermaidRuntime, mermaidTheme, signal);
  if (signal?.aborted)
    return null;
  if (katex.result.pending > 0 && allowResourceLoad) {
    try {
      katexRuntime = await ensureKatexRuntime();
      if (signal?.aborted)
        return null;
      katex = renderKatexNodes(app, katexRuntime);
    }
    catch (error) {
      if (signal?.aborted)
        return null;
      const unavailableNodes = katex.nodes.filter((node) => {
        return !hasRenderedKatex(node) && readKatexSource(node);
      });
      unavailableNodes.forEach((node) => {
        const source = readKatexSource(node);
        if (!source)
          return;
        node.dataset.docsmeKatexState = 'unavailable';
        markRichContentFallback(node, '公式渲染插件暂不可用，已显示原始内容。', source);
      });
      katex.result.failed += unavailableNodes.length;
      katex.result.pending = 0;
      warnDocsmeRender('KaTeX 运行时不可用。', { message: error?.message || String(error || '') });
    }
  }
  else if (katex.result.pending > 0) {
    const unavailableNodes = katex.nodes.filter((node) => { return !hasRenderedKatex(node) && readKatexSource(node); });
    unavailableNodes.forEach((node) => {
      const source = readKatexSource(node);
      if (!source)
        return;
      node.dataset.docsmeKatexState = 'unavailable';
      markRichContentFallback(node, '公式渲染插件暂不可用，已显示原始内容。', source);
    });
    katex.result.failed += unavailableNodes.length;
    katex.result.pending = 0;
  }
  if (mermaid.result.pending > 0 && allowResourceLoad) {
    try {
      mermaidRuntime = await ensureMermaidRuntime();
      if (signal?.aborted)
        return null;
      mermaid = await renderMermaidNodes(app, mermaidRuntime, mermaidTheme, signal);
    }
    catch (error) {
      if (signal?.aborted)
        return null;
      const unavailableNodes = mermaid.nodes.filter((node) => { return !hasUsableMermaidSvg(node) && readMermaidSource(node); });
      unavailableNodes.forEach((node) => {
        const source = readMermaidSource(node);
        if (!source)
          return;
        node.dataset.docsmeMermaidState = 'unavailable';
        markRichContentFallback(node, '图表渲染插件暂不可用，已显示源内容。', source);
      });
      mermaid.result.failed += unavailableNodes.length;
      mermaid.result.pending = 0;
      warnDocsmeRender('Mermaid 运行时不可用。', { message: error?.message || String(error || '') });
    }
  }
  else if (mermaid.result.pending > 0) {
    const unavailableNodes = mermaid.nodes.filter((node) => {
      return !hasUsableMermaidSvg(node) && readMermaidSource(node);
    });
    unavailableNodes.forEach((node) => {
      const source = readMermaidSource(node);
      if (!source)
        return;
      node.dataset.docsmeMermaidState = 'unavailable';
      markRichContentFallback(node, '图表渲染插件暂不可用，已显示源内容。', source);
    });
    mermaid.result.failed += unavailableNodes.length;
    mermaid.result.pending = 0;
  }
  if (signal?.aborted)
    return null;
  return { katex: katex.result, mermaid: mermaid.result, mermaidTheme };
}
function docsmeRichContentFingerprint(app) { return [resolveDocsmeRichContentTheme(app.ownerDocument || document), app.querySelectorAll(DOCSME_KATEX_SELECTOR).length, selectMermaidHosts(app).length].join(':'); }
function markDocsmeLayoutFailure(app) {
  selectMermaidHosts(app).forEach((node) => {
    if (hasUsableMermaidSvg(node))
      return;
    node.dataset.docsmeMermaidState = 'layout-timeout';
    markRichContentFallback(node, '内容区域暂未就绪，已显示源内容。', readMermaidSource(node));
  });
  app.querySelectorAll(DOCSME_KATEX_SELECTOR).forEach((node) => {
    if (hasRenderedKatex(node))
      return;
    node.dataset.docsmeKatexState = 'layout-timeout';
    markRichContentFallback(node, '内容区域暂未就绪，已显示源内容。', readKatexSource(node));
  });
}

export {
  DOCSME_KATEX_SELECTOR, DOCSME_MERMAID_SELECTOR, docsmeRichContentFingerprint,
  markDocsmeLayoutFailure, performDocsmeRichContentRender, warnDocsmeRender,
  hasUsableMermaidSvg, renderMermaidNodes, loadPluginRuntime
};

export function bindRichContentPlugins(root, signal, options = {}) {
  if (!root?.querySelectorAll || signal?.aborted) return;
  const doc = root.ownerDocument || document;
  if (options?.isPjax) {
    markInertPjaxPluginScripts(root);
  }
  selectMermaidHosts(root).forEach(readMermaidSource);
  let pending = Promise.resolve();
  const render = () => {
    pending = pending.then(() => {
      if (!signal?.aborted && root.isConnected)
        return performDocsmeRichContentRender(root, {}, signal);
    }).catch(error => warnDocsmeRender('富内容增强失败。', { message: error.message }));
  };
  render();
  if (!selectMermaidHosts(root).length) return;
  const observer = observeRichContentTheme(doc, render);
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
}

export function observeRichContentTheme(doc, render) {
  let theme = resolveDocsmeRichContentTheme(doc);
  const observer = new MutationObserver(() => {
    const next = resolveDocsmeRichContentTheme(doc);
    if (theme === next) return;
    theme = next;
    render();
  });
  const options = { attributes: true, attributeFilter: ['class', 'data-theme', 'data-color-scheme'] };
  observer.observe(doc.documentElement, options);
  if (doc.body) observer.observe(doc.body, options);
  return observer;
}
