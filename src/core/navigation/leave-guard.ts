import type { LeaveGuard, LeaveGuardContext, StructuredLeaveGuard } from './types.ts';
import { isCoveredNativeBeforeUnload, markNativeBeforeUnloadCovered } from './client.js';
export { isCoveredNativeBeforeUnload, markNativeBeforeUnloadCovered };
export interface LeaveGuardRegistry {
  register(guard: LeaveGuard | StructuredLeaveGuard<any>): () => void;
  evaluate(ctx: LeaveGuardContext): Promise<boolean>;
  evaluateSyncIfPossible(ctx: LeaveGuardContext): boolean | Promise<boolean>;
}
function toStructuredGuard(input: LeaveGuard | StructuredLeaveGuard<any>, seq: number): StructuredLeaveGuard<any> {
  if (typeof input === 'function') {
    return {
      id: `fn-guard-${seq}`,
      capture: () => null, allow: (_snap, ctx) => input(ctx)
    };
  }
  return input;
}
export function createLeaveGuardRegistry(): LeaveGuardRegistry {
  let seq = 0;
  const guards = new Set<StructuredLeaveGuard<any>>();
  return {
    register(input: LeaveGuard | StructuredLeaveGuard<any>): () => void {
      const structured = toStructuredGuard(input, ++seq);
      guards.add(structured);
      return () => { guards.delete(structured); };
    }, evaluateSyncIfPossible(ctx: LeaveGuardContext): boolean | Promise<boolean> {
      const entries = [...guards].map((guard) => ({ guard, snapshot: guard.capture() }));
      for (let i = 0; i < entries.length; i += 1) {
        const { guard, snapshot } = entries[i];
        const verdict = guard.allow(snapshot, ctx);
        if (verdict instanceof Promise) {
          return (async () => {
            if (!(await verdict))
              return false;
            for (let j = i + 1; j < entries.length; j += 1) {
              const next = entries[j];
              if (!(await next.guard.allow(next.snapshot, ctx)))
                return false;
            }
            for (const item of entries) {
              item.guard.commit?.(item.snapshot, ctx);
            }
            return true;
          })();
        }
        if (!verdict)
          return false;
      }
      for (const item of entries) {
        item.guard.commit?.(item.snapshot, ctx);
      }
      return true;
    }, async evaluate(ctx: LeaveGuardContext): Promise<boolean> { return await this.evaluateSyncIfPossible(ctx); }
  };
}
interface CommentDraftState {
  node: any;
  tag: string;
  dirty: boolean;
  busy: boolean;
  paginationPersistent?: boolean;
  mount?: Element | null;
  key?: string;
  revision?: string;
  storedDraft?: string;
}
function captureCommentDraftsInDom(host: Window & typeof globalThis, root: Document): CommentDraftState[] {
  const states: CommentDraftState[] = [];
  if (typeof root?.querySelectorAll !== 'function')
    return states;
  root
    .querySelectorAll<HTMLTextAreaElement>('[data-moment-card] form[data-moment-comment-form] textarea[data-moment-comment-input]').forEach((textarea) => {
      const form = textarea.form;
      states.push({
        node: textarea, tag: 'moment-comment',
        dirty: Boolean(textarea.value.trim()), busy: form?.getAttribute('aria-busy') === 'true'
      });
    });
  if (!host?.customElements?.get('base-form') && !host?.customElements?.get('comment-edit-form')) {
    return states;
  }
  const visit = (scope: ParentNode) => {
    for (const el of Array.from(scope.querySelectorAll('*'))) {
      const node: any = el;
      const tag = node.localName;
      const ctor = tag === 'base-form' || tag === 'comment-edit-form' ? host.customElements.get(tag) : null;
      if (ctor && el instanceof ctor && el.isConnected) {
        if (tag === 'base-form' && typeof node.getDraftSnapshot === 'function') {
          const draft = node.getDraftSnapshot();
          const rootNode = node.getRootNode?.() as ShadowRoot | undefined;
          const owner: any = rootNode?.host;
          const widget: any = owner?.localName === 'comment-form' ? (owner.getRootNode?.() as ShadowRoot | undefined)?.host : null;
          const pending = Boolean(node.editorRef?.value?.hasPendingUpload);
          states.push({
            node, tag, key: draft.key,
            storedDraft: draft.storedDraft, revision: draft.revision, paginationPersistent: widget?.localName === 'comment-widget', mount: widget?.localName === 'comment-widget' ? widget.parentElement : null,
            dirty: Boolean(draft.content) || pending, busy: Boolean(node.uploading || node.submitting || owner?.submitting)
          });
        }
        else if (tag === 'comment-edit-form' && typeof node.dirty === 'boolean') {
          const pending = Boolean(node.editorRef?.value?.hasPendingUpload);
          states.push({ node, tag, dirty: Boolean(node.dirty) || pending, busy: Boolean(node.saving) });
        }
      }
      if (node.shadowRoot)
        visit(node.shadowRoot);
    }
  };
  visit(root);
  return states;
}
export function createOfficialCommentDraftGuard(host: Window & typeof globalThis = window, root: Document = document): StructuredLeaveGuard<CommentDraftState[]> {
  return {
    id: 'official-comment-drafts',
    capture: () => captureCommentDraftsInDom(host, root), allow(snapshot, ctx) {
      if (snapshot.some((state) => state.busy))
        return false;
      const hasBlockingDraft = snapshot.some((state) => state.dirty && !(ctx.commentPageHistory && state.paginationPersistent));
      if (!hasBlockingDraft)
        return true;
      return typeof host.confirm === 'function'
        ? host.confirm('评论中有未完成的内容。确定继续离开当前页面吗？')
        : false;
    }
  };
}
