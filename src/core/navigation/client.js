export const SKY_VISIT_START_EVENT = 'sky:visit:start';
export const SKY_VISIT_READY_EVENT = 'sky:visit:ready';
export const SKY_VISIT_END_EVENT = 'sky:visit:end';
export const SKY_VISIT_ABORT_EVENT = 'sky:visit:abort';
const coveredUnloadEvents = new WeakMap();
export function markNativeBeforeUnloadCovered(event, guardId) {
  if (!event || !guardId)
    return;
  let bucket = coveredUnloadEvents.get(event);
  if (!bucket) {
    bucket = new Set();
    coveredUnloadEvents.set(event, bucket);
  }
  bucket.add(guardId);
}
export function isCoveredNativeBeforeUnload(event, guardId) {
  if (!event)
    return false; const bucket = coveredUnloadEvents.get(event); if (!bucket)
    return false; return guardId ? bucket.has(guardId) : bucket.size > 0;
}
const pendingGuards = new Map();
let boundEngine = null;
export function bindNavigationEngine(engine) {
  boundEngine = engine || null;
  if (!boundEngine?.registerLeaveGuard)
    return;
  for (const [guard, state] of pendingGuards.entries()) {
    state.unsubscribe?.();
    state.unsubscribe = boundEngine.registerLeaveGuard(guard);
  }
}
export function isNavigationReady() { return Boolean(boundEngine?.isReady?.() || (typeof window !== 'undefined' && (typeof window.__SKY_NAVIGATE__ === 'function' || typeof window.__SKY_SUBMIT_FORM__ === 'function'))); }
export function registerLeaveGuard(guard) {
  const entry = { unsubscribe: boundEngine?.registerLeaveGuard ? boundEngine.registerLeaveGuard(guard) : null };
  pendingGuards.set(guard, entry);
  return () => {
    const existing = pendingGuards.get(guard);
    pendingGuards.delete(guard);
    existing?.unsubscribe?.();
  };
}
export function updateLocalHistory(urlLike, extraState, mode = 'push') {
  if (boundEngine?.updateLocalHistory) {
    boundEngine.updateLocalHistory(urlLike, extraState, mode);
    return;
  }
  if (typeof window === 'undefined')
    return;
  const target = new URL(urlLike, window.location.href);
  const nextState = {
    ...(window.history.state && typeof window.history.state === 'object' ? window.history.state : {}),
    url: `${target.pathname}${target.search}${target.hash}`,
    random: Math.random(), source: 'swup',
    __skyScrollKey: `sky-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    ...(extraState || {})
  };
  if (mode === 'replace') {
    window.history.replaceState(nextState, '', target.href);
  }
  else {
    window.history.pushState(nextState, '', target.href);
  }
}
export async function navigate(urlLike, options = {}) {
  if (boundEngine?.navigate) {
    return boundEngine.navigate(urlLike, options);
  }
  if (typeof window === 'undefined')
    return false;
  if (typeof window.__SKY_NAVIGATE__ === 'function') {
    return window.__SKY_NAVIGATE__(urlLike, options);
  }
  const target = new URL(urlLike, window.location.href);
  window.location.assign(target.href);
  return false;
}
export function submitFormVisit(form, submitter = null, preCapturedFormData = null) {
  if (boundEngine?.submitFormVisit) {
    return boundEngine.submitFormVisit(form, submitter, preCapturedFormData);
  }
  if (typeof window !== 'undefined' && typeof window.__SKY_SUBMIT_FORM__ === 'function') {
    return window.__SKY_SUBMIT_FORM__(form, submitter, preCapturedFormData);
  }
  return Promise.resolve(false);
}
