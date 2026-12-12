/* @halo-contract plugin=seo-tools surface=script-injection,custom:seo-head contract=1.11.1 */
// Swup compares serialized tags. Remove only theme fallbacks shadowed by a
// non-empty server value, never repeated plugin values or multi-image groups.
export function normalizeSeoHead(head: HTMLHeadElement) {
  for (const key of ['description', 'og:url', 'og:site_name']) {
    const selector = key === 'description' ? 'meta[name="description"]' : `meta[property="${key}"]`;
    if ([...head.querySelectorAll<HTMLMetaElement>(selector)].some(node =>
      !node.hasAttribute('data-theme-seo-fallback') && node.content.trim())) {
      head.querySelectorAll(`${selector}[data-theme-seo-fallback="${key}"]`).forEach(node => node.remove());
    }
  }
  for (const node of head.querySelectorAll<HTMLMetaElement>('meta[name="twitter:creator"], meta[name="twitter:site"]')) {
    if (/^(?:@(?:null|undefined|none)$|https?:\/\/)/i.test(node.content.trim())) node.remove();
  }

  const links = head.querySelectorAll('link[rel="canonical"]');
  const href = links[0]?.getAttribute('href');
  if (links.length !== 1 || !href || head.querySelector('#theme-seo-fallback-config')?.getAttribute('data-canonical') !== href)
    return;
  let canonical: URL;
  try { canonical = new URL(href); } catch { return; }
  if (!/^https?:$/.test(canonical.protocol) || canonical.username || canonical.password || canonical.hash ||
    (canonical.search && (!/^\?p=[1-9]\d*$/.test(canonical.search) || !Number.isSafeInteger(Number(canonical.search.slice(3))))))
    return;

  // Only repair identity fields of the current collection. Article links,
  // nested entities, alternate pages and other origins are not ours to edit.
  for (const script of head.querySelectorAll('script[type="application/ld+json"]')) {
    let data;
    try { data = JSON.parse(script.textContent || ''); } catch { continue; }
    let changed = false;
    for (const node of [data].flat()) {
      for (const entry of [node, node?.['@graph']].flat()) {
        if (![entry?.['@type']].flat().includes('CollectionPage')) continue;
        const keys = ['url', 'mainEntityOfPage'].filter(key => Object.hasOwn(entry, key));
        const ids = keys.map(key => typeof entry[key] === 'string' ? entry[key] : entry[key]?.['@id']);
        if (!ids.every(id => {
          if (typeof id !== 'string') return false;
          try {
            const url = new URL(id);
            return !url.username && !url.password && !url.hash && url.origin === canonical.origin &&
              url.pathname.replace(/^\/{2,}/, '/') === canonical.pathname && (!url.search || url.search === canonical.search);
          } catch { return false; }
        })) continue;
        keys.forEach((key, i) => {
          if (ids[i] === href) return;
          if (typeof entry[key] === 'string') entry[key] = href;
          else entry[key]['@id'] = href;
          changed = true;
        });
      }
    }
    if (changed) script.textContent = JSON.stringify(data);
  }
}
