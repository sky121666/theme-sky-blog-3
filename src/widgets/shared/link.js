const IGNORED_PROTOCOLS = ['mailto:', 'tel:', 'javascript:'];
export function isWidgetInternalHref(href) {
  if (!href || href === '#')
    return false;
  for (const proto of IGNORED_PROTOCOLS) {
    if (href.startsWith(proto))
      return false;
  }
  try {
    const url = new URL(href, window.location.origin);
    return url.origin === window.location.origin;
  }
  catch (_error) {
    return false;
  }
}
export function buildWidgetPjaxLink({ href, className = '', attrs = '', innerHtml, disabled = false }) {
  if (!href || href === '#') {
    const cls = className || '';
    return `<span class="${cls}"${attrs ? ' ' + attrs : ''}>${innerHtml}</span>`;
  }
  if (disabled) {
    return `<span class="${className}"${attrs ? ' ' + attrs : ''}>${innerHtml}</span>`;
  }
  // Halo would otherwise serve the active theme on the next page of a preview.
  const search = globalThis.window?.location?.search;
  if (search?.includes('preview-theme=') && !href.startsWith('#') && !href.includes('preview-theme=') && isWidgetInternalHref(href)) {
    const theme = new URLSearchParams(search).get('preview-theme');
    if (theme) {
      const i = href.indexOf('#');
      const path = i < 0 ? href : href.slice(0, i);
      href = `${path}${path.includes('?') ? '&amp;' : '?'}preview-theme=${encodeURIComponent(theme)}${i < 0 ? '' : href.slice(i)}`;
    }
  }
  const classAttr = className ? ` class="${className}"` : '';
  return `<a${classAttr} href="${href}"${attrs ? ' ' + attrs : ''}>${innerHtml}</a>`;
}
export function buildWidgetExternalLink({ href, className = '', attrs = '', innerHtml }) {
  return `<a class="${className}" href="${href}" target="_blank" rel="noopener noreferrer"${attrs ? ' ' + attrs : ''}>${innerHtml}</a>`;
}
