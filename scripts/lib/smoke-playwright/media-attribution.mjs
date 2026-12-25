import { knownStaleContentUrls } from '../known-stale-content-urls.mjs';

// Third-party payloads are exempt only as exact URLs with an exact status and
// a page-attribution proof. A host wildcard here would also hide first-party or
// unrelated media regressions on the same origin.
export const DESKTOP_LINKS_FEED_CARD = 'article.desktop-widget-card.widget--plugin-links-feed';
export const LINKS_APP_ROOT = '[data-app-root="links"]';
export const EXTERNAL_IMAGE_FAILURES = [{
  id: 'plugin-links-feed-author-logo',
  url: 'https://liyinwaihe.com/wp-content/uploads/2025/11/cropped-lywh-32x32.png',
  statuses: [404],
  resourceTypes: ['image', 'console'],
  scope: 'PluginLinks feed authorLogo rendered by the desktop links-feed widget and links app'
}];
export const EXTERNAL_IMAGE_FAILURE_IDS = new Set(EXTERNAL_IMAGE_FAILURES.map((entry) => entry.id));
// A registered cross-origin image can be blocked by ORB after the server has
// already answered. Playwright then exposes only a request failure with no
// response, so the real HTTP status has to come from the same browser CDP
// session that reported the block.
export const ORB_BLOCKED_IMAGE_ERROR = 'net::ERR_BLOCKED_BY_ORB';
export const MUSIC_AUTOPLAY_ABORT_REASON = 'plugin-music-autoplay-abort';
export const MUSIC_IFRAME_PATH = '/music';
export const NET_EASE_MEDIA_HOST = /^m\d+\.music\.126\.net$/i;
export const MEDIA_ABORT_REASON = 'media-abort-loaded-element';

export function isExternalUploadResourceError(message, staleUrls = knownStaleContentUrls) {
  if (!message || !/^Failed to load resource:/i.test(message.text())) return false;
  const url = message.location()?.url || '';
  if (!url) return false;
  try {
    return staleUrls.has(new URL(url).href);
  } catch {
    return false;
  }
}

export function requestUsesMainFrame(request, page) {
  try {
    const frame = request.frame?.();
    return Boolean(frame && frame === page.mainFrame?.());
  } catch {
    return false;
  }
}

export function mainFrameMediaRangeHeader(request, page) {
  if (request.method() !== 'GET' || request.resourceType() !== 'media' || !requestUsesMainFrame(request, page)) return '';
  try {
    const headers = request.headers?.() || {};
    return String(headers.range || headers.Range || '');
  } catch {
    return '';
  }
}

export function mediaRangeStart(rangeHeader) {
  const match = /^bytes=(\d+)-$/i.exec(String(rangeHeader || '').trim());
  const offset = match ? Number(match[1]) : NaN;
  return Number.isSafeInteger(offset) ? offset : null;
}

export function mediaRangeMatchesResponse(rangeHeader, contentRange) {
  const offset = mediaRangeStart(rangeHeader);
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(String(contentRange || '').trim());
  if (offset === null || !match) return false;
  const [, start, end, total] = match.map(Number);
  return start === offset && end >= start && total > end;
}

export function expectedExternalImageFailure(url, status, resourceType) {
  const entry = EXTERNAL_IMAGE_FAILURES.find((candidate) => candidate.url === url
    && candidate.statuses.includes(status)
    && (!resourceType || candidate.resourceTypes.includes(resourceType)));
  return entry || null;
}

// The ORB rescue is narrower than the registered exemption itself: it can only
// prove the exact registered URL, a 404 really returned by the server, one
// non-redirected image GET, and the precise ORB block reason.
export function externalImageOrbRegistration(url) {
  return expectedExternalImageFailure(url, 404, 'image');
}

export function requestFrameUrl(request) {
  try { return String(request.frame?.()?.url?.() || ''); }
  catch { return ''; }
}

export function isMusicPluginFrame(frameUrl, baseUrl) {
  try {
    const url = new URL(frameUrl, baseUrl);
    return url.origin === new URL(baseUrl).origin && url.pathname === MUSIC_IFRAME_PATH;
  } catch { return false; }
}

export function isMusicPlayRequest(urlValue, baseUrl) {
  try {
    const url = new URL(urlValue, baseUrl);
    return url.origin === new URL(baseUrl).origin && url.pathname.startsWith('/music/v1/play/');
  } catch { return false; }
}

export function isNetEaseMedia(urlValue) {
  try {
    const url = new URL(urlValue);
    return NET_EASE_MEDIA_HOST.test(url.hostname) && /\.mp3$/i.test(url.pathname);
  } catch { return false; }
}

export function isMusicLyricsRequest(urlValue, baseUrl) {
  try {
    const url = new URL(urlValue, baseUrl);
    return url.origin === new URL(baseUrl).origin && url.pathname.startsWith('/music/v1/lyrics/');
  } catch { return false; }
}

export function isMusicSearchRequest(urlValue, baseUrl) {
  try {
    const url = new URL(urlValue, baseUrl);
    return url.origin === new URL(baseUrl).origin && url.pathname.startsWith('/music/v1/search/');
  } catch { return false; }
}

export function musicRequestKey(url, type, baseUrl) {
  const isApi = (type === 'fetch' || type === 'xhr')
    && (isMusicPlayRequest(url, baseUrl) || isMusicLyricsRequest(url, baseUrl) || isMusicSearchRequest(url, baseUrl));
  const isMedia = type === 'media' && isNetEaseMedia(url);
  if (!isApi && !isMedia) return '';
  const parsed = new URL(url, baseUrl);
  return isMusicSearchRequest(url, baseUrl) ? `${parsed.pathname}${parsed.search}` : parsed.pathname;
}

// The NetEase plugin owns an iframe player. Its autoplay/prefetch requests are
// routinely cancelled by the next track or by the player being torn down, and
// Chromium reports that as ERR_ABORTED. Keep retries visible even when the
// first request never completed or the CDN changes hosts for the same media.
export function musicAutoplayAbortReason({ url, resourceType, errorText, frameUrl, hadResponse, replay, navigationStarted = false, baseUrl }) {
  if (errorText !== 'net::ERR_ABORTED') return '';
  if (!isMusicPluginFrame(frameUrl, baseUrl)) return '';
  if ((resourceType === 'fetch' || resourceType === 'xhr') && navigationStarted && isMusicSearchRequest(url, baseUrl)) {
    return MUSIC_AUTOPLAY_ABORT_REASON;
  }
  if (replay) return '';
  if (isMusicPlayRequest(url, baseUrl)) return hadResponse ? '' : MUSIC_AUTOPLAY_ABORT_REASON;
  // CDN media answers with 206 and is then cancelled when the player switches
  // tracks; the same track retried from another CDN host is covered by `replay`.
  if (resourceType === 'media' && isNetEaseMedia(url)) return MUSIC_AUTOPLAY_ABORT_REASON;
  if (resourceType === 'fetch' && isMusicLyricsRequest(url, baseUrl)) return MUSIC_AUTOPLAY_ABORT_REASON;
  return '';
}

// An image request can be aborted because the node that referenced it was
// replaced during hydration or a list re-render. That cancellation has no
// visual effect, so it is attributable only when no live element references the
// URL any more. A still-referenced but incomplete image stays a failure.
export async function attributeDetachedImageAborts(page, snapshot) {
  const candidates = (snapshot?.requestFailures || []).filter((failure) => (
    failure.resourceType === 'image' && failure.errorText === 'net::ERR_ABORTED'
  ));
  if (!candidates.length) return [];
  const urls = [...new Set(candidates.map((failure) => failure.url))];
  let report;
  try {
    report = await page.evaluate((targets) => {
      const images = [...document.querySelectorAll('img')];
      const styled = [...document.querySelectorAll('*')].filter((element) => (
        getComputedStyle(element).backgroundImage !== 'none'
      ));
      return targets.map((url) => {
        const matches = images.filter((image) => image.currentSrc === url
          || image.src === url || image.getAttribute('src') === url);
        return {
          url,
          references: matches.length,
          broken: matches.filter((image) => !image.complete || image.naturalWidth === 0).length,
          backgrounds: styled.filter((element) => (
            getComputedStyle(element).backgroundImage.includes(url)
          )).length
        };
      });
    }, urls);
  } catch {
    return [];
  }
  const byUrl = new Map(report.map((entry) => [entry.url, entry]));
  const candidateSet = new Set(candidates);
  const accepted = [];
  snapshot.requestFailures = snapshot.requestFailures.filter((failure) => {
    if (!candidateSet.has(failure)) return true;
    const entry = byUrl.get(failure.url);
    if (!entry || entry.references > 0 || entry.backgrounds > 0) return true;
    accepted.push(entry);
    snapshot.expectedErrors.push({
      kind: 'requestFailures', value: failure, reason: 'image-abort-detached-element'
    });
    return false;
  });
  return accepted;
}

// Chromium cancels reader media ranges after buffering enough data. Check the
// partial response and the article's media element before attributing the abort.
export async function attributeLoadedMediaAborts(page, snapshot) {
  const failures = snapshot?.requestFailures || [];
  const candidates = failures.filter((failure) => (
    failure.method === 'GET'
    && failure.resourceType === 'media'
    && failure.errorText === 'net::ERR_ABORTED'
    && failure.responseState === 'observed'
    && failure.responseStatus === 206
    && failure.mediaDocument > 0 && failure.mediaDocument === snapshot.mediaDocument
    && failure.mediaRangeReplay === false
    && mediaRangeMatchesResponse(failure.rangeHeader, failure.contentRange)
    && /^(audio|video)\//i.test(failure.contentType || '')
    && failure.frameUrl
  ));
  if (!candidates.length) return [];
  let pageUrl = '';
  try { pageUrl = String(page.url?.() || ''); } catch { pageUrl = ''; }
  if (!pageUrl) return [];
  let pageOrigin = '';
  let pageKey = '';
  try {
    const current = new URL(pageUrl);
    pageOrigin = current.origin;
    pageKey = `${current.origin}${current.pathname}`;
  } catch { return []; }
  const sameDocument = candidates.filter((failure) => {
    try {
      const requested = new URL(failure.url, pageUrl);
      if (requested.origin !== pageOrigin) return false;
      const frame = new URL(failure.frameUrl, pageUrl);
      return `${frame.origin}${frame.pathname}` === pageKey;
    } catch {
      return false;
    }
  });
  if (!sameDocument.length) return [];
  const urls = [...new Set(sameDocument.map((failure) => failure.url))];
  let report;
  try {
    report = await page.evaluate((targets) => {
      const elements = [...document.querySelectorAll('#article-content video, #article-content audio')];
      return targets.map((url) => {
        const matches = elements.filter((element) => element.currentSrc === url);
        const loaded = matches.filter((element) => element.error === null
          && element.readyState >= 2
          && Number.isFinite(element.duration)
          && element.duration > 0);
        return {
          url,
          references: matches.length,
          loaded: loaded.length,
          elements: matches.map((element) => ({
            tag: String(element.tagName || '').toLowerCase(),
            currentSrc: element.currentSrc,
            readyState: element.readyState,
            networkState: element.networkState,
            duration: Number.isFinite(element.duration) ? element.duration : null,
            error: element.error ? element.error.code : null
          }))
        };
      });
    }, urls);
  } catch {
    return [];
  }
  if (!Array.isArray(report)) return [];
  const byUrl = new Map(report.map((entry) => [entry.url, entry]));
  const sameDocumentSet = new Set(sameDocument);
  const accepted = [];
  snapshot.requestFailures = failures.filter((failure) => {
    if (!sameDocumentSet.has(failure)) return true;
    const entry = byUrl.get(failure.url);
    if (!entry?.loaded || entry.loaded !== entry.references) return true;
    const mediaType = failure.contentType.split('/')[0].toLowerCase();
    if (!entry.elements.some((element) => element.tag === mediaType)) return true;
    const rangeStart = mediaRangeStart(failure.rangeHeader);
    const evidence = { ...entry, rangeStart };
    accepted.push(evidence);
    snapshot.expectedErrors.push({
      kind: 'requestFailures', value: failure, reason: MEDIA_ABORT_REASON, evidence
    });
    return false;
  });
  return accepted;
}

export async function assertExternalMediaAttribution(page, snapshot) {
  const entries = (snapshot?.expectedErrors || [])
    .filter((entry) => EXTERNAL_IMAGE_FAILURE_IDS.has(entry.reason) && entry.value?.url);
  if (!entries.length) return null;
  const urls = [...new Set(entries.map((entry) => entry.value.url))];
  const report = await page.evaluate(({ targets, cardSelector, linksSelector }) => {
    const cards = [...document.querySelectorAll(cardSelector)];
    const linksRoots = [...document.querySelectorAll(linksSelector)];
    const images = [...document.querySelectorAll('img')];
    return targets.map((url) => {
      const matching = images.filter((image) => image.currentSrc === url
        || image.src === url || image.getAttribute('src') === url);
      return {
        url,
        cardCount: cards.length,
        linksRootCount: linksRoots.length,
        matchingImages: matching.length,
        insideCard: matching.filter((image) => image.closest(cardSelector)).length,
        insideLinks: matching.filter((image) => image.closest(linksSelector)).length,
        fallbackMarkers: document.querySelectorAll(
          `${cardSelector} img.wg-friends-bg.is-broken, ${cardSelector} .wg-friends-avatar .wg-friends-initial`
        ).length
      };
    });
  }, { targets: urls, cardSelector: DESKTOP_LINKS_FEED_CARD, linksSelector: LINKS_APP_ROOT });
  const unattributed = report.filter((entry) => !(
    (entry.cardCount > 0 && entry.insideCard > 0)
    || (entry.linksRootCount > 0 && entry.insideLinks > 0)
  ));
  if (unattributed.length) {
    throw new Error(`第三方图片失败缺少页面归属: ${JSON.stringify(unattributed)}`);
  }
  return report;
}

export function isIgnoredRequestFailure(request, staleUrls = knownStaleContentUrls) {
  try {
    return staleUrls.has(new URL(request.url()).href);
  } catch {
    return false;
  }
}
