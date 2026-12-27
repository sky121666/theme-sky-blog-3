export const PJAX_INERT_PLUGIN_SCRIPT_PREFIXES = Object.freeze([
  '/plugins/text-diagram/assets/static/mermaid.min.js',
  '/plugins/plugin-katex/assets/static/katex.min.js'
]);

export function isInertPjaxPluginScript(script) {
  return script?.dataset?.skyInertPluginScript === 'true';
}

export function matchesPjaxInertPluginScript(script) {
  const raw = script?.getAttribute?.('src') || script?.src || '';
  if (!raw) return false;
  return PJAX_INERT_PLUGIN_SCRIPT_PREFIXES.some((prefix) => raw.includes(prefix));
}

export function markInertPjaxPluginScripts(root) {
  if (!root?.querySelectorAll) return 0;
  let marked = 0;
  for (const script of root.querySelectorAll('script[src]')) {
    if (script.closest?.('head') || script.dataset?.docsmePluginRuntime) continue;
    if (!matchesPjaxInertPluginScript(script)) continue;
    script.dataset.skyInertPluginScript = 'true';
    marked += 1;
  }
  return marked;
}
