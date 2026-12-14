export type VisitScope = 'window' | 'content' | 'moments-feed' | 'local';
export type VisitTrigger = 'click' | 'popstate' | 'programmatic' | 'form';
export interface NavigateOptions {
  history?: 'push' | 'replace';
  scopeHint?: VisitScope;
  sourceEl?: Element | null;
  skipGuards?: boolean;
}
export interface LeaveGuardContext {
  fromUrl: URL;
  toUrl: URL;
  trigger: VisitTrigger;
  commentPageHistory?: boolean;
}
export type LeaveGuard = (ctx: LeaveGuardContext) => boolean | Promise<boolean>;
export interface StructuredLeaveGuard<TSnapshot = unknown> {
  id: string;
  capture: () => TSnapshot;
  allow: (snapshot: TSnapshot, ctx: LeaveGuardContext) => boolean | Promise<boolean>;
  isUnchanged?: (snapshot: TSnapshot) => boolean;
  commit?: (snapshot: TSnapshot, ctx: LeaveGuardContext) => void;
}
export interface WindowProtocolSnapshot {
  pageMode: string;
  windowVariant: string;
  appId: string;
  errorPage: boolean;
  windowMetricsKey: string;
  title: string;
  windowTitle: string;
  windowSubtitle: string;
  hasFrameRoot: boolean;
  hasContentRoot: boolean;
  hasMomentsFeed: boolean;
}
export interface SkyVisitStartDetail {
  fromUrl: string;
  toUrl: string;
  scope: VisitScope;
  trigger: VisitTrigger;
  sourceEl?: Element | null;
}
export interface SkyVisitDetail {
  fromUrl: string;
  toUrl: string;
  scope: VisitScope;
  pageMode: string;
  windowVariant: string;
  appId: string;
  signal: AbortSignal;
  incomingDocument?: Document;
}
export interface FetchPageRequestOptions {
  method?: string;
  body?: BodyInit | null;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}
export interface FetchPageResult {
  status: number;
  url: string;
  html: string;
  headers?: Record<string, string>;
}
export interface FormSubmitInput {
  action: string;
  method?: string;
  body?: BodyInit | null;
  enctype?: string;
}
export interface NavigationAdapters {
  ensureAppAssetsLoaded?: (appId: string, opts?: {
    signal?: AbortSignal;
  }) => Promise<void>;
  stageAppCssForNavigation?: (appId: string) => void;
  syncAppCss?: (appId: string) => void;
  warmAppAssets?: (appId: string, opts?: {
    speculative?: boolean;
    signal?: AbortSignal;
  }) => Promise<number | void>;
  inferAppId?: (url: string, triggerEl?: Element | null) => string;
  deactivateCurrentPageApp?: () => void;
  activateCurrentPageApp?: (root: ParentNode, opts?: {
    reason?: string;
    signal?: AbortSignal;
  }) => void;
  restoreMinimizedWindowIfSameRoute?: () => boolean;
  tryLocalNavigation?: (url: string, opts?: {
    historyMode?: 'push' | 'replace';
  }) => boolean;
  onBeforeSwap?: (detail: {
    incomingDoc: Document;
    scope: VisitScope;
    toUrl: string;
  }) => void;
  captureLaunchOrigin?: (source: Element | null) => DOMRectReadOnly | null;
  /** Return true when the shell owns focus, including a deferred first visible frame. */
  onAfterSwap?: (detail: SkyVisitDetail, motion?: {
    /** Interrupted as soon as another visit starts, before its page arrives. */
    signal?: AbortSignal;
    origin: DOMRectReadOnly | null;
    postTitle: { key: string; text: string; rect: DOMRectReadOnly } | null;
    source: Element | null;
    backwards: boolean;
    animate: boolean;
  }) => boolean | void;
}
