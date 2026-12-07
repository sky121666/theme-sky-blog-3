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
const UPSTREAM_PLUGIN_SCRIPT_SELECTOR = 'script[data-' + 'pjax]';
const SAFE_SHIKI_IMPORT_RE = /^\/plugins\/shiki\/[A-Za-z0-9._/-]+\.js(?:\?[A-Za-z0-9._=&%-]*)?$/;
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
  if (!descriptor)
    return;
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
  beginPageSession(incomingDoc?: Document, root?: ParentNode): AbortSignal;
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
    beginPageSession(incomingDoc?: Document, root?: ParentNode): AbortSignal {
      this.abortCurrentSession();
      currentController = new AbortController();
      const { signal } = currentController;
      if (incomingDoc && typeof document !== 'undefined') {
        ensureMomentsFeedShikiListener();
        renderShikiForDocument(incomingDoc, root || document);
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
