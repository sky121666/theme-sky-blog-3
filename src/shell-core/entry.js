import '../shell/desktop-shell/entry-main.js';

export function captureColdMermaidSources(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc?.querySelectorAll) return 0;
  let captured = 0;
  for (const node of doc.querySelectorAll('text-diagram[data-type="mermaid"], .mermaid:not(svg)')) {
    if (String(node.tagName || '').toLowerCase() === 'svg') continue;
    if (node.dataset?.docsmeMermaidSource || node.querySelector?.('svg')) continue;
    const source = (node.getAttribute?.('data-content') || node.textContent || '').trim();
    if (source) {
      node.dataset.docsmeMermaidSource = source;
      captured += 1;
    }
  }
  return captured;
}

if (typeof window !== 'undefined') {
  captureColdMermaidSources();
  window.__THEME_SHELL_CORE_LOADED__ = true;
}
