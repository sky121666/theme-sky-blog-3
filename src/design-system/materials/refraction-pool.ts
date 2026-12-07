export interface RefractionEnv { userAgent: string; maxTouchPoints: number; innerWidth: number; }
export interface RefractionPoolHandle { setWindowInteracting(active: boolean): void; destroy(): void; }
const FILTER_SVG_ID = 'sky-macos27-refraction-svg'; export function isChromiumDesktopForRefraction(env?: Partial<RefractionEnv>): boolean { const ua = env?.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const touchPoints = env?.maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0); const width = env?.innerWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 0);
  if (!ua || width < 768 || touchPoints > 1) return false;
  if (/Mobile|Android|iPhone|iPad|iPod|Firefox\//i.test(ua)) return false;
  const isChromium = /(?:Chrome|Chromium|Edg)\/\d+/i.test(ua); const isPureSafari = /Safari\/\d+/i.test(ua) && !isChromium; return isChromium && !isPureSafari; }
export function initRefractionPool(options?: { doc?: any; env?: Partial<RefractionEnv>; }): RefractionPoolHandle { const doc = options?.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!doc || !doc.documentElement || !doc.body) { return { setWindowInteracting() {}, destroy() {} }; }
  const supported = isChromiumDesktopForRefraction(options?.env); let svgNode: any = null; let interactionCount = 0; if (supported) { svgNode = doc.getElementById?.(FILTER_SVG_ID) || null;
    if (!svgNode && typeof doc.createElementNS === 'function') {
      svgNode = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svgNode.setAttribute('id', FILTER_SVG_ID); svgNode.setAttribute('width', '0'); svgNode.setAttribute('height', '0'); svgNode.setAttribute('aria-hidden', 'true'); if (svgNode.style) { svgNode.style.position = 'fixed';
        svgNode.style.pointerEvents = 'none'; }
      svgNode.innerHTML = `<defs>
        <filter id="sky-macos27-edge-refraction" x="-4%" y="-4%" width="108%" height="108%" color-interpolation-filters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="1" seed="7" result="lensNoise" />
          <feDisplacementMap in="SourceGraphic" in2="lensNoise" scale="3.5" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>`;
      doc.body.appendChild(svgNode); }
    if (doc.documentElement.dataset) { doc.documentElement.dataset.refractionReady = 'true'; } }
  return { setWindowInteracting(active: boolean) { if (!doc.documentElement?.dataset) return; if (active) { interactionCount += 1; doc.documentElement.dataset.windowInteracting = 'true'; } else {
        interactionCount = Math.max(0, interactionCount - 1); if (interactionCount === 0) { delete doc.documentElement.dataset.windowInteracting; } } }, destroy() { interactionCount = 0; if (doc.documentElement?.dataset) {
        delete doc.documentElement.dataset.refractionReady; delete doc.documentElement.dataset.windowInteracting; }
      svgNode?.remove?.(); svgNode = null; } }; }
