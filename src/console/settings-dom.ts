export interface InvalidFieldDescriptor {
  id: string;
  steps: string[];
  section: string;
  fallbackFocus?: string;
  messages: string[];
}
export interface FormKitLikeNode {
  value?: any;
  props: {
    id?: string;
    options?: Array<{
      label: string;
      value: any;
    }>;
    addLabel?: string;
    disabled?: boolean;
  };
  context?: {
    state?: {
      valid?: boolean;
    };
    disabled?: boolean;
  };
  store?: Record<string, {
    type?: string;
    blocking?: boolean;
    value?: string;
  }>;
  input: (value: any, async?: boolean) => Promise<void> | void;
  walk?: (visitor: (node: FormKitLikeNode) => void) => void;
  on?: (event: string, listener: () => void) => string;
  off?: (receipt: string) => void;
}
export interface ArraySummaryResult {
  title: string;
  badges: string[];
  color: string;
}
const REVEAL_SELECTOR = '[data-sky-settings-reveal]';
const PRESET_ICON_LABELS: Readonly<Record<string, string>> = Object.freeze({
  folder: '文件夹', document: '文稿', link: '链接', sparkles: '灵感', code: '代码', palette: '设计', 'book-open': '阅读',
  music: '音乐', 'gamepad-2': '游戏', camera: '摄影', package: '商品', wrench: '工具'
});
export function keepControlVisible(control: any): void {
  if (!control || typeof control.getClientRects !== 'function')
    return;
  const rects = control.getClientRects();
  if (!rects || !rects.length || typeof control.getBoundingClientRect !== 'function')
    return;
  const { left, width, top, bottom } = control.getBoundingClientRect();
  const doc = control.ownerDocument;
  if (!doc || typeof doc.elementFromPoint !== 'function')
    return;
  const hit = (y: number) => control.contains(doc.elementFromPoint(left + width / 2, y));
  if (!hit(top + 1) || !hit(bottom - 1)) {
    control.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }
}
export function focusAndRevealInput(input: any): void {
  if (!input)
    return;
  for (let details = input.closest?.('details'); details; details = details.parentElement?.closest?.('details')) {
    details.open = true;
  }
  input.focus?.({ preventScroll: true });
  keepControlVisible(input);
}
export function collectInvalidFields(form: any, root: {
  walk?: (cb: (node: any) => void) => void;
} | null | undefined): InvalidFieldDescriptor[] {
  const fields: InvalidFieldDescriptor[] = [];
  if (!form || !root?.walk)
    return fields;
  root.walk((node) => {
    if (node?.context?.state?.valid !== false)
      return;
    const fieldId = node?.props?.id;
    if (!fieldId)
      return;
    const input = form.ownerDocument?.getElementById?.(fieldId);
    if (!input || !form.contains(input))
      return;
    const steps: string[] = [];
    let section = '';
    let fallbackFocus: string | undefined;
    for (let branch = input.closest?.(REVEAL_SELECTOR); branch && form.contains(branch); branch = branch.parentElement?.closest?.(REVEAL_SELECTOR)) {
      const revealAttr = branch.dataset?.skySettingsReveal || branch.getAttribute?.('data-sky-settings-reveal');
      if (revealAttr)
        steps.unshift(revealAttr);
      const sectionAttr = branch.dataset?.skySettingsSection || branch.getAttribute?.('data-sky-settings-section');
      if (!section && sectionAttr)
        section = sectionAttr;
      fallbackFocus ||= branch.getAttribute?.('data-sky-settings-fallback-focus') || undefined;
    }
    if (!steps.length)
      return;
    const messages = Object.values(node.store || {}).filter((msg: any) => msg && msg.type === 'validation' && msg.blocking).map((msg: any) => String(msg.value || '').trim()).filter(Boolean);
    if (!messages.length)
      return;
    fields.push({ id: input.id, steps: steps.join(' ').split(/\s+/).filter(Boolean), section, fallbackFocus, messages });
  });
  return fields;
}
export async function activateStep(step: string, lookupNode: (id: string) => FormKitLikeNode | null | undefined, flushTick?: () => Promise<void>): Promise<boolean> {
  const [id, option] = step.split(':');
  const control = lookupNode(id);
  if (!control)
    return false;
  if (option && Array.isArray(control.props?.options) && !control.props.options.some((item) => String(item.value) === option)) {
    return false;
  }
  const nextVal = option || true;
  if (control.value !== nextVal) {
    await control.input(nextVal, false);
    if (flushTick)
      await flushTick();
  }
  return true;
}
export async function locateInvalidField(field: InvalidFieldDescriptor, form: any, lookupNode: (id: string) => FormKitLikeNode | null | undefined, flushTick?: () => Promise<void>): Promise<{
  located: boolean;
  notice: string;
}> {
  for (const step of field.steps) {
    const [id, option] = step.split(':');
    const enabled = id === 'sky_plugin_section' ? lookupNode('sky_enabled_plugin_tabs')?.value : null;
    if ((!Array.isArray(enabled) || enabled.includes(option)) && await activateStep(step, lookupNode, flushTick))
      continue;
    if (field.fallbackFocus) {
      const control = form.querySelector(field.fallbackFocus);
      const checkbox = control?.querySelector?.('input[type="checkbox"]')
        || form.querySelector('.sky-plugin-visibility input[type="checkbox"]');
      focusAndRevealInput(checkbox || control);
      return { located: false, notice: '请先在「显示管理」中勾选该应用。' };
    }
    return { located: false, notice: '' };
  }
  const input = form.ownerDocument?.getElementById?.(field.id);
  focusAndRevealInput(input);
  return { located: Boolean(input), notice: '' };
}
export function formatArrayItemSummary(arrayId: string, item: Record<string, any> | null | undefined, index: number, context: {
  categoryNames?: Map<string, string>;
} = {}): ArraySummaryResult {
  const safe = item && typeof item === 'object' ? item : {};
  if (arrayId === 'plugins_shop_category_appearances') {
    const rawCatId = String(safe.category_id || '').trim();
    const resolvedCatName = rawCatId ? context.categoryNames?.get(rawCatId) || rawCatId : '';
    const title = resolvedCatName && !resolvedCatName.startsWith('$value.')
      ? resolvedCatName
      : `分类外观 #${index + 1}`;
    const mode = String(safe.icon_mode || 'preset');
    const modeLabel = mode === 'iconify'
      ? 'Iconify 图标'
      : mode === 'image'
        ? '自定义图片'
        : `图标 · ${PRESET_ICON_LABELS[String(safe.icon || 'folder')] || '文件夹'}`;
    const color = /^#[0-9a-f]{3,8}$/i.test(String(safe.color || '').trim())
      ? String(safe.color).trim().toUpperCase()
      : '';
    return { title, badges: [modeLabel], color };
  }
  if (arrayId === 'widgets_icons_custom') {
    const rawName = String(safe.name || '').trim();
    const title = rawName && !rawName.startsWith('$value.') ? rawName : `桌面图标 #${index + 1}`;
    const href = String(safe.href || '').trim();
    const mode = String(safe.icon_mode || 'preset');
    const styleBadge = mode === 'iconify'
      ? 'Iconify 图标'
      : mode === 'image'
        ? '图片图标'
        : PRESET_ICON_LABELS[String(safe.type || 'folder')] || '文件夹';
    const badges = [styleBadge, href || null].filter((b): b is string => Boolean(b));
    const color = mode === 'iconify' && /^#[0-9a-f]{3,8}$/i.test(String(safe.bg_color || '').trim())
      ? String(safe.bg_color).trim().toUpperCase()
      : '';
    return { title, badges, color };
  }
  const fallbackTitle = String(safe.name || safe.title || '').trim() || `项目 #${index + 1}`;
  return {
    title: fallbackTitle.startsWith('$value.') ? `项目 #${index + 1}` : fallbackTitle,
    badges: [], color: ''
  };
}
export function syncArrayCardDom(card: any, summary: ArraySummaryResult): void {
  if (!card?.ownerDocument)
    return;
  const doc = card.ownerDocument;
  const labels = [summary.title, ...summary.badges];
  let container = card.querySelector('[data-sky-array-summary]');
  if (!container) {
    container = doc.createElement('span');
    container.setAttribute('data-sky-array-summary', '');
    container.style.display = 'contents';
    for (const child of card.querySelectorAll(':scope > span')) {
      if (!child.children.length && child.textContent?.trim().startsWith('$value.'))
        child.hidden = true;
    }
    card.append(container);
  }
  const existingSpans = [...(container.querySelectorAll?.(':scope > span') || [])].filter((span: any) => !span.hasAttribute?.('data-sky-color-swatch'));
  while (existingSpans.length < labels.length) {
    const span = doc.createElement('span');
    container.append(span);
    existingSpans.push(span);
  }
  existingSpans.forEach((span: any, idx: number) => {
    const text = labels[idx]; if (text === undefined) {
      span.remove?.();
    }
    else if (span.textContent !== text) {
      span.textContent = text;
    }
  });
  const existingSwatch = container.querySelector?.('[data-sky-color-swatch]');
  if (summary.color) {
    const swatch = existingSwatch || doc.createElement('span');
    swatch.setAttribute('data-sky-color-swatch', summary.color);
    swatch.className = 'sky-settings-card-swatch';
    if (swatch.style)
      swatch.style.backgroundColor = summary.color;
    if (!existingSwatch) {
      container.append(swatch);
    }
  }
  else if (existingSwatch) {
    existingSwatch.remove?.();
  }
}

export function filterPluginOptions(form: HTMLFormElement, enabledList: string[]) {
  const enabledSet = new Set(enabledList);
  form.querySelector('[data-sky-plugin-switcher]')?.querySelectorAll<HTMLInputElement>('input[type="radio"]').forEach((radio) => {
    const wrapper = radio.closest<HTMLElement>('.formkit-option') || radio.closest<HTMLElement>('.formkit-wrapper, label');
    if (wrapper)
      wrapper.hidden = !enabledSet.has(radio.value);
  });
  return enabledSet;
}
