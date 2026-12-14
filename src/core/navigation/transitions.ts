import type { VisitScope } from './types.ts';
export const PHOTOS_SHARED_TRANSITION_NAME = 'photos-active-photo';
export const PHOTOS_SHARED_TRANSITION_CLASS = 'photos-shared-view-transition';
export const PHOTOS_TRANSITION_OWNER_ATTR = 'data-photos-view-transition-owner';
export const PHOTOS_TRANSITION_KIND_ATTR = 'data-photos-view-transition-kind';
export const PHOTOS_TRANSITION_DIRECTION_ATTR = 'data-photos-view-transition-direction';
const PHOTOS_DETAIL_VIEW = 'detail';
const PHOTOS_DETAIL_STEP_KIND = 'detail-step';
export interface PhotosSharedTransitionDescriptor {
  owner: string;
  kind: 'list-to-detail' | 'detail-step';
  direction: 'next' | 'previous' | 'neutral';
  sourcePhotoName: string;
  targetPhotoName: string;
  transitionName: string;
  currentElement: HTMLElement;
  targetElement: HTMLElement;
  targetView: string;
  elements: Set<HTMLElement>;
}
export interface PhotosSwapContext {
  descriptor: PhotosSharedTransitionDescriptor | null;
  targetPhotoName: string;
  photosPreview: HTMLImageElement | null;
  photosSidebarScrollTop: number | null;
  photosFilmstripScrollLeft: number | null;
}
let photosViewTransitionSequence = 0;
let activePhotosViewTransition: {
  descriptor: PhotosSharedTransitionDescriptor;
  transition: ViewTransition;
} | null = null;
let photosViewTransitionSettleBarrier: Promise<void> = Promise.resolve();
function findPhotosAppRoot(root: ParentNode | Element | null | undefined): HTMLElement | null {
  if (!root)
    return null;
  if ('matches' in root && typeof root.matches === 'function' && root.matches('[data-app-root="photos"]')) {
    return root as HTMLElement;
  }
  return root.querySelector?.<HTMLElement>('[data-app-root="photos"]') || null;
}
function findPhotoTransitionElement(photosRoot: HTMLElement | null, view: string, photoName: string): HTMLElement | null {
  if (!photosRoot || !photoName)
    return null;
  if (view === PHOTOS_DETAIL_VIEW) {
    const detailFigure = photosRoot.querySelector<HTMLElement>('.photos-detail-figure[data-photo-name]');
    return detailFigure?.dataset.photoName === photoName ? detailFigure : null;
  }
  const card = Array.from(photosRoot.querySelectorAll<HTMLElement>('.photo-card[data-photo-name]')).find((candidate) => candidate.dataset.photoName === photoName);
  return card?.querySelector<HTMLElement>('.photo-card-inner') || null;
}
export function isPhotoTransitionSourceReady(element: HTMLElement | null): boolean {
  if (!element)
    return false;
  const image = element.querySelector('img');
  if (!image?.complete || image.naturalWidth <= 0 || !image.currentSrc)
    return false;
  const clip = element.closest('.photos-grid-scroll');
  if (!clip)
    return true;
  const elementRect = element.getBoundingClientRect();
  const clipRect = clip.getBoundingClientRect();
  const tolerance = 1;
  return (elementRect.width > 0 &&
    elementRect.height > 0 && elementRect.top >= clipRect.top - tolerance && elementRect.left >= clipRect.left - tolerance && elementRect.right <= clipRect.right + tolerance && elementRect.bottom <= clipRect.bottom + tolerance);
}
function findDetailPhotoName(photosRoot: HTMLElement | null): string { return photosRoot?.querySelector<HTMLElement>('.photos-detail-figure[data-photo-name]')?.dataset.photoName || ''; }
function resolvePhotosDetailDirection(currentRoot: HTMLElement, targetRoot: HTMLElement, triggerElement: Element | null | undefined, sourcePhotoName: string, targetPhotoName: string): 'next' | 'previous' | 'neutral' {
  const adjacentLink = triggerElement?.closest?.('.photos-detail-adjacent-btn');
  if (adjacentLink?.matches('[rel="next"]'))
    return 'next';
  if (adjacentLink?.matches('[rel="prev"]'))
    return 'previous';
  const compareFilmstripOrder = (root: HTMLElement) => {
    const photoNames = Array.from(root.querySelectorAll<HTMLElement>('.photos-detail-neighbor[data-photo-name]')).map((item) => item.dataset.photoName || '');
    const sourceIndex = photoNames.indexOf(sourcePhotoName);
    const targetIndex = photoNames.indexOf(targetPhotoName);
    if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex)
      return '';
    return targetIndex > sourceIndex ? ('next' as const) : ('previous' as const);
  };
  return (compareFilmstripOrder(currentRoot) || compareFilmstripOrder(targetRoot) || 'neutral');
}
function centerPhotosFilmstripCurrentItem(root: ParentNode | null): void {
  const filmstrip = root?.querySelector?.<HTMLElement>('.photos-detail-neighbor-list');
  const currentItem = filmstrip?.querySelector?.<HTMLElement>('.photos-detail-neighbor.is-current');
  if (!filmstrip || !currentItem)
    return;
  const filmstripRect = filmstrip.getBoundingClientRect();
  const currentRect = currentItem.getBoundingClientRect();
  const centerDelta = (currentRect.left + currentRect.right) / 2 - (filmstripRect.left + filmstripRect.right) / 2;
  if (Math.abs(centerDelta) <= 1)
    return;
  filmstrip.scrollLeft += centerDelta;
}
function findReadyPhotosPreview(currentRoot: HTMLElement | null, targetPhotoName: string): HTMLImageElement | null {
  if (!currentRoot || !targetPhotoName)
    return null;
  const item = Array.from(currentRoot.querySelectorAll<HTMLElement>('.photo-card[data-photo-name], .photos-detail-neighbor[data-photo-name]')).find((node) => node.dataset.photoName === targetPhotoName);
  const image = item?.querySelector('img') || null;
  return image?.complete && image.naturalWidth > 0 && image.currentSrc && !image.dataset.src && !image.dataset.srcset && !image.dataset.photosThumb && !/(?:^|\/)transparent\.svg(?:[?#]|$)/.test(image.currentSrc)
    ? image
    : null;
}
function attachReadyPhotosPreview(photosRoot: HTMLElement | null, name: string, preview: HTMLImageElement | null): void {
  const figure = photosRoot?.querySelector<HTMLElement>('.photos-detail-figure[data-photo-name]');
  const original = figure?.querySelector<HTMLImageElement>('.photos-detail-image');
  if (!preview || !figure || !original || figure.dataset.photoName !== name || (original.complete && original.naturalWidth > 0)) {
    return;
  }
  preview.className = 'photos-detail-preview';
  preview.alt = '';
  preview.setAttribute('aria-hidden', 'true');
  preview.draggable = false;
  figure.prepend(preview);
}
function resolvePhotosSharedTransition(currentContainer: ParentNode, targetContainer: ParentNode, triggerElement: Element | null | undefined): PhotosSharedTransitionDescriptor | null {
  const currentRoot = findPhotosAppRoot(currentContainer);
  const targetRoot = findPhotosAppRoot(targetContainer);
  if (!currentRoot || !targetRoot)
    return null;
  const currentView = currentRoot.dataset.photosView || '';
  const targetView = targetRoot.dataset.photosView || '';
  const isListToDetail = currentView !== PHOTOS_DETAIL_VIEW && targetView === PHOTOS_DETAIL_VIEW;
  const isDetailToDetail = currentView === PHOTOS_DETAIL_VIEW && targetView === PHOTOS_DETAIL_VIEW;
  if (!isListToDetail && !isDetailToDetail)
    return null;
  const triggerPhotoName = triggerElement?.closest?.<HTMLElement>('[data-photo-name]')?.dataset.photoName || '';
  const currentDetailName = findDetailPhotoName(currentRoot);
  const targetDetailName = findDetailPhotoName(targetRoot);
  const sourcePhotoName = isDetailToDetail ? currentDetailName : triggerPhotoName || targetDetailName;
  const targetPhotoName = targetDetailName;
  if (!sourcePhotoName || !targetPhotoName)
    return null;
  if (isListToDetail && sourcePhotoName !== targetPhotoName)
    return null;
  if (isDetailToDetail && sourcePhotoName === targetPhotoName)
    return null;
  const currentElement = findPhotoTransitionElement(currentRoot, currentView, sourcePhotoName);
  const targetElement = findPhotoTransitionElement(targetRoot, targetView, targetPhotoName);
  if (!currentElement || !targetElement || !isPhotoTransitionSourceReady(currentElement))
    return null;
  const kind = isDetailToDetail ? PHOTOS_DETAIL_STEP_KIND : 'list-to-detail';
  const direction = isDetailToDetail
    ? resolvePhotosDetailDirection(currentRoot, targetRoot, triggerElement, sourcePhotoName, targetPhotoName)
    : 'neutral';
  return { owner: String(++photosViewTransitionSequence), kind, direction, sourcePhotoName, targetPhotoName, transitionName: PHOTOS_SHARED_TRANSITION_NAME, currentElement, targetElement, targetView, elements: new Set() };
}
function markPhotosSharedTransitionElement(element: HTMLElement | null, descriptor: PhotosSharedTransitionDescriptor | null): void {
  if (!element || !descriptor)
    return;
  element.setAttribute(PHOTOS_TRANSITION_OWNER_ATTR, descriptor.owner);
  element.style.viewTransitionName = descriptor.transitionName;
  descriptor.elements.add(element);
}
function beginPhotosSharedTransition(descriptor: PhotosSharedTransitionDescriptor | null): void {
  if (!descriptor || typeof document === 'undefined')
    return;
  const root = document.documentElement;
  root.classList.add(PHOTOS_SHARED_TRANSITION_CLASS);
  root.setAttribute(PHOTOS_TRANSITION_OWNER_ATTR, descriptor.owner);
  root.setAttribute(PHOTOS_TRANSITION_KIND_ATTR, descriptor.kind);
  root.setAttribute(PHOTOS_TRANSITION_DIRECTION_ATTR, descriptor.direction);
  markPhotosSharedTransitionElement(descriptor.currentElement, descriptor);
}
function markPhotosSharedTransitionTarget(contentContainer: ParentNode | null, descriptor: PhotosSharedTransitionDescriptor | null): void {
  if (!contentContainer || !descriptor)
    return;
  const targetRoot = findPhotosAppRoot(contentContainer);
  const targetElement = findPhotoTransitionElement(targetRoot, descriptor.targetView, descriptor.targetPhotoName);
  markPhotosSharedTransitionElement(targetElement, descriptor);
}
export function cleanupPhotosSharedTransition(descriptor: PhotosSharedTransitionDescriptor | null): void {
  if (!descriptor || typeof document === 'undefined')
    return;
  descriptor.elements.forEach((element) => {
    if (element.getAttribute(PHOTOS_TRANSITION_OWNER_ATTR) !== descriptor.owner)
      return;
    element.removeAttribute(PHOTOS_TRANSITION_OWNER_ATTR);
    element.style.removeProperty('view-transition-name');
    if (element.style.length === 0)
      element.removeAttribute('style');
  });
  const root = document.documentElement;
  if (root.getAttribute(PHOTOS_TRANSITION_OWNER_ATTR) === descriptor.owner) {
    root.removeAttribute(PHOTOS_TRANSITION_OWNER_ATTR);
    root.removeAttribute(PHOTOS_TRANSITION_KIND_ATTR);
    root.removeAttribute(PHOTOS_TRANSITION_DIRECTION_ATTR);
    root.classList.remove(PHOTOS_SHARED_TRANSITION_CLASS);
  }
}
export function cancelActivePhotosViewTransition(): Promise<void> {
  const active = activePhotosViewTransition;
  if (active) {
    activePhotosViewTransition = null;
    try {
      active.transition?.skipTransition?.();
    }
    catch { }
    cleanupPhotosSharedTransition(active.descriptor);
  }
  return photosViewTransitionSettleBarrier;
}
export function preparePhotosSwapContext(params: {
  scope: VisitScope;
  currentAppId: string;
  incomingAppId: string;
  currentDoc?: Document;
  incomingDoc?: Document;
  triggerElement?: Element | null;
}): PhotosSwapContext | null {
  if (typeof document === 'undefined')
    return null;
  if (params.scope !== 'content' || params.currentAppId !== 'photos' || params.incomingAppId !== 'photos') {
    return null;
  }
  const currentDoc = params.currentDoc || document;
  const incomingDoc = params.incomingDoc;
  if (!incomingDoc)
    return null;
  const currentContainer = currentDoc.querySelector('[data-window-content-root]');
  const incomingContainer = incomingDoc.querySelector('[data-window-content-root]');
  if (!currentContainer || !incomingContainer)
    return null;
  const photosSidebarScrollTop = currentContainer.querySelector<HTMLElement>('[data-app-root="photos"] > .photos-sidebar')?.scrollTop ?? null;
  const photosFilmstripScrollLeft = currentContainer.querySelector<HTMLElement>('.photos-detail-neighbor-list')?.scrollLeft ?? null;
  const currentPhotosRoot = findPhotosAppRoot(currentContainer);
  const incomingPhotosRoot = findPhotosAppRoot(incomingContainer);
  const targetPhotoName = findDetailPhotoName(incomingPhotosRoot);
  const photosPreview = targetPhotoName ? findReadyPhotosPreview(currentPhotosRoot, targetPhotoName) : null;
  const reduceMotion = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  const canStartViewTransition = typeof (document as Document & {
    startViewTransition?: unknown;
  }).startViewTransition === 'function';
  const descriptor = photosPreview && canStartViewTransition && !reduceMotion
    ? resolvePhotosSharedTransition(currentContainer, incomingContainer, params.triggerElement)
    : null;
  return { descriptor, targetPhotoName, photosPreview, photosSidebarScrollTop, photosFilmstripScrollLeft };
}
export function applyPostSwapPhotosContinuity(doc: Document, context: PhotosSwapContext | null): void {
  if (!context)
    return;
  const contentContainer = doc.querySelector('[data-window-content-root]');
  if (!contentContainer)
    return;
  const root = findPhotosAppRoot(contentContainer);
  // The generic titlebar can still say "图库" at snapshot time. Use the same
  // detail metadata Alpine will pick up after the transition callback.
  if (root?.dataset.photosView === PHOTOS_DETAIL_VIEW) {
    const title = doc.querySelector('[data-window-title]');
    const subtitle = doc.querySelector('[data-window-subtitle]');
    if (title && root.dataset.photosChromeTitle) title.textContent = root.dataset.photosChromeTitle;
    if (subtitle) subtitle.textContent = root.dataset.photosChromeSubtitle ?? '';
  }
  if (context.photosPreview && context.targetPhotoName) {
    attachReadyPhotosPreview(root, context.targetPhotoName, context.photosPreview);
  }
  if (typeof context.photosSidebarScrollTop === 'number' && Number.isFinite(context.photosSidebarScrollTop)) {
    const nextPhotosSidebar = contentContainer.querySelector<HTMLElement>('[data-app-root="photos"] > .photos-sidebar');
    if (nextPhotosSidebar)
      nextPhotosSidebar.scrollTop = context.photosSidebarScrollTop;
  }
  if (typeof context.photosFilmstripScrollLeft === 'number' && Number.isFinite(context.photosFilmstripScrollLeft)) {
    const nextFilmstrip = contentContainer.querySelector<HTMLElement>('.photos-detail-neighbor-list');
    if (nextFilmstrip)
      nextFilmstrip.scrollLeft = context.photosFilmstripScrollLeft;
  }
  if (context.descriptor) {
    centerPhotosFilmstripCurrentItem(contentContainer);
    markPhotosSharedTransitionTarget(contentContainer, context.descriptor);
  }
}
export async function runWithPhotosViewTransition(context: PhotosSwapContext | null, performDomSwap: () => void | Promise<void>): Promise<void> {
  const descriptor = context?.descriptor || null;
  const startVT = typeof document !== 'undefined'
    ? (document as Document & {
      startViewTransition?: (cb: () => void | Promise<void>) => ViewTransition;
    }).startViewTransition
    : undefined;
  if (!descriptor || typeof startVT !== 'function') {
    await performDomSwap();
    return;
  }
  beginPhotosSharedTransition(descriptor);
  let transition: ViewTransition;
  try {
    transition = startVT.call(document, async () => { await performDomSwap(); });
  }
  catch (error) {
    cleanupPhotosSharedTransition(descriptor);
    throw error;
  }
  activePhotosViewTransition = { descriptor, transition };
  const transitionLifecycle = Promise.resolve(transition.finished).catch(() => { }).then(() => {
    if (activePhotosViewTransition?.descriptor.owner === descriptor.owner) {
      activePhotosViewTransition = null;
    }
    cleanupPhotosSharedTransition(descriptor);
  });
  const previousBarrier = photosViewTransitionSettleBarrier;
  photosViewTransitionSettleBarrier = Promise.all([previousBarrier, transitionLifecycle]).then(() => { });
  await Promise.resolve(transition.updateCallbackDone);
}
export function setDocumentNavigationBusyState(busy: boolean, scope?: VisitScope, doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): void {
  const root = doc?.documentElement;
  if (!root)
    return;
  if (busy) {
    root.dataset.swupBusy = 'true';
    if (scope)
      root.dataset.swupScope = scope;
  }
  else {
    delete root.dataset.swupBusy;
    delete root.dataset.swupScope;
  }
}
