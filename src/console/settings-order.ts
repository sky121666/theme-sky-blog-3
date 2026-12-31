import { getNode } from '@formkit/core';
import { keepControlVisible } from './settings-dom.ts';
const LIST_SELECTOR = '[data-sky-settings-array]';
const ITEM_SELECTOR = '[data-sky-settings-order-item]';
const CARD_SELECTOR = '[data-sky-settings-array-edit]';
function readOrder(list: HTMLElement) {
  const id = list.dataset.skySettingsArray || '';
  const node = id ? getNode(id) : undefined;
  const items = [...list.querySelectorAll<HTMLElement>(CARD_SELECTOR)];
  const sortable = Array.isArray(node?.value) && node.value.length === items.length && items.length > 1 && !node.props.disabled;
  return { id, node, items, sortable };
}
function syncOrder(list: HTMLElement): void {
  const { id, items, sortable } = readOrder(list);
  if (!id)
    return;
  const helpId = `${id}-keyboard-order`;
  const previousHelp = list.querySelector(':scope > .sky-settings-order-help');
  if (sortable && !previousHelp) {
    const help = list.ownerDocument.createElement('p');
    help.id = helpId;
    help.className = 'sky-settings-order-help';
    help.textContent = '按 Alt + ↑ / ↓（Windows）或 ⌥ Option + ↑ / ↓（Mac）排序。';
    list.append(help);
  }
  else if (!sortable) {
    previousHelp?.remove();
  }
  items.forEach((item) => {
    item.toggleAttribute('data-sky-settings-order-item', sortable);
    if (sortable) {
      item.setAttribute('aria-describedby', helpId);
      item.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown');
    }
    else if (item.getAttribute('aria-describedby') === helpId) {
      item.removeAttribute('aria-describedby');
      item.removeAttribute('aria-keyshortcuts');
    }
  });
}
export function mountKeyboardOrder(root: HTMLElement | null | undefined): (() => void) | undefined {
  if (!root)
    return undefined;
  const controller = new AbortController();
  const { signal } = controller;
  let frame = 0;
  function moveFocus(list: HTMLElement, index: number) {
    const { items } = readOrder(list);
    const item = items[index];
    if (!item || !list.isConnected)
      return;
    item.focus({ preventScroll: true });
    keepControlVisible(item);
  }
  root.addEventListener('keydown', (event: KeyboardEvent) => {
    const item = event.target;
    if (!(item instanceof HTMLElement) || !item.matches(ITEM_SELECTOR) || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const list = item.closest<HTMLElement>(LIST_SELECTOR);
    if (!list)
      return;
    const { items, node, sortable } = readOrder(list);
    if (item.matches(':disabled') || !sortable || !node || !Array.isArray(node.value))
      return;
    const sort = event.altKey && ['ArrowUp', 'ArrowDown'].includes(event.key);
    if (!sort)
      return;
    event.preventDefault();
    event.stopPropagation();
    const index = items.indexOf(item);
    const next = index + (event.key === 'ArrowUp' ? -1 : 1);
    if (index < 0 || next < 0 || next >= items.length || event.repeat)
      return;
    cancelAnimationFrame(frame);
    const nextArray = node.value.slice();
    const [moved] = nextArray.splice(index, 1);
    nextArray.splice(next, 0, moved);
    void node.input(nextArray, false);
    frame = requestAnimationFrame(() => {
      if (!list.isConnected)
        return;
      syncOrder(list);
      moveFocus(list, next);
    });
  }, { capture: true, signal });
  const sync = () => root.querySelectorAll<HTMLElement>(LIST_SELECTOR).forEach(syncOrder);
  const observer = new MutationObserver(sync);
  observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled'] });
  sync();
  return () => { controller.abort(); observer.disconnect(); cancelAnimationFrame(frame); };
}
