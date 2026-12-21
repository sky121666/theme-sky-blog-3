export function isPlaceholderImageSrc(src) {
  const value = src?.trim() || '';
  if (!value || /(?:^|\/)transparent\.svg(?:[?#]|$)/i.test(value)) return true;
  if (!/^data:image\/svg\+xml[;,]/i.test(value)) return false;
  const [header, payload] = value.split(/,(.*)/s);
  if (!payload) return true;
  try {
    const svg = /;base64/i.test(header) ? atob(payload) : decodeURIComponent(payload);
    return /^\s*<svg\b[^>]*?(?:\/>|>\s*<\/svg>)\s*$/i.test(svg);
  } catch {
    return false;
  }
}

export function prepareRichTextImages(container, { preserveFirstImage = false } = {}) {
  const counts = { processed: 0, eager: 0, lazy: 0 };
  if (!container?.querySelectorAll) return counts;

  let firstPending = preserveFirstImage;
  for (const img of container.querySelectorAll('img')) {
    if (img.closest?.('script, style, textarea, template, noscript') || img.hasAttribute?.('data-no-lazy')) continue;

    const hasRealSource = !isPlaceholderImageSrc(img.getAttribute('src'))
      || !isPlaceholderImageSrc(img.getAttribute('srcset'));
    if (!hasRealSource) continue;

    const first = firstPending;
    if (first) firstPending = false;
    if (!img.hasAttribute('loading')) img.setAttribute('loading', first ? 'eager' : 'lazy');
    if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');
    counts.processed += 1;
    const loading = img.getAttribute('loading').toLowerCase();
    if (loading === 'eager' || loading === 'lazy') counts[loading] += 1;
  }
  return counts;
}

export function prepareRichTextHtml(html, options = {}) {
  if (typeof html !== 'string' || !html || typeof document === 'undefined' || !document?.createElement) return html;
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  prepareRichTextImages(tpl.content, options);
  return tpl.innerHTML;
}

export function prepareDocumentRichTextMedia(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc?.querySelectorAll) return;
  const containers = doc.querySelectorAll(
    '#article-content, #content.docsme-article, .moment-content, .moments-detail-content, .moment-feed-body, '
    + '.shop-product-content > div:first-child, .author-moment-preview-body'
  );
  for (const container of containers) {
    const preserveFirstImage = container.id === 'content'
      || (container.id === 'article-content' && !doc.querySelector('.post-cover img, .post-cover-media img, .post-hero-cover img'));
    prepareRichTextImages(container, { preserveFirstImage });
    container.setAttribute('data-swup-post-native-media', 'true');
  }
}
