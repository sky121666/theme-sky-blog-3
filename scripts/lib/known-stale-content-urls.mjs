// Only explicitly listed legacy content URLs may be downgraded to warnings.
export const knownStaleContentUrls = new Set(
  (process.env.SKY_KNOWN_STALE_CONTENT_URLS || '').split(/[,\r\n]/).map(url => url.trim()).filter(Boolean)
);
