export interface ToastOptions {
  message: string;
  tone?: 'info' | 'success' | 'warning' | 'error';
  undoLabel?: string;
  durationMs?: number;
  onUndo?: () => void;
  onCommit?: () => void;
}
export interface ToastHandle {
  readonly id: number;
  undo(): boolean;
  dismiss(commitIfPending?: boolean): void;
}
export interface ToastManager {
  show(opts: ToastOptions): ToastHandle;
  activeCount(): number;
  clearAll(): void;
}
export function createToastManager(env?: {
  setTimeoutFn?: (fn: () => void, ms: number) => unknown;
  clearTimeoutFn?: (timer: any) => void;
  doc?: any;
}): ToastManager {
  const setTimer = env?.setTimeoutFn ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = env?.clearTimeoutFn ?? ((t) => clearTimeout(t));
  const doc = env?.doc ?? (typeof document !== 'undefined' ? document : null);
  let nextId = 1;
  const active = new Map<number, {
    timer: unknown;
    settled: boolean;
    domNode: any;
    opts: ToastOptions;
  }>();
  const ensureHost = () => {
    if (!doc?.body || typeof doc.createElement !== 'function')
      return null;
    let host = doc.getElementById?.('sky-toast-host');
    if (!host) {
      host = doc.createElement('div');
      host.id = 'sky-toast-host';
      host.setAttribute('aria-live', 'polite');
      host.style.cssText =
        'position:fixed;bottom:88px;left:50%;transform:translateX(-50%);z-index:9990;display:flex;flex-direction:column;gap:8px;pointer-events:none;';
      doc.body.appendChild(host);
    }
    return host;
  };
  return {
    show(opts) {
      const id = nextId++;
      const durationMs = Math.max(800, opts.durationMs ?? 5000);
      let domNode: any = null;
      const host = ensureHost();
      if (host && doc) {
        domNode = doc.createElement('div');
        domNode.className = 'sky-toast-capsule surface-liquid-glass surface-liquid-glass--slab surface-liquid-glass--refract';
        domNode.dataset.tone = opts.tone || 'info';
        domNode.style.pointerEvents = 'auto';
        const label = doc.createElement('span');
        label.textContent = opts.message;
        domNode.appendChild(label);
        if (opts.undoLabel && opts.onUndo) {
          const btn = doc.createElement('button');
          btn.type = 'button';
          btn.className = 'sky-btn';
          btn.textContent = opts.undoLabel;
          btn.addEventListener('click', () => {
            handle.undo();
          });
          domNode.appendChild(btn);
        }
        host.appendChild(domNode);
      }
      const settle = (mode: 'undo' | 'commit' | 'dismiss') => {
        const entry = active.get(id);
        if (!entry || entry.settled)
          return false;
        entry.settled = true;
        active.delete(id);
        clearTimer(entry.timer);
        entry.domNode?.remove?.();
        if (mode === 'undo') {
          entry.opts.onUndo?.();
        }
        else if (mode === 'commit') {
          entry.opts.onCommit?.();
        }
        return true;
      };
      const timer = setTimer(() => { settle('commit'); }, durationMs);
      (timer as { unref?: () => void } | null)?.unref?.();
      active.set(id, { timer, settled: false, domNode, opts });
      const handle: ToastHandle = {
        id, undo() { return settle('undo'); },
        dismiss(commitIfPending = false) { settle(commitIfPending ? 'commit' : 'dismiss'); }
      };
      return handle;
    }, activeCount() { return active.size; }, clearAll() {
      for (const id of [...active.keys()]) {
        const entry = active.get(id);
        if (entry) {
          entry.settled = true;
          clearTimer(entry.timer);
          entry.domNode?.remove?.();
        }
        active.delete(id);
      }
    }
  };
}
const defaultToastManager = createToastManager();
export function showToast(opts: ToastOptions): ToastHandle { return defaultToastManager.show(opts); }
