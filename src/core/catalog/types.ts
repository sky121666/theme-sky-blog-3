export type CatalogStateKind = 'ready' | 'loading-initial' | 'loading-more' | 'filtering' | 'empty' | 'no-results' | 'error';
export interface CatalogFilter {
  keyword?: string;
  category?: string;
  tag?: string;
  [key: string]: string | undefined;
}
export interface CatalogState {
  kind: CatalogStateKind;
  page: number;
  hasNext: boolean;
  filter: Readonly<CatalogFilter>;
  errorMessage?: string;
}
export interface CatalogBatchMeta {
  page: number;
  replaced: boolean;
  staggerDelaysMs: number[];
}
export interface CatalogPageResult<T = unknown> {
  items: T[];
  hasNext: boolean;
}
export interface CatalogOptions<T = unknown> {
  initialPage?: number;
  initialHasNext?: boolean;
  initialFilter?: CatalogFilter;
  signal?: AbortSignal;
  fetchPage: (ctx: {
    page: number;
    filter: Readonly<CatalogFilter>;
    signal: AbortSignal;
  }) => Promise<CatalogPageResult<T>>;
  onAppendItems?: (items: T[], meta: CatalogBatchMeta) => void;
  onStateChange?: (state: CatalogState) => void;
}
export interface CatalogController {
  loadNextPage(): Promise<boolean>;
  applyFilter(nextFilter: CatalogFilter): Promise<boolean>;
  clearFilter(): Promise<boolean>;
  retry(): Promise<boolean>;
  getState(): CatalogState;
  destroy(): void;
}
