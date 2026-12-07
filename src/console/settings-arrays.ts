import { getNode } from '@formkit/core';
import { formatArrayItemSummary, keepControlVisible, syncArrayCardDom } from './settings-dom.ts';
import { mountKeyboardOrder } from './settings-order.ts';
const LIST_SELECTOR = '[data-sky-settings-array]';
const CARD_SELECTOR = '.drag-handle + div';
const EDITOR_SELECTOR = '[role="dialog"]:has(form[id^="array-item-form-"])';
const EDIT_SELECTOR = '[data-sky-settings-array-edit]';
const ADD_SELECTOR = '[data-sky-settings-array-add]';
const REMOVE_SELECTOR = '[data-sky-settings-array-remove]';
const ACTIONS_SELECTOR = `${EDIT_SELECTOR}, ${ADD_SELECTOR}, ${REMOVE_SELECTOR}`;
function readKnownShopCategoryNames(): Map<string, string> {
  const map = new Map<string, string>();
  for (const nodeId of ['plugins_shop_sidebar_categories', 'shop_navigation_sidebar_categories', 'plugins_shop_cat_appearance_id']) {
    const node = getNode(nodeId);
    const opts = (node?.props as {
      options?: Array<{
        label?: string;
        value?: string;
      }>;
    } | undefined)?.options;
    if (Array.isArray(opts)) {
      for (const opt of opts) {
        if (opt?.value && opt?.label) {
          map.set(String(opt.value), String(opt.label));
        }
      }
    }
  }
  return map;
}
export function mountSettingsArrays(form: HTMLFormElement): (() => void) | undefined {
  if (!form.querySelector(LIST_SELECTOR))
    return undefined;
  const { ownerDocument } = form;
  const listeners = new AbortController();
  const { signal } = listeners;
  let modalObserver: MutationObserver | undefined;
  let modalFrame = 0;
  let disposeModalOrder: (() => void) | undefined;
  let removeFrame = 0;
  function syncCards() {
    const categoryNames = readKnownShopCategoryNames();
    for (const list of form.querySelectorAll<HTMLElement>(LIST_SELECTOR)) {
      const arrayId = list.dataset.skySettingsArray || '';
      if (!arrayId)
        continue;
      const node = getNode(arrayId);
      const items = Array.isArray(node?.value) ? (node!.value as Array<Record<string, any>>) : [];
      const addLabel = String((node?.props as {
        addLabel?: string;
      } | undefined)?.addLabel || '').trim();
      if (addLabel) {
        const addBtn = [...list.querySelectorAll<HTMLButtonElement>('button[type="button"]')].find((btn) => btn.textContent?.trim() === addLabel);
        addBtn?.setAttribute('data-sky-settings-array-add', '');
        addBtn?.setAttribute('aria-haspopup', 'dialog');
      }
      list.querySelectorAll<HTMLElement>(CARD_SELECTOR).forEach((card, index) => {
        if (!card.matches(EDIT_SELECTOR)) {
          card.setAttribute('data-sky-settings-array-edit', '');
          card.setAttribute('role', 'button');
          card.setAttribute('aria-haspopup', 'dialog');
          card.tabIndex = 0;
        }
        const summary = formatArrayItemSummary(arrayId, items[index], index, { categoryNames });
        syncArrayCardDom(card, summary);
        const remove = card.nextElementSibling;
        if (!remove?.matches('svg[disabled]'))
          return;
        const disabled = remove.getAttribute('disabled') === 'true';
        remove.setAttribute('data-sky-settings-array-remove', '');
        remove.setAttribute('role', 'button');
        remove.setAttribute('aria-label', `删除 ${summary.title}`);
        remove.setAttribute('aria-disabled', String(disabled));
        remove.setAttribute('tabindex', disabled ? '-1' : '0');
      });
    }
  }
  function stopWatchingDialog() { modalObserver?.disconnect(); cancelAnimationFrame(modalFrame); modalObserver = undefined; disposeModalOrder?.(); disposeModalOrder = undefined; }
  function watchDialog(trigger: Element, list: HTMLElement) {
    const index = [...list.querySelectorAll(CARD_SELECTOR)].indexOf(trigger);
    let dialog: HTMLElement | null = null;
    modalObserver = new MutationObserver(() => {
      if (!dialog) {
        dialog = ownerDocument.querySelector<HTMLElement>(EDITOR_SELECTOR);
        if (dialog) {
          disposeModalOrder = mountKeyboardOrder(dialog.querySelector('form'));
        }
      }
      if (!dialog || dialog.isConnected)
        return;
      stopWatchingDialog();
      modalFrame = requestAnimationFrame(() => {
        if (!list.isConnected)
          return;
        syncCards();
        const cards = [...list.querySelectorAll<HTMLElement>(CARD_SELECTOR)];
        const target = trigger.isConnected && !trigger.matches(':disabled')
          ? (trigger as HTMLElement)
          : cards[index] || cards.at(-1);
        (target || list.querySelector<HTMLElement>(ADD_SELECTOR))?.focus();
      });
    });
    modalObserver.observe(ownerDocument.body, { subtree: true, childList: true });
    modalFrame = requestAnimationFrame(() => {
      if (!dialog)
        stopWatchingDialog();
    });
  }
  function focusAfterRemoval(trigger: Element, list: HTMLElement) {
    const cards = [...list.querySelectorAll<HTMLElement>(CARD_SELECTOR)];
    const index = cards.indexOf(trigger.previousElementSibling as HTMLElement);
    cancelAnimationFrame(removeFrame);
    removeFrame = requestAnimationFrame(() => {
      if (!list.isConnected)
        return;
      const remaining = [...list.querySelectorAll<HTMLElement>(CARD_SELECTOR)];
      if (remaining.length >= cards.length)
        return;
      syncCards();
      const target = remaining[index] || remaining.at(-1) || list.querySelector<HTMLElement>(ADD_SELECTOR);
      target?.focus();
    });
  }
  form.addEventListener('click', (event) => {
    if (!(event.target instanceof Element))
      return;
    const trigger = event.target.closest(ACTIONS_SELECTOR);
    const list = trigger?.closest<HTMLElement>(LIST_SELECTOR);
    if (!trigger || !list)
      return;
    if (trigger.matches(REMOVE_SELECTOR)) {
      if (trigger.getAttribute('aria-disabled') !== 'true') {
        focusAfterRemoval(trigger, list);
      }
    }
    else if (!modalObserver) {
      watchDialog(trigger, list);
    }
  }, { capture: true, signal });
  form.addEventListener('keydown', (event) => {
    if (!(event.target instanceof Element) || !['Enter', ' '].includes(event.key))
      return;
    if (!event.target.matches(`${EDIT_SELECTOR}, ${REMOVE_SELECTOR}[aria-disabled="false"]`))
      return;
    event.preventDefault();
    if (!event.repeat) {
      event.target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }
  }, { signal });
  form.addEventListener('focusin', (event) => {
    if (!modalObserver && event.target instanceof Element && event.target.matches(ACTIONS_SELECTOR)) {
      keepControlVisible(event.target);
    }
  }, { signal });
  const cardsObserver = new MutationObserver(syncCards);
  cardsObserver.observe(form, { childList: true, characterData: true, subtree: true });
  syncCards();
  const disposeOrder = mountKeyboardOrder(form);
  return () => {
    listeners.abort();
    cardsObserver.disconnect();
    disposeOrder?.();
    stopWatchingDialog();
    cancelAnimationFrame(removeFrame);
  };
}
