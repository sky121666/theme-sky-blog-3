import type { VisitScope, WindowProtocolSnapshot } from './types.ts';
const BODY_PROTOCOL_KEYS = ['errorPage', 'pageMode', 'pageApp', 'appId', 'windowVariant', 'windowMetricsKey'] as const;
export interface ContainerStateInput {
  pageMode: string;
  windowVariant: string;
  appId: string;
  errorPage?: boolean;
  hasContentRoot: boolean;
  hasMomentsFeed: boolean;
}
export function isMomentsTagFeedUrl(url: URL): boolean { return (url.pathname === '/moments' && !url.hash && [...url.searchParams.keys()].every((key) => key === 'tag') && url.searchParams.getAll('tag').length <= 1); }
export function readWindowProtocol(doc: Document): WindowProtocolSnapshot {
  const body = doc?.body;
  const dataset = (body?.dataset || {}) as Record<string, string | undefined>;
  const appId = String(dataset.appId || dataset.pageApp || '').trim();
  const pageMode = String(dataset.pageMode || '').trim();
  const windowVariant = String(dataset.windowVariant || '').trim();
  const title = String(doc?.title || '').trim();
  const windowTitle = String(doc?.querySelector?.('[data-window-title]')?.textContent || '').trim() || title;
  const windowSubtitle = String(doc?.querySelector?.('[data-window-subtitle]')?.textContent || '').trim();
  return {
    pageMode,
    windowVariant, appId, errorPage: dataset.errorPage === 'true', windowMetricsKey: String(dataset.windowMetricsKey || '').trim(), title, windowTitle, windowSubtitle, hasFrameRoot: Boolean(doc?.querySelector?.('#window-frame-root')),
    hasContentRoot: doc?.querySelectorAll?.('[data-window-content-root]')?.length === 1, hasMomentsFeed: Boolean(doc?.querySelector?.('.moments-app--feed[data-app-root="moments"] [data-moments-feed-content]'))
  };
}
export function isAuthOrNonWindowDocument(protocol: WindowProtocolSnapshot, urlLike: string): boolean {
  if (protocol.pageMode === 'auth' || protocol.appId === 'auth')
    return true;
  if (!protocol.hasFrameRoot)
    return true;
  try {
    const pathname = new URL(urlLike, 'https://localhost').pathname;
    if (/^\/(?:login|logout|signup|password-reset|oauth2|console|uc)(?:\/|$)/i.test(pathname)) {
      return true;
    }
  }
  catch {
    return true;
  }
  return false;
}
export function resolveVisitContainers(params: {
  from: ContainerStateInput;
  to: ContainerStateInput;
  fromUrl: URL;
  toUrl: URL;
}): {
  scope: VisitScope;
  containers: string[];
} {
  const { from, to, fromUrl, toUrl } = params;
  if (from.appId === 'moments' && to.appId === 'moments' && from.hasMomentsFeed && to.hasMomentsFeed && fromUrl.origin === toUrl.origin && isMomentsTagFeedUrl(fromUrl) && isMomentsTagFeedUrl(toUrl)) {
    return {
      scope: 'moments-feed',
      containers: ['[data-moments-feed-content]']
    };
  }
  const fromIsWindow = from.pageMode !== 'browser-home' && from.pageMode !== 'desktop' && Boolean(from.windowVariant) && from.windowVariant !== 'none';
  const toIsWindow = to.pageMode !== 'browser-home' && to.pageMode !== 'desktop' &&
    Boolean(to.windowVariant) && to.windowVariant !== 'none';
  if (fromIsWindow && toIsWindow && !from.errorPage && !to.errorPage && from.windowVariant === to.windowVariant && from.hasContentRoot && to.hasContentRoot) {
    return {
      scope: 'content', containers: ['[data-window-content-root]']
    };
  }
  return { scope: 'window', containers: ['#window-frame-root'] };
}
export interface AppliedWindowProtocol extends WindowProtocolSnapshot {
  syncedTitlebar: Element | null;
}
export function syncIncomingProtocolToDom(currentDoc: Document, incomingDoc: Document, scope: VisitScope, options: {
  preservePhotosDetailTitlebar?: boolean;
} = {}): AppliedWindowProtocol {
  const nextProtocol = readWindowProtocol(incomingDoc);
  const currentBody = currentDoc.body;
  const incomingBody = incomingDoc.body;
  let syncedTitlebar: Element | null = null;
  if (currentBody && incomingBody) {
    for (const key of BODY_PROTOCOL_KEYS) {
      const value = incomingBody.dataset[key];
      if (value !== undefined && value !== null) {
        currentBody.dataset[key] = value;
      }
      else {
        delete currentBody.dataset[key];
      }
    }
  }
  if (nextProtocol.title) {
    currentDoc.title = nextProtocol.title;
  }
  if (scope === 'content') {
    const currentTitlebar = currentDoc.querySelector('[data-window-titlebar]');
    const incomingTitlebar = incomingDoc.querySelector('[data-window-titlebar]');
    if (currentTitlebar && incomingTitlebar && !options.preservePhotosDetailTitlebar) {
      const alpine = typeof window !== 'undefined'
        ? (window as Window & {
          Alpine?: {
            destroyTree?: (el: Element) => void;
          };
        }).Alpine
        : undefined;
      alpine?.destroyTree?.(currentTitlebar);
      const imported = currentDoc.importNode(incomingTitlebar, true);
      currentTitlebar.replaceWith(imported);
      syncedTitlebar = imported;
    }
    else {
      const titleEl = currentDoc.querySelector('[data-window-title]');
      if (titleEl && nextProtocol.windowTitle) {
        titleEl.textContent = nextProtocol.windowTitle;
      }
      const subtitleEl = currentDoc.querySelector('[data-window-subtitle]');
      if (subtitleEl) {
        subtitleEl.textContent = nextProtocol.windowSubtitle;
      }
    }
  }
  else if (scope === 'moments-feed') {
    const titleEl = currentDoc.querySelector('[data-window-title]');
    if (titleEl && nextProtocol.windowTitle) {
      titleEl.textContent = nextProtocol.windowTitle;
    }
    const subtitleEl = currentDoc.querySelector('[data-window-subtitle]');
    if (subtitleEl) {
      subtitleEl.textContent = nextProtocol.windowSubtitle;
    }
  }
  if (scope === 'moments-feed') {
    const currentTags = currentDoc.querySelector('.moments-app--feed .moments-tags');
    const incomingTags = incomingDoc.querySelector('.moments-app--feed .moments-tags');
    if (currentTags && incomingTags) {
      currentTags.innerHTML = incomingTags.innerHTML;
    }
  }
  return { ...nextProtocol, syncedTitlebar };
}
