/* @halo-contract plugin=PluginContactForm surface=script-injection,custom:script-injection contract=2.1.3 */
/* @halo-contract plugin=restricted-reading surface=script-injection,custom:script-injection contract=1.10.0 */
/* @halo-contract plugin=ai-assistant surface=script-injection,custom:script-injection contract=3.1.0 */
// The head sanitizer discards executable scripts and leaves the first document's
// global handlers in place. Inspect declarations only, never replay their code.
function readBootstrap(doc: Document) {
  const loaders = new Set<string>();
  const rag = new Set<string>();
  let autoForm = false;
  for (const script of doc.querySelectorAll<HTMLScriptElement>('head > script, body > script')) {
    if (script.type && !['module', 'text/javascript', 'application/javascript'].includes(script.type)) continue;
    const src = script.getAttribute('src');
    if (src !== null) {
      if (!src.includes('/plugins/')) continue;
      try {
        const url = new URL(src, location.origin);
        if (url.origin === location.origin) loaders.add(url.pathname);
      } catch { /* Not a usable plugin URL. */ }
      continue;
    }
    const code = script.textContent || '';
    if (/^\s*var\s+autoContactFrom\s*=\s*\[\s*\{/.test(code)) autoForm = true;
    if (!/(?:\bfrom\s*|\bimport\s*\(?\s*)["']\/plugins\/ai-assistant\/assets\/static\/rag-ui\/rag-ui\.js(?:\?[^"']*)?["']/.test(code))
      continue;
    rag.add('module');
    for (const match of code.matchAll(/\b(renderRagChatBotButton|rewriteSearchWidget)\s*\(/g)) rag.add(match[1]);
  }
  return { loaders, rag, autoForm };
}

export function requiresPluginDocument(incoming: Document) {
  const from = readBootstrap(document);
  const to = readBootstrap(incoming);
  // RAG mounts outside the Swup container or replaces the global search entry.
  // Nonces, whitespace and per-page data alone do not change that entry.
  if (from.rag.size !== to.rag.size || [...to.rag].some(key => !from.rag.has(key))) return true;
  const cold = (path: string) => to.loaders.has(path) && !from.loaders.has(path);
  return (cold('/plugins/restricted-reading/assets/static/content-restrict-widget.iife.js') && !!incoming.querySelector('content-restrict-widget')) ||
    (cold('/plugins/ai-assistant/assets/static/ai-summary/index.js') && !!incoming.querySelector('ai-summary-widget')) ||
    (cold('/plugins/PluginContactForm/assets/static/contact-form-loader.iife.js') &&
      (to.autoForm || !!incoming.querySelector('halo-contact-form, halo-contact-form-floating, halo-contact-form-trigger')));
}

export { normalizeSeoHead } from './seo-head.ts';
