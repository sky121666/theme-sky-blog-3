export interface SpringPreset {
  duration: number;
  easing: string;
}
export const SPRING_PRESETS = Object.freeze({ snappy: Object.freeze({ duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }), windowMorph: Object.freeze({ duration: 380, easing: 'linear(0, 0.009, 0.037 2.1%, 0.153 4.6%, 0.776 13.8%, 0.968 18.4%, 1.035 21.8%, 1.051 24.4%, 1.038 28.6%, 1.01 35.2%, 0.999 42%, 1)' }), popover: Object.freeze({ duration: 210, easing: 'cubic-bezier(0.34, 1.32, 0.64, 1)' }) });
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
