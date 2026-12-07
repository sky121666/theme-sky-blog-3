export interface MediaLikeElement { complete?: boolean; naturalWidth?: number; dataset?: Record<string, string | undefined>; decode?: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void, options?: AddEventListenerOptions) => void; }
export function bindOpticalMediaReveal( root: { querySelectorAll?: (selector: string) => Iterable<MediaLikeElement> } | null | undefined, signal?: AbortSignal ): void {
  if (!root || typeof root.querySelectorAll !== 'function' || signal?.aborted) return; const images = root.querySelectorAll('.sky-media-frame img, img[data-optical-reveal]'); for (const img of images) {
    if (!img || !img.dataset || img.dataset.mediaReady) continue; if (img.complete && (img.naturalWidth ?? 0) > 0) { img.dataset.mediaReady = 'instant'; continue; }
    img.dataset.mediaReady = 'loading'; const markRevealed = () => { if (signal?.aborted || !img.dataset) return; img.dataset.mediaReady = 'revealed'; }; if (typeof img.decode === 'function') {
      img.decode().then(markRevealed, markRevealed); } else if (typeof img.addEventListener === 'function') { img.addEventListener('load', markRevealed, { once: true, signal });
      img.addEventListener('error', markRevealed, { once: true, signal }); } else { markRevealed(); } } }
export function bindCollapsibleSubheader( scrollEl: HTMLElement | null | undefined, headerEl: HTMLElement | null | undefined, signal?: AbortSignal, thresholdPx = 20 ): void {
  if (!scrollEl || !headerEl || signal?.aborted) return; const sync = () => { const condensed = scrollEl.scrollTop > thresholdPx; if (condensed) headerEl.dataset.condensed = 'true';
    else delete headerEl.dataset.condensed; }; sync(); scrollEl.addEventListener('scroll', sync, { passive: true, signal }); }
