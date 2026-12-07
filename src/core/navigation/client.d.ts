import type { LeaveGuard, NavigateOptions, StructuredLeaveGuard } from './types.ts';

export declare const SKY_VISIT_START_EVENT = 'sky:visit:start';
export declare const SKY_VISIT_READY_EVENT = 'sky:visit:ready';
export declare const SKY_VISIT_END_EVENT = 'sky:visit:end';
export declare const SKY_VISIT_ABORT_EVENT = 'sky:visit:abort';

export declare function markNativeBeforeUnloadCovered(event: Event, guardId: string): void;
export declare function isCoveredNativeBeforeUnload(event: Event, guardId?: string): boolean;

export interface BoundNavigationEngine {
  isReady(): boolean;
  registerLeaveGuard(guard: LeaveGuard | StructuredLeaveGuard<any>): () => void;
  updateLocalHistory(urlLike: string, extraState?: Record<string, unknown>, mode?: 'push' | 'replace'): void;
  navigate(urlLike: string, options?: NavigateOptions): Promise<boolean>;
  submitFormVisit(
    form: HTMLFormElement,
    submitter?: HTMLElement | null,
    preCapturedFormData?: FormData | null
  ): Promise<boolean>;
}

export declare function bindNavigationEngine(engine: BoundNavigationEngine | null): void;
export declare function isNavigationReady(): boolean;
export declare function registerLeaveGuard(guard: LeaveGuard | StructuredLeaveGuard<any>): () => void;
export declare function updateLocalHistory(
  urlLike: string,
  extraState?: Record<string, unknown>,
  mode?: 'push' | 'replace'
): void;
export declare function navigate(urlLike: string, options?: NavigateOptions): Promise<boolean>;
export declare function submitFormVisit(
  form: HTMLFormElement,
  submitter?: HTMLElement | null,
  preCapturedFormData?: FormData | null
): Promise<boolean>;
