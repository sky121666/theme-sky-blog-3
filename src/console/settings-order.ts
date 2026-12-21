import { getNode } from '@formkit/core';
import { keepControlVisible } from './settings-dom.ts';
const CHOICES_SELECTOR = '[data-sky-settings-choices]';
const LIST_SELECTOR = `[data-sky-settings-array], ${CHOICES_SELECTOR}`;
const ITEM_SELECTOR = '[data-sky-settings-order-item]';
const CHIP_SELECTOR = '.select-container .overflow-item:has(.select-item)';
const CARD_SELECTOR = '[data-sky-settings-array-edit]';
function readOrder(list: HTMLElement) {
  const choicesId = list.dataset.skySettingsChoices;
  const id = choicesId || list.dataset.skySettingsArray || '';
  const node = id ? getNode(id) : undefined;
  const items = [...list.querySelectorAll<HTMLElement>(choicesId ? CHIP_SELECTOR : CARD_SELECTOR)];
  const sortable = Array.isArray(node?.value) && node.value.length === items.length && items.length > 1 && !node.props.disabled;
  return { id, node, items, choices: Boolean(choicesId), sortable };
}
function syncOrder(list: HTMLElement): void {
  const { id, items, choices, sortable } = readOrder(list);
  if (!id)
    return;
  const helpId = `${id}-keyboard-order`;
  const previousHelp = list.querySelector(':scope > .sky-settings-order-help');
  if (sortable && !previousHelp) {
    const help = list.ownerDocument.createElement('p');
    help.id = helpId;
    help.className = 'sky-settings-order-help';
    const instructions = choices ? '← / → 切换已选项。' : '';
    help.textContent = `${instructions}按 Alt + ↑ / ↓（Windows）或 ⌥ Option + ↑ / ↓（Mac）排序。`;
    list.append(help);
  }
  else if (!sortable) {
    previousHelp?.remove();
  }
  const tabStop = items.find((item) => item.tabIndex === 0) || items[0];
  if (choices && items.length && items[0].parentElement) {
    items[0].parentElement.setAttribute('role', 'list');
  }
  items.forEach((item, index) => {
    item.toggleAttribute('data-sky-settings-order-item', sortable);
    if (sortable) {
      item.setAttribute('aria-describedby', helpId);
      item.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown');
    }
    else if (item.getAttribute('aria-describedby') === helpId) {
      item.removeAttribute('aria-describedby');
      item.removeAttribute('aria-keyshortcuts');
    }
    if (choices) {
      item.setAttribute('role', 'listitem');
      item.tabIndex = sortable && item === tabStop ? 0 : -1;
      const label = item.querySelector('.select-item')?.textContent?.trim() || '';
      item.setAttribute('aria-label', `${label}，第 ${index + 1} 项，共 ${items.length} 项`);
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
    const { choices, items } = readOrder(list);
    const item = items[index];
    if (!item || !list.isConnected)
      return;
    if (choices) {
      items.forEach((choice) => {
        choice.tabIndex = choice === item ? 0 : -1;
      });
    }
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
    const { items, node, choices, sortable } = readOrder(list);
    if (item.matches(':disabled') || !sortable || !node || !Array.isArray(node.value))
      return;
    const sort = event.altKey && ['ArrowUp', 'ArrowDown'].includes(event.key);
    const navigate = choices && !event.altKey && ['ArrowLeft', 'ArrowRight'].includes(event.key);
    if (!sort && !navigate)
      return;
    event.preventDefault();
    event.stopPropagation();
    const index = items.indexOf(item);
    const previous = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
    const next = index + (previous ? -1 : 1);
    if (index < 0 || next < 0 || next >= items.length || (sort && event.repeat))
      return;
    cancelAnimationFrame(frame);
    if (navigate) {
      moveFocus(list, next);
      return;
    }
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
