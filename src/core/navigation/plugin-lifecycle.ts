/* @halo-contract plugin=shiki surface=code-dom,script-injection contract=1.5.2 */
/* @halo-contract plugin=plugin-ncm surface=script-injection,custom:music-card contract=1.0.13 */
import { PJAX_INERT_PLUGIN_SCRIPT_PREFIXES, markInertPjaxPluginScripts } from '../../shared/pjax-plugin-scripts.js';
export { PJAX_INERT_PLUGIN_SCRIPT_PREFIXES, markInertPjaxPluginScripts };
const WECHAT_SDK_URL = 'https://res.wx.qq.com/open/js/jweixin-1.6.0.js';
const WECHAT_DATA_SLOT = '__SIGNED_SHARE_DATA__';
const WECHAT_SHARE_ENVELOPE = `(function () {
    if (!/MicroMessenger|QQ\\//i.test(navigator.userAgent)) return;
    var data = ${WECHAT_DATA_SLOT};
    function configure() {
        wx.config(data.config);
        wx.ready(function () {
            wx.updateAppMessageShareData(data.share);
            wx.updateTimelineShareData(data.share);
        });
        wx.error(function (error) {
            console.error("Wechat JS-SDK config error:", error);
        });
    }
    if (window.wx) {
        configure();
    } else {
        var sdk = document.createElement("script");
        sdk.src = "${WECHAT_SDK_URL}";
        sdk.async = true;
        sdk.onload = configure;
        document.head.appendChild(sdk);
    }
})();`;
interface ShikiDescriptor {
  importPath: string;
  renderConfig: string;
  key: string;
}
export interface NcmCardAssets {
  styles: string[];
  scripts: Array<{
    src: string;
    musicCardApi: string;
    musicPageEnabled: 'true' | 'false' | null;
    legacyCardApi: string;
  }>;
}
const UPSTREAM_PLUGIN_SCRIPT_SELECTOR = 'script[data-' + 'pjax]';
const SAFE_SHIKI_IMPORT_RE = /^\/plugins\/shiki\/[A-Za-z0-9._/-]+\.js(?:\?[A-Za-z0-9._=&%-]*)?$/;
const SAFE_NCM_STYLE_RE = /^\/plugins\/plugin-ncm\/assets\/static\/[A-Za-z0-9._/-]+\.css(?:\?[A-Za-z0-9._=&%-]*)?$/;
const SAFE_NCM_SCRIPT_RE = /^\/plugins\/plugin-ncm\/assets\/static\/[A-Za-z0-9._/-]+\.js(?:\?[A-Za-z0-9._=&%-]*)?$/;
const SAFE_NCM_ENDPOINT_RE = /^\/(?!\/)[A-Za-z0-9._/-]*$/;
const DEFAULT_NCM_LEGACY_CARD_API = '/music/card/';
const DEFAULT_NCM_MUSIC_CARD_API = '/music/v1/cards/';

function normalizeNcmApiPath(raw: string | null | undefined): string {
  const value = String(raw || '').trim();
  if (!value)
    return '';
  let candidate = value;
  if (!SAFE_NCM_ENDPOINT_RE.test(candidate)) {
    if (typeof window === 'undefined')
      return '';
    try {
      const parsed = new URL(candidate, window.location.origin);
      if (parsed.origin !== window.location.origin)
        return '';
      candidate = parsed.pathname;
    }
    catch {
      return '';
    }
  }
  if (!SAFE_NCM_ENDPOINT_RE.test(candidate) || candidate.split('/').includes('..'))
    return '';
  return candidate;
}

function ncmCardRuntime() {
  return typeof window !== 'undefined' &&
    typeof (window as Window & { __haloMusicCard?: unknown }).__haloMusicCard === 'function';
}

function normalizeSameOriginPluginPath(raw: string | null | undefined, pattern: RegExp): string {
  const value = String(raw || '').trim();
  if (!value)
    return '';
  if (pattern.test(value))
    return value;
  if (typeof window === 'undefined')
    return '';
  try {
    const parsed = new URL(value, window.location.origin);
    if (parsed.origin !== window.location.origin)
      return '';
    const rel = `${parsed.pathname}${parsed.search}`;
    return pattern.test(rel) ? rel : '';
  }
  catch {
    return '';
  }
}

export function readNcmCardAssets(doc: Document | null | undefined): NcmCardAssets | null {
  if (!doc?.querySelectorAll)
    return null;
  const styles = Array.from(doc.querySelectorAll('link[rel~="stylesheet"][href]'))
    .filter((link) => link.hasAttribute('data-ncm-card-css') || /\/plugins\/plugin-ncm\/assets\/static\/card\.css/i.test(link.getAttribute('href') || ''))
    .map((link) => normalizeSameOriginPluginPath(link.getAttribute('href'), SAFE_NCM_STYLE_RE))
    .filter(Boolean);
  const scripts = Array.from(doc.querySelectorAll('script[src]'))
    .filter((script) => script.hasAttribute('data-ncm-card-js') || /\/plugins\/plugin-ncm\/assets\/static\/card\.js/i.test(script.getAttribute('src') || ''))
    .map((script) => {
      const src = normalizeSameOriginPluginPath(script.getAttribute('src'), SAFE_NCM_SCRIPT_RE);
      if (!src)
        return null;
      const legacyCardApi = normalizeNcmApiPath(script.getAttribute('data-legacy-card-api')) || DEFAULT_NCM_LEGACY_CARD_API;
      const musicCardApi = normalizeNcmApiPath(script.getAttribute('data-music-card-api')) || DEFAULT_NCM_MUSIC_CARD_API;
      const raw = script.getAttribute('data-music-page-enabled');
      const musicPageEnabled: NcmCardAssets['scripts'][number]['musicPageEnabled'] =
        raw === 'true' || raw === 'false' ? raw : null;
      return { src, legacyCardApi, musicCardApi, musicPageEnabled };
    })
    .filter((entry): entry is NcmCardAssets['scripts'][number] => Boolean(entry));
  const uniqueStyles = Array.from(new Set(styles));
  const seenScripts = new Set<string>();
  const uniqueScripts = scripts.filter((entry) => {
    if (seenScripts.has(entry.src))
      return false;
    seenScripts.add(entry.src);
    return true;
  });
  return uniqueStyles.length || uniqueScripts.length ? { styles: uniqueStyles, scripts: uniqueScripts } : null;
}

export function ensureNcmCardAssets(assets: NcmCardAssets | null | undefined, targetDoc: Document | undefined = typeof document !== 'undefined' ? document : undefined): boolean {
  if (!assets || !targetDoc?.head)
    return false;
  let injected = false;
  for (const href of assets.styles) {
    const exists = Array.from(targetDoc.querySelectorAll('link[rel~="stylesheet"][href]'))
      .some((node) => normalizeSameOriginPluginPath(node.getAttribute('href'), SAFE_NCM_STYLE_RE) === href);
    if (exists)
      continue;
    const link = targetDoc.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.setAttribute('data-ncm-card-css', '');
    link.setAttribute('data-theme-plugin-compat', 'ncm-card');
    targetDoc.head.appendChild(link);
    injected = true;
  }
  if (!ncmCardRuntime()) {
    for (const entry of assets.scripts) {
      const exists = Array.from(targetDoc.querySelectorAll('script[src]'))
        .some((node) => normalizeSameOriginPluginPath(node.getAttribute('src'), SAFE_NCM_SCRIPT_RE) === entry.src);
      if (exists)
        continue;
      const script = targetDoc.createElement('script');
      script.src = entry.src;
      script.defer = true;
      // Keep the article links usable and allow a later visit to load the script.
      script.onerror = () => script.remove();
      script.setAttribute('data-ncm-card-js', '');
      if (entry.musicPageEnabled != null)
        script.setAttribute('data-music-page-enabled', entry.musicPageEnabled);
      script.setAttribute('data-music-card-api', entry.musicCardApi);
      script.setAttribute('data-legacy-card-api', entry.legacyCardApi);
      script.setAttribute('data-theme-plugin-compat', 'ncm-card');
      targetDoc.head.appendChild(script);
      injected = true;
    }
  }
  return injected;
}
function extractBalancedObjectLiteral(source: string, openBraceIndex: number): string | null {
  if (source[openBraceIndex] !== '{') return null;
  let depth = 0;
  let inString: '"' | "'" | null = null;
  for (let i = openBraceIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (inString) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === inString) inString = null;
      continue;
    }
    if (ch === '"' || ch === "'") { inString = ch; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(openBraceIndex, i + 1);
    }
  }
  return null;
}
export function readShikiModuleSrc(doc: Document): string | null {
  const scripts = Array.from(doc?.head?.querySelectorAll?.('script[type="module"][src]') || []);
  for (const script of scripts) {
    const raw = (script.getAttribute?.('src') || '').trim();
    if (!raw || !raw.includes('/plugins/shiki/assets/static/shiki-code.js'))
      continue;
    if (SAFE_SHIKI_IMPORT_RE.test(raw))
      return raw;
  }
  return null;
}
function ensureShikiModuleScript(incomingDoc: Document): void {
  const src = readShikiModuleSrc(incomingDoc);
  if (!src || typeof document === 'undefined' || !document.head)
    return;
  const alreadyLoaded = Array.from(document.head.querySelectorAll('script[src]')).some(
    (s) => (s.getAttribute('src') || '').trim() === src
  );
  if (alreadyLoaded)
    return;
  const el = document.createElement('script');
  el.type = 'module';
  el.src = src;
  el.dataset.themePluginCompat = 'shiki-module';
  document.head.appendChild(el);
}
export function readShikiDescriptor(doc: Document): ShikiDescriptor | null {
  const scripts = Array.from(doc?.head?.querySelectorAll?.(UPSTREAM_PLUGIN_SCRIPT_SELECTOR) || []);
  const target = scripts.find((s) => s.textContent?.includes('renderCodeBlock') && s.textContent?.includes('/plugins/shiki/assets/static/shiki-code.js'));
  if (!target)
    return null;
  const source = target.textContent || '';
  const importPath = source.match(/import\s+\{\s*renderCodeBlock\s*\}\s+from\s+['"]([^'"]+)['"]/)?.[1];
  if (!importPath || !SAFE_SHIKI_IMPORT_RE.test(importPath))
    return null;
  const callMatch = source.match(/renderCodeBlock\s*\(\s*\{/);
  if (!callMatch || callMatch.index === undefined)
    return null;
  const openIdx = source.indexOf('{', callMatch.index);
  const rawConfig = extractBalancedObjectLiteral(source, openIdx);
  if (!rawConfig)
    return null;
  let parsedConfig: unknown;
  try {
    parsedConfig = JSON.parse(rawConfig);
  } catch {
    return null;
  }
  if (!parsedConfig || typeof parsedConfig !== 'object' || Array.isArray(parsedConfig))
    return null;
  const renderConfig = JSON.stringify(parsedConfig);
  return { importPath, renderConfig, key: `${importPath}\n${renderConfig}` };
}
export function createShikiIncrementalBridge() {
  return {
    version: 1, descriptorKey: '', config: null as Record<string, any> | null, configure(config: Record<string, any> | null, descriptorKey: string) {
      this.config = config && typeof config === 'object' ? config : null;
      this.descriptorKey = String(descriptorKey || '');
    }, render(root: ParentNode = document) {
      if (!this.config || typeof root?.querySelectorAll !== 'function')
        return 0;
      const excluded = Array.isArray(this.config.excludedLanguages)
        ? this.config.excludedLanguages.map((lang: unknown) => String(lang).toLowerCase())
        : [];
      root.querySelectorAll('shiki-code shiki-code').forEach((nested) => {
        const outer = nested.parentElement?.closest('shiki-code');
        const pre = nested.querySelector('pre');
        if (outer?.parentElement && pre) {
          outer.parentElement.insertBefore(pre, outer);
          outer.remove();
        }
      });
      let count = 0;
      root.querySelectorAll('pre > code').forEach((codeEl) => {
        if (codeEl.closest('shiki-code'))
          return;
        const langClass = Array.from(codeEl.classList).find((c) => c.startsWith('language-') || c.startsWith('lang-'));
        const lang = langClass ? langClass.replace(/^(?:language-|lang-)/, '').toLowerCase() : '';
        if (lang && excluded.includes(lang))
          return;
        const pre = codeEl.parentElement;
        const parent = pre?.parentElement;
        if (!pre || pre.tagName !== 'PRE' || !parent)
          return;
        const shiki = document.createElement('shiki-code');
        shiki.setAttribute('light-theme', String(this.config?.lightTheme || ''));
        shiki.setAttribute('dark-theme', String(this.config?.darkTheme || ''));
        shiki.setAttribute('variant', String(this.config?.variant || ''));
        shiki.setAttribute('font-size', String(this.config?.fontSize || ''));
        parent.insertBefore(shiki, pre);
        shiki.appendChild(pre);
        count += 1;
      });
      return count;
    }
  };
}
let shikiReplaySeq = 0;
function renderShikiForDocument(incomingDoc: Document, root: ParentNode = document): void {
  if (typeof window === 'undefined' || typeof document === 'undefined')
    return;
  const win = window as Window & {
    __themeShikiBridge?: ReturnType<typeof createShikiIncrementalBridge>;
    __themeShikiPendingRoots?: Map<string, ParentNode>;
  };
  win.__themeShikiPendingRoots?.clear();
  if (!win.__themeShikiBridge || win.__themeShikiBridge.version !== 1) {
    win.__themeShikiBridge = createShikiIncrementalBridge();
  }
  const descriptor = readShikiDescriptor(incomingDoc);
  if (!descriptor) {
    ensureShikiModuleScript(incomingDoc);
    return;
  }
  if (win.__themeShikiBridge.descriptorKey === descriptor.key) {
    win.__themeShikiBridge.render(root);
    return;
  }
  const pendingRoots = win.__themeShikiPendingRoots instanceof Map ? win.__themeShikiPendingRoots : new Map();
  win.__themeShikiPendingRoots = pendingRoots;
  const replayId = `shiki-${Date.now()}-${++shikiReplaySeq}`;
  pendingRoots.set(replayId, root);
  const script = document.createElement('script');
  script.type = 'module';
  script.dataset.themeShikiReplayId = replayId;
  script.textContent = [
    `import ${JSON.stringify(descriptor.importPath)};`,
    `const pending = window.__themeShikiPendingRoots;`,
    `const targetRoot = pending?.get(${JSON.stringify(replayId)});`,
    `pending?.delete(${JSON.stringify(replayId)});`,
    `if (targetRoot) {`,
    `  window.__themeShikiBridge?.configure?.(${descriptor.renderConfig}, ${JSON.stringify(descriptor.key)});`,
    `  window.__themeShikiBridge?.render?.(targetRoot);`,
    `}`,
    `document.querySelector('script[data-theme-shiki-replay-id="${replayId}"]')?.remove?.();`
  ].join('\n');
  script.addEventListener('error', () => { pendingRoots.delete(replayId); script.remove(); }, { once: true });
  document.head.appendChild(script);
}
function isWechatShareBrowser(): boolean {
  return typeof navigator !== 'undefined' && /MicroMessenger|QQ\//i.test(navigator.userAgent);
}
export function readSignedWechatShareData(doc: Document): Record<string, any> | null {
  let found: Record<string, any> | null = null;
  for (const script of Array.from(doc?.head?.querySelectorAll?.('script:not([src])') || [])) {
    const source = (script.textContent || '').replace(/\r\n/g, '\n').trim();
    const prefix = '    var data = ';
    const start = source.indexOf(prefix);
    if (start < 0)
      continue;
    const dataStart = start + prefix.length;
    const dataEnd = source.indexOf(';\n    function configure()', dataStart);
    if (dataEnd < 0 || source.slice(0, dataStart) + WECHAT_DATA_SLOT + source.slice(dataEnd) !== WECHAT_SHARE_ENVELOPE) {
      continue;
    }
    try {
      const parsed = JSON.parse(source.slice(dataStart, dataEnd));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && !found) {
        found = parsed;
      }
      else {
        return null;
      }
    }
    catch {
      return null;
    }
  }
  return found;
}
export interface PluginLifecycleManager {
  beginPageSession(incomingDoc?: Document, root?: ParentNode, options?: { ncmCardAssets?: NcmCardAssets | null }): AbortSignal;
  abortCurrentSession(): void;
  getCurrentSignal(): AbortSignal;
  requiresNativeWechatFallback(incomingDoc: Document): boolean;
}
export function createPluginLifecycleManager(): PluginLifecycleManager {
  let currentController = new AbortController();
  let hasActiveWechatCustomShare = false;
  let momentsFeedListenerInstalled = false;
  const ensureMomentsFeedShikiListener = () => {
    if (momentsFeedListenerInstalled || typeof window === 'undefined' || typeof document === 'undefined')
      return;
    momentsFeedListenerInstalled = true;
    window.addEventListener('moments:feed-updated', (event: Event) => {
      const root = (event as CustomEvent<{
        root?: ParentNode;
      }>).detail?.root;
      const currentMomentsRoot = document.querySelector('[data-app-root="moments"]');
      if (!root || !currentMomentsRoot?.contains(root as Node))
        return;
      const win = window as Window & {
        __themeShikiBridge?: ReturnType<typeof createShikiIncrementalBridge>;
      };
      win.__themeShikiBridge?.render?.(root);
    });
  };
  if (typeof document !== 'undefined' && isWechatShareBrowser()) {
    hasActiveWechatCustomShare = Boolean(readSignedWechatShareData(document));
  }
  return {
    getCurrentSignal(): AbortSignal { return currentController.signal; }, abortCurrentSession(): void {
      if (!currentController.signal.aborted) {
        currentController.abort();
      }
    },
    requiresNativeWechatFallback(incomingDoc: Document): boolean {
      if (!isWechatShareBrowser() || !hasActiveWechatCustomShare)
        return false; return readSignedWechatShareData(incomingDoc) === null;
    },
    beginPageSession(incomingDoc?: Document, root?: ParentNode, options?: { ncmCardAssets?: NcmCardAssets | null }): AbortSignal {
      this.abortCurrentSession();
      currentController = new AbortController();
      const { signal } = currentController;
      if (incomingDoc && typeof document !== 'undefined') {
        if (incomingDoc !== document) {
          const swapRoot = root && root !== document
            ? root
            : (document.querySelector('#window-frame-root') || document.body);
          markInertPjaxPluginScripts(swapRoot);
        }
        ensureMomentsFeedShikiListener();
        renderShikiForDocument(incomingDoc, root || document);
        ensureNcmCardAssets(options?.ncmCardAssets ?? readNcmCardAssets(incomingDoc), document);
        if (isWechatShareBrowser()) {
          const share = readSignedWechatShareData(incomingDoc);
          if (share) {
            hasActiveWechatCustomShare = true;
            const wx = (window as Window & {
              wx?: any;
            }).wx;
            if (wx?.config && wx?.ready) {
              wx.config(share.config);
              wx.ready(() => {
                if (signal.aborted)
                  return;
                wx.updateAppMessageShareData?.(share.share);
                wx.updateTimelineShareData?.(share.share);
              });
            }
          }
        }
      }
      return signal;
    }
  };
}

/* @halo-contract plugin=vote surface=script-injection contract=1.1.3 */
/* @halo-contract plugin=restricted-reading surface=script-injection contract=1.10.0 */
export function cleanupTransientPluginHosts(doc: Document = document): void {
  const body = doc.body;
  if (!body?.querySelectorAll) return;
  // Only body portals outlive the outgoing app. Inline forms belong to its DOM.
  body.querySelectorAll(':scope > halo-contact-form-popup, :scope > halo-contact-form-floating, :scope > halo-contact-form-trigger, :scope > halo-contact-form-toast, :scope > halo-contact-form-toast-container')
    .forEach(host => host.remove());
  const hosts = body.querySelectorAll<HTMLElement & { open?: boolean; close?: () => void }>(
    ':scope > vote-user-modal, :scope > vote-toast-container, :scope > content-restrict-answer-modal, :scope > content-restrict-base-modal, :scope > content-restrict-loading, :scope > content-restrict-mp-modal, :scope > content-restrict-pay-modal, :scope > content-restrict-toast, :scope > content-restrict-toast-container'
  );
  let restricted = false;
  for (const host of hosts) {
    const isRestrictedHost = host.localName.startsWith('content-restrict-');
    if (isRestrictedHost) {
      restricted ||= host.open === true || host.hasAttribute('open') ||
        Boolean(host.shadowRoot?.querySelector('dialog[open], [aria-modal="true"]'));
    }
    try {
      host.close?.();
      if (isRestrictedHost && 'open' in host) host.open = false;
    } catch {
      // A partially upgraded element can lack its internal dialog.
    }
    if (isRestrictedHost) host.removeAttribute('open');
    host.remove();
  }
  if (restricted && body.style.overflow === 'hidden' &&
      !doc.querySelector('dialog[open], [role="dialog"]:not([hidden]), [aria-modal="true"], .modal.show, .modal.is-active, [open]:not(details)')) {
    body.style.removeProperty('overflow');
  }
}
