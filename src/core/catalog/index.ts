import type { CatalogBatchMeta, CatalogController, CatalogFilter, CatalogOptions, CatalogState, CatalogStateKind } from './types.ts';
export type { CatalogBatchMeta, CatalogController, CatalogFilter, CatalogOptions, CatalogPageResult, CatalogState, CatalogStateKind } from './types.ts';
const MAX_STAGGER_ITEMS = 8;
const STAGGER_STEP_MS = 20;
export function computeStaggerDelays(itemCount: number): number[] {
  const count = Math.max(0, Math.floor(itemCount));
  const out = new Array<number>(count);
  for (let i = 0; i < count; i += 1) {
    out[i] = i < MAX_STAGGER_ITEMS ? i * STAGGER_STEP_MS : 0;
  }
  return out;
}
function hasActiveFilter(filter: CatalogFilter): boolean { return Object.values(filter).some((v) => typeof v === 'string' && v.trim().length > 0); }
export function createCatalogController<T = unknown>(options: CatalogOptions<T>): CatalogController {
  let destroyed = false;
  let generationId = 0;
  let activeAbort: AbortController | null = null;
  let page = Math.max(1, options.initialPage ?? 1);
  let hasNext = options.initialHasNext ?? false;
  let filter: CatalogFilter = { ...(options.initialFilter || {}) };
  let kind: CatalogStateKind = 'ready';
  let errorMessage: string | undefined;
  let lastFailedAction: 'next' | 'filter' | null = null;
  const publishState = (nextKind: CatalogStateKind, err?: string) => { kind = nextKind; errorMessage = err; options.onStateChange?.(getState()); };
  const getState = (): CatalogState => ({ kind, page, hasNext, filter: Object.freeze({ ...filter }), ...(errorMessage ? { errorMessage } : {}) });
  const abortInFlight = () => {
    generationId += 1;
    if (activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }
    return generationId;
  };
  const executeRequest = async (targetPage: number, replace: boolean): Promise<boolean> => {
    if (destroyed || options.signal?.aborted)
      return false;
    const myGeneration = abortInFlight();
    const controller = new AbortController();
    activeAbort = controller;
    if (options.signal) {
      options.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }
    publishState(replace ? 'filtering' : 'loading-more');
    try {
      const result = await options.fetchPage({ page: targetPage, filter: Object.freeze({ ...filter }), signal: controller.signal });
      if (destroyed || myGeneration !== generationId || controller.signal.aborted) {
        return false;
      }
      activeAbort = null;
      page = targetPage;
      hasNext = Boolean(result.hasNext);
      lastFailedAction = null;
      const items = Array.isArray(result.items) ? result.items : [];
      if (replace && items.length === 0) {
        publishState(hasActiveFilter(filter) ? 'no-results' : 'empty');
        return true;
      }
      options.onAppendItems?.(items, { page: targetPage, replaced: replace, staggerDelaysMs: computeStaggerDelays(items.length) });
      publishState('ready');
      return true;
    }
    catch (error: any) {
      if (destroyed || myGeneration !== generationId || controller.signal.aborted) {
        return false;
      }
      activeAbort = null;
      lastFailedAction = replace ? 'filter' : 'next';
      publishState('error', error?.message || '目录加载失败，请重试');
      return false;
    }
  };
  if (options.signal) {
    options.signal.addEventListener('abort', () => {
      destroyed = true;
      abortInFlight();
    }, { once: true });
  }
  return {
    async loadNextPage() {
      if (destroyed || (!hasNext && kind !== 'error'))
        return false; return executeRequest(page + 1, false);
    }, async applyFilter(nextFilter) {
      if (destroyed)
        return false;
      filter = { ...nextFilter };
      return executeRequest(1, true);
    }, async clearFilter() {
      if (destroyed)
        return false; filter = {}; return executeRequest(1, true);
    }, async retry() {
      if (destroyed)
        return false;
      if (lastFailedAction === 'filter') {
        return executeRequest(1, true);
      }
      return executeRequest(page + 1, false);
    }, getState, destroy() {
      if (destroyed)
        return; destroyed = true; abortInFlight();
    }
  };
}
