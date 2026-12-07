export interface FocusableLike {
  focus?: (options?: {
    preventScroll?: boolean;
  }) => void;
}
export interface OverlayConfig {
  id: string;
  triggerEl?: FocusableLike | null;
  panelEl?: {
    querySelectorAll?: (selector: string) => Iterable<{
      style?: Record<string, string>;
    }>;
  } | null;
  restoreFocus?: boolean;
  staggerItemsSelector?: string;
  onClose?: () => void;
}
export interface OverlayHandle {
  readonly id: string;
  close(opts?: {
    restoreFocus?: boolean;
  }): void;
  isOpen(): boolean;
}
export interface OverlayStack {
  open(config: OverlayConfig): OverlayHandle;
  handleEscape(): boolean;
  closeAll(): void;
  size(): number;
  peekId(): string | null;
}
const MAX_STAGGER_ITEMS = 8;
const STAGGER_STEP_MS = 20;
export function applyPopoverStagger(panelEl: OverlayConfig['panelEl'], selector = '[role="menuitem"], [data-overlay-item]'): void {
  if (!panelEl || typeof panelEl.querySelectorAll !== 'function')
    return;
  let index = 0;
  for (const item of panelEl.querySelectorAll(selector)) {
    if (item?.style) {
      const delayMs = index < MAX_STAGGER_ITEMS ? index * STAGGER_STEP_MS : 0;
      item.style.animationDelay = `${delayMs}ms`;
    }
    index += 1;
  }
}
export function createOverlayStack(): OverlayStack {
  interface StackEntry {
    config: OverlayConfig;
    closed: boolean;
  }
  const entries: StackEntry[] = [];
  const closeEntry = (entry: StackEntry, restoreFocus: boolean) => {
    if (entry.closed)
      return;
    entry.closed = true;
    const idx = entries.indexOf(entry);
    if (idx >= 0)
      entries.splice(idx, 1);
    entry.config.onClose?.();
    if (restoreFocus && entry.config.restoreFocus !== false) {
      entry.config.triggerEl?.focus?.({ preventScroll: true });
    }
  };
  return {
    open(config) {
      for (let i = entries.length - 1; i >= 0; i -= 1) {
        if (entries[i].config.id === config.id) {
          closeEntry(entries[i], false);
        }
      }
      const entry: StackEntry = { config, closed: false };
      entries.push(entry);
      if (config.panelEl) {
        applyPopoverStagger(config.panelEl, config.staggerItemsSelector);
      }
      return { id: config.id, close(opts) { closeEntry(entry, opts?.restoreFocus ?? true); }, isOpen() { return !entry.closed; } };
    }, handleEscape() {
      const top = entries.at(-1);
      if (!top)
        return false;
      closeEntry(top, true);
      return true;
    }, closeAll() {
      while (entries.length > 0) {
        const top = entries.at(-1)!;
        closeEntry(top, false);
      }
    }, size() { return entries.length; }, peekId() { return entries.at(-1)?.config.id ?? null; }
  };
}
export const globalOverlayStack: OverlayStack = createOverlayStack();
export function openOverlay(config: OverlayConfig): OverlayHandle { return globalOverlayStack.open(config); }
