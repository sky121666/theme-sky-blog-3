export interface VisualFormKitNode {
  value?: unknown;
  input?: (value: unknown, local?: boolean) => unknown;
  on?: (event: string, listener: () => void) => string;
  off?: (receipt: string) => void;
}

export type LookupFormKitNode = (id: string) => VisualFormKitNode | undefined | null;

export interface EquipmentFoilOption {
  readonly value: string;
  readonly label: string;
}

export const EQUIPMENT_FOIL_FINISHES: readonly EquipmentFoilOption[] = Object.freeze([
  { value: 'holo-iridescent', label: '虹彩全息' },
  { value: 'holo', label: '棱镜折射' },
  { value: 'iridescent', label: '柔光虹彩' },
  { value: 'pearl', label: '珠光陶瓷' },
  { value: 'sparkle', label: '星闪微粒' },
  { value: 'chrome', label: '阳极镜铬' },
  { value: 'etched', label: '精密蚀刻' },
]);

const RANGE_UNIT_BY_ID: Readonly<Record<string, string>> = Object.freeze({
  visual_glass_clarity: '%',
  visual_glass_tint_light: '×',
  visual_glass_tint_dark: '×',
  desktop_dock_glass_opacity: '%',
  desktop_dock_magnification_scale: '×',
  widgets_weather_refresh_minutes: ' 分钟',
  desktop_dock_icon_size: ' px',
  desktop_dock_icon_gap: ' px',
  desktop_dock_padding: ' px',
  desktop_dock_glass_blur: ' px',
});

const GLASS_CLARITY_ID = 'visual_glass_clarity';
const FOIL_SELECT_ID = 'plugins_equipments_default_card_finish';
const CJK_SWITCH_ID = 'visual_typography_cjk_autospace';

export function formatRangeReadout(id: string, rawValue: unknown): string {
  const num = Number(rawValue);
  const display = Number.isFinite(num) ? String(rawValue ?? num).trim() || String(num) : String(rawValue ?? '');
  const unit = RANGE_UNIT_BY_ID[id] ?? '';
  return `${display}${unit}`;
}

function clampClarity(rawValue: unknown): number {
  const num = Number(rawValue);
  if (!Number.isFinite(num))
    return 50;
  return Math.min(100, Math.max(0, num));
}

function setCssVar(el: HTMLElement, name: string, value: string): void {
  if (el.style && typeof el.style.setProperty === 'function') {
    el.style.setProperty(name, value);
    return;
  }
  if (el.style) {
    (el.style as unknown as Record<string, string>)[name] = value;
  }
}

function insertAfter(refNode: Element, newNode: Element): void {
  const parent = refNode.parentElement;
  if (!parent)
    return;
  if (typeof parent.insertBefore === 'function' && 'nextSibling' in refNode) {
    parent.insertBefore(newNode, refNode.nextSibling);
    return;
  }
  parent.append(newNode);
}

function insertBeforeSafe(parent: Element, newNode: Element, refNode: Element | null): void {
  if (refNode && typeof parent.insertBefore === 'function') {
    parent.insertBefore(newNode, refNode);
    return;
  }
  parent.append(newNode);
}

function dispatchControlChange(el: HTMLElement): void {
  if (typeof Event === 'undefined' || typeof el.dispatchEvent !== 'function')
    return;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function findOwnChild(outer: HTMLElement, selector: string): HTMLElement | null {
  for (const candidate of outer.querySelectorAll<HTMLElement>(selector)) {
    if (candidate.closest('.formkit-outer') === outer)
      return candidate;
  }
  return null;
}

export function mountVisualSettingsPolish(
  form: HTMLFormElement,
  lookupNode?: LookupFormKitNode,
): () => void {
  const doc = form.ownerDocument;
  const cleanups: Array<() => void> = [];
  let disposed = false;
  let queued = false;

  const listen = (
    target: EventTarget | null | undefined,
    type: string,
    handler: (event: Event) => void,
  ) => {
    if (!target || typeof target.addEventListener !== 'function')
      return;
    target.addEventListener(type, handler);
    cleanups.push(() => target.removeEventListener(type, handler));
  };

  const watchNode = (nodeId: string, onUpdate: () => void) => {
    const node = lookupNode?.(nodeId);
    if (!node?.on)
      return;
    const receipts = ['input', 'commit'].map((ev) => node.on!(ev, onUpdate));
    cleanups.push(() => {
      for (const receipt of receipts) {
        node.off?.(receipt);
      }
    });
  };

  const closeAllHelp = (except?: HTMLElement | null) => {
    for (const wrap of form.querySelectorAll<HTMLElement>('[data-sky-help-wrap][data-open="true"]')) {
      if (except && wrap === except)
        continue;
      wrap.removeAttribute('data-open');
      const btn = wrap.querySelector<HTMLElement>('[data-sky-help-trigger]');
      btn?.setAttribute('aria-expanded', 'false');
    }
  };

  listen(doc as unknown as EventTarget, 'click', (event) => {
    const target = event.target as HTMLElement | null;
    const activeWrap = target && typeof target.closest === 'function'
      ? target.closest<HTMLElement>('[data-sky-help-wrap]')
      : null;
    if (!activeWrap) {
      closeAllHelp();
    }
  });

  listen(doc as unknown as EventTarget, 'keydown', (event) => {
    if ((event as KeyboardEvent).key === 'Escape') {
      closeAllHelp();
    }
  });

  function enhanceHelpTooltips(): void {
    for (const outer of form.querySelectorAll<HTMLElement>('.formkit-outer')) {
      if (outer.hasAttribute('data-sky-help-enhanced'))
        continue;
      const help = findOwnChild(outer, '.formkit-help');
      if (!help)
        continue;
      const text = (help.textContent || '').trim();
      if (!text)
        continue;
      const label = findOwnChild(outer, '.formkit-label, .formkit-legend');
      if (!label)
        continue;

      outer.setAttribute('data-sky-help-enhanced', 'true');
      help.setAttribute('data-sky-help-collapsed', '');

      const wrap = doc.createElement('span');
      wrap.className = 'sky-help-wrap';
      wrap.setAttribute('data-sky-help-wrap', '');

      const trigger = doc.createElement('button');
      trigger.type = 'button';
      trigger.className = 'sky-help-trigger';
      trigger.textContent = '?';
      trigger.setAttribute('data-sky-help-trigger', '');
      trigger.setAttribute('aria-label', `说明：${text}`);
      trigger.setAttribute('aria-expanded', 'false');

      const popover = doc.createElement('span');
      popover.className = 'sky-help-popover';
      popover.textContent = text;
      popover.setAttribute('role', 'tooltip');
      popover.setAttribute('data-sky-help-popover', '');

      listen(trigger, 'click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const isOpen = wrap.getAttribute('data-open') === 'true';
        closeAllHelp(isOpen ? null : wrap);
        if (isOpen) {
          wrap.removeAttribute('data-open');
          trigger.setAttribute('aria-expanded', 'false');
        }
        else {
          wrap.setAttribute('data-open', 'true');
          trigger.setAttribute('aria-expanded', 'true');
        }
      });

      wrap.append(trigger, popover);
      label.append(wrap);
    }
  }

  function enhanceRangeInputs(): void {
    for (const input of form.querySelectorAll<HTMLInputElement>('input[type="range"]')) {
      if (input.hasAttribute('data-sky-range-enhanced'))
        continue;
      input.setAttribute('data-sky-range-enhanced', 'true');

      const id = input.id || input.getAttribute('id') || '';
      const pill = doc.createElement('span');
      pill.className = 'sky-range-pill';
      pill.setAttribute('data-sky-range-pill', id);
      insertAfter(input, pill);

      let previewWin: HTMLElement | null = null;
      if (id === GLASS_CLARITY_ID) {
        const outer = input.closest<HTMLElement>('.formkit-outer') || input.parentElement;
        if (outer && !outer.querySelector('[data-sky-glass-preview]')) {
          const preview = doc.createElement('div');
          preview.className = 'sky-glass-preview';
          preview.setAttribute('data-sky-glass-preview', '');
          preview.setAttribute('aria-hidden', 'true');

          const stage = doc.createElement('div');
          stage.className = 'sky-glass-preview-stage';

          previewWin = doc.createElement('div');
          previewWin.className = 'sky-glass-preview-win';
          previewWin.setAttribute('data-sky-glass-preview-win', '');

          const side = doc.createElement('div');
          side.className = 'sky-glass-preview-side';
          const dots = doc.createElement('div');
          dots.className = 'sky-glass-preview-dots';
          dots.append(doc.createElement('i'), doc.createElement('i'), doc.createElement('i'));
          side.append(dots);

          const main = doc.createElement('div');
          main.className = 'sky-glass-preview-main';
          const barTitle = doc.createElement('span');
          barTitle.className = 'sky-glass-preview-bar is-title';
          const barBody = doc.createElement('span');
          barBody.className = 'sky-glass-preview-bar';
          const barShort = doc.createElement('span');
          barShort.className = 'sky-glass-preview-bar is-short';
          main.append(barTitle, barBody, barShort);

          previewWin.append(side, main);
          stage.append(previewWin);

          const scale = doc.createElement('div');
          scale.className = 'sky-glass-preview-scale';
          const leftEnd = doc.createElement('span');
          leftEnd.textContent = '清透';
          const rightEnd = doc.createElement('span');
          rightEnd.textContent = '着色';
          scale.append(leftEnd, rightEnd);

          preview.append(stage, scale);
          const inner = findOwnChild(outer, '.formkit-inner') || input.parentElement;
          const anchor = inner && inner.parentElement === outer ? inner : null;
          insertBeforeSafe(outer, preview, anchor);
        }
      }

      const syncRange = () => {
        const nodeVal = id ? lookupNode?.(id)?.value : undefined;
        const val = input.value !== '' && input.value !== undefined ? input.value : (nodeVal ?? '0');
        pill.textContent = formatRangeReadout(id, val);
        if (previewWin) {
          const ratio = (clampClarity(val) / 100).toFixed(2);
          setCssVar(previewWin, '--sky-preview-clarity', ratio);
          previewWin.setAttribute('data-clarity', ratio);
        }
      };

      listen(input, 'input', syncRange);
      listen(input, 'change', syncRange);
      if (id) {
        watchNode(id, syncRange);
      }
      syncRange();
    }
  }

  function enhanceEquipmentFoilPicker(): void {
    const control = form.querySelector<HTMLElement>(`#${FOIL_SELECT_ID}`);
    if (!control)
      return;
    const outer = control.closest<HTMLElement>('.formkit-outer') || control.parentElement;
    if (!outer || outer.hasAttribute('data-sky-foil-enhanced'))
      return;
    outer.setAttribute('data-sky-foil-enhanced', 'true');

    const grid = doc.createElement('div');
    grid.className = 'sky-foil-grid';
    grid.setAttribute('role', 'radiogroup');
    grid.setAttribute('aria-label', '3D 卡面材质');
    grid.setAttribute('data-sky-foil-grid', '');

    const buttons = new Map<string, HTMLButtonElement>();

    const readCurrent = (): string => {
      const nodeVal = lookupNode?.(FOIL_SELECT_ID)?.value;
      if (typeof nodeVal === 'string' && nodeVal)
        return nodeVal;
      const domVal = (control as HTMLSelectElement).value;
      if (typeof domVal === 'string' && domVal)
        return domVal;
      return EQUIPMENT_FOIL_FINISHES[0].value;
    };

    const syncSelection = (forcedValue?: string) => {
      const active = forcedValue || readCurrent();
      for (const [val, btn] of buttons) {
        const selected = val === active;
        btn.setAttribute('aria-checked', selected ? 'true' : 'false');
        btn.toggleAttribute('data-selected', selected);
        btn.className = selected ? 'sky-foil-card is-selected' : 'sky-foil-card';
      }
    };

    for (const option of EQUIPMENT_FOIL_FINISHES) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'sky-foil-card';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('data-foil', option.value);
      btn.setAttribute('aria-checked', 'false');

      const swatch = doc.createElement('span');
      swatch.className = `sky-foil-swatch sky-foil-swatch--${option.value}`;
      swatch.setAttribute('aria-hidden', 'true');

      const text = doc.createElement('span');
      text.className = 'sky-foil-label';
      text.textContent = option.label;

      listen(btn, 'click', (event) => {
        event.preventDefault();
        const node = lookupNode?.(FOIL_SELECT_ID);
        if (node?.input) {
          void node.input(option.value, false);
        }
        if ('value' in control) {
          (control as HTMLSelectElement).value = option.value;
          dispatchControlChange(control);
        }
        syncSelection(option.value);
      });

      btn.append(swatch, text);
      buttons.set(option.value, btn);
      grid.append(btn);
    }

    const inner = findOwnChild(outer, '.formkit-inner') || control.parentElement;
    if (inner && inner.parentElement === outer) {
      insertAfter(inner, grid);
    }
    else {
      outer.append(grid);
    }

    listen(control, 'input', () => syncSelection());
    listen(control, 'change', () => syncSelection());
    watchNode(FOIL_SELECT_ID, () => syncSelection());
    syncSelection();
  }

  function enhanceTypographySpecimen(): void {
    const control = form.querySelector<HTMLElement>(`#${CJK_SWITCH_ID}`);
    if (!control)
      return;
    const outer = control.closest<HTMLElement>('.formkit-outer') || control.parentElement;
    if (!outer || outer.hasAttribute('data-sky-cjk-enhanced'))
      return;
    outer.setAttribute('data-sky-cjk-enhanced', 'true');

    const specimen = doc.createElement('div');
    specimen.className = 'sky-cjk-specimen';
    specimen.setAttribute('data-sky-cjk-specimen', '');
    specimen.setAttribute('aria-live', 'polite');

    const sample = doc.createElement('span');
    sample.className = 'sky-cjk-sample';
    const makeToken = (text: string) => {
      const span = doc.createElement('span');
      span.textContent = text;
      return span;
    };
    const makeGap = () => {
      const gap = doc.createElement('span');
      gap.className = 'sky-cjk-gap';
      gap.setAttribute('aria-hidden', 'true');
      return gap;
    };
    sample.append(
      makeToken('第'),
      makeGap(),
      makeToken('1'),
      makeGap(),
      makeToken('版'),
      makeGap(),
      makeToken('macOS'),
    );

    const badge = doc.createElement('span');
    badge.className = 'sky-cjk-badge';
    badge.setAttribute('data-sky-cjk-badge', '');

    specimen.append(sample, badge);
    outer.append(specimen);

    const readChecked = (): boolean => {
      const nodeVal = lookupNode?.(CJK_SWITCH_ID)?.value;
      if (typeof nodeVal === 'boolean')
        return nodeVal;
      if ('checked' in control && typeof (control as HTMLInputElement).checked === 'boolean')
        return (control as HTMLInputElement).checked;
      return control.getAttribute('aria-checked') === 'true';
    };

    const syncSpecimen = () => {
      const spaced = readChecked();
      specimen.setAttribute('data-spaced', spaced ? 'true' : 'false');
      badge.textContent = spaced ? '自动留白' : '紧凑原始';
    };

    listen(control, 'change', syncSpecimen);
    listen(control, 'input', syncSpecimen);
    watchNode(CJK_SWITCH_ID, syncSpecimen);
    syncSpecimen();
  }

  function scan(): void {
    if (disposed)
      return;
    enhanceHelpTooltips();
    enhanceRangeInputs();
    enhanceEquipmentFoilPicker();
    enhanceTypographySpecimen();
  }

  function scheduleScan(): void {
    if (disposed || queued)
      return;
    queued = true;
    const run = () => {
      queued = false;
      scan();
    };
    if (typeof queueMicrotask === 'function') {
      queueMicrotask(run);
    }
    else {
      void Promise.resolve().then(run);
    }
  }

  let observer: MutationObserver | undefined;
  if (typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(scheduleScan);
    observer.observe(form, { childList: true, subtree: true });
  }

  scan();

  return () => {
    disposed = true;
    observer?.disconnect();
    for (const cleanup of cleanups) {
      cleanup();
    }
    cleanups.length = 0;
  };
}
