export interface MediaLikeElement {
  complete?: boolean;
  naturalWidth?: number;
  src?: string;
  currentSrc?: string;
  dataset?: Record<string, string | undefined>;
  getAttribute?: (name: string) => string | null;
  decode?: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void, options?: AddEventListenerOptions) => void;
}
export function bindOpticalMediaReveal(
  root: { querySelectorAll?: (selector: string) => Iterable<MediaLikeElement> } | null | undefined,
  signal?: AbortSignal
): void {
  if (!root || typeof root.querySelectorAll !== 'function' || signal?.aborted) return;
  const images = root.querySelectorAll('.sky-media-frame img, img[data-optical-reveal]');
  for (const img of images) {
    if (!img || !img.dataset || img.dataset.mediaReady) continue;
    const hasActiveSrc = Boolean(img.getAttribute?.('src') || img.currentSrc || img.src);
    if (!hasActiveSrc && (img.dataset.src || img.dataset.srcset)) continue;
    if (img.complete) {
      if ((img.naturalWidth ?? 0) > 0) {
        img.dataset.mediaReady = 'instant';
        continue;
      }
      if (hasActiveSrc) {
        img.dataset.mediaReady = 'error';
        continue;
      }
    }
    img.dataset.mediaReady = 'loading';
    const markRevealed = () => {
      if (signal?.aborted || !img.dataset) return;
      img.dataset.mediaReady = 'revealed';
    };
    const markFailed = () => {
      if (signal?.aborted || !img.dataset) return;
      img.dataset.mediaReady = (img.naturalWidth ?? 0) > 0 ? 'revealed' : 'error';
    };
    if (typeof img.decode === 'function') {
      img.decode().then(markRevealed, markFailed);
    } else if (typeof img.addEventListener === 'function') {
      img.addEventListener('load', markRevealed, { once: true, signal });
      img.addEventListener('error', markFailed, { once: true, signal });
    } else {
      markRevealed();
    }
  }
}
export function bindCollapsibleSubheader(
  scrollEl: HTMLElement | null | undefined,
  headerEl: HTMLElement | null | undefined,
  signal?: AbortSignal,
  thresholdPx = 20
): void {
  if (!scrollEl || !headerEl || signal?.aborted) return;
  const sync = () => {
    const condensed = scrollEl.scrollTop > thresholdPx;
    if (condensed) headerEl.dataset.condensed = 'true';
    else delete headerEl.dataset.condensed;
  };
  sync();
  scrollEl.addEventListener('scroll', sync, { passive: true, signal });
}
