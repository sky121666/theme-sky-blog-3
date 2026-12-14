export function normalizeUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:')
      return '';
    return url.toString();
  }
  catch {
    return '';
  }
}

function decodeTextEntities(value) {
  const namedEntities = { amp: '&', apos: "'", gt: '>', lt: '<', nbsp: ' ', quot: '"' };
  return String(value || '').replace(/&#(x[\da-f]+|\d+);/gi, (match, code) => {
    const radix = String(code).toLowerCase().startsWith('x') ? 16 : 10;
    const valueText = radix === 16 ? String(code).slice(1) : String(code);
    const codePoint = Number.parseInt(valueText, radix);
    if (!Number.isFinite(codePoint) || codePoint < 0 || codePoint > 0x10ffff)
      return match;
    try {
      return String.fromCodePoint(codePoint);
    }
    catch {
      return match;
    }
  })
    .replace(/&(amp|apos|gt|lt|nbsp|quot);/gi, (match, name) => namedEntities[name.toLowerCase()] || match);
}
export function sanitizePlainText(value) { return decodeTextEntities(value).replace(/<[^>]*>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim(); }
