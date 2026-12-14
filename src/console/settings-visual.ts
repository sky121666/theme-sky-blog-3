import { createSettingsPreviews } from './settings-previews.ts';
import { sanitizeHexColor, sanitizeWallpaperUrl } from '../config-schema/sanitize.ts';
import { WALLPAPER_PRESET_OPTIONS } from '../config-schema/wallpaper-presets.ts';

const WALLPAPER_COLORS = {
  '#0f172a': '深海蓝', '#1c1c1e': '石墨黑', '#596b5b': '松绿色', '#748a9b': '雾蓝色',
  '#a48b95': '藕粉色', '#c3b59d': '浅沙色', '#e6e5e0': '暖灰色',
};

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
  desktop_dock_glass_blur: '%',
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
  const previews = createSettingsPreviews(form, lookupNode);
  cleanups.push(previews.dispose);
  let disposed = false;
  let queued = false;

  const listen = (
    target: EventTarget | null | undefined,
    type: string,
    handler: (event: Event) => void,
    disposers = cleanups,
  ) => {
    if (!target || typeof target.addEventListener !== 'function')
      return;
    target.addEventListener(type, handler);
    disposers.push(() => target.removeEventListener(type, handler));
  };

  const watchNode = (nodeId: string, onUpdate: () => void, disposers = cleanups) => {
    const node = lookupNode?.(nodeId);
    if (!node?.on)
      return;
    const receipts = ['input', 'commit'].map((ev) => node.on!(ev, onUpdate));
    disposers.push(() => {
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
      cleanups.push(() => {
        wrap.remove();
        outer.removeAttribute('data-sky-help-enhanced');
        help.removeAttribute('data-sky-help-collapsed');
      });
    }
  }

  const rangeCleanups = new Map<HTMLInputElement, Array<() => void>>();
  cleanups.push(() => {
    for (const disposers of rangeCleanups.values()) {
      for (const dispose of disposers) dispose();
    }
    rangeCleanups.clear();
  });
  function enhanceRangeInputs(): void {
    for (const [input, disposers] of rangeCleanups) {
      if (form.contains(input)) continue;
      for (const dispose of disposers) dispose();
      rangeCleanups.delete(input);
    }
    for (const input of form.querySelectorAll<HTMLInputElement>('input[type="range"]')) {
      if (input.closest('[data-sky-rgba-helper]') || input.hasAttribute('data-sky-range-enhanced'))
        continue;
      const disposers: Array<() => void> = [];
      rangeCleanups.set(input, disposers);
      input.setAttribute('data-sky-range-enhanced', 'true');

      const id = input.id || input.getAttribute('id') || '';
      const pill = doc.createElement('span');
      pill.className = 'sky-range-pill';
      pill.setAttribute('data-sky-range-pill', id);
      insertAfter(input, pill);
      disposers.push(() => {
        pill.remove();
        input.removeAttribute('data-sky-range-enhanced');
      });

      let previewWin: HTMLElement | null = null;
      if (id === GLASS_CLARITY_ID) {
        const outer = input.closest<HTMLElement>('.formkit-outer') || input.parentElement;
        if (outer && !outer.querySelector('[data-sky-glass-preview]')) {
          const preview = doc.createElement('div');
          preview.className = 'sky-glass-preview';
          preview.setAttribute('data-sky-glass-preview', '');
          disposers.push(() => preview.remove());

          const stage = doc.createElement('div');
          stage.className = 'sky-glass-preview-stage';

          previewWin = doc.createElement('div');
          previewWin.className = 'sky-glass-preview-win';
          previewWin.setAttribute('data-sky-glass-preview-win', '');

          const side = doc.createElement('div');
          side.className = 'sky-glass-preview-side';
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
          rightEnd.textContent = '浓郁';
          scale.append(leftEnd, rightEnd);

          const win = previewWin;
          const modes = doc.createElement('div');
          modes.className = 'sky-glass-modes';
          const selectMode = (mode: string) => {
            preview.setAttribute('data-mode', mode);
            for (const btn of modes.querySelectorAll('[data-preview-mode]'))
              btn.setAttribute('aria-pressed', String(btn.getAttribute('data-preview-mode') === mode));
          };
          for (const mode of ['light', 'dark']) {
            const btn = doc.createElement('button');
            btn.type = 'button';
            btn.textContent = mode === 'light' ? '浅色' : '深色';
            btn.setAttribute('data-preview-mode', mode);
            listen(btn, 'click', () => selectMode(mode), disposers);
            modes.append(btn);
          }
          selectMode('light');
          for (const field of ['tint_light', 'tint_dark', 'edge_refraction']) {
            const key = 'visual_glass_' + field;
            const el = form.querySelector<HTMLInputElement>('#' + key);
            const edge = field === 'edge_refraction';
            const render = (value: unknown) => {
              if (edge) win.setAttribute('data-edge', String(value ?? true));
              else setCssVar(win, '--sky-' + field.replace('_', '-'), String(Number(value ?? 1)));
            };
            const dom = () => edge ? el?.checked : el?.value;
            listen(el, 'input', () => render(dom()), disposers);
            listen(el, 'change', () => render(dom()), disposers);
            watchNode(key, () => render(lookupNode?.(key)?.value), disposers);
            render(lookupNode?.(key)?.value ?? dom());
          }
          preview.append(modes, stage, scale);
          const inner = findOwnChild(outer, '.formkit-inner') || input.parentElement;
          const anchor = inner && inner.parentElement === outer ? inner : null;
          insertBeforeSafe(outer, preview, anchor);
        }
      }

      const syncRange = (fromNode = false) => {
        const nodeVal = id ? lookupNode?.(id)?.value : undefined;
        const val = fromNode && nodeVal != null ? nodeVal : input.value !== '' && input.value !== undefined ? input.value : (nodeVal ?? '0');
        pill.textContent = formatRangeReadout(id, val);
        if (previewWin) {
          const ratio = (clampClarity(val) / 100).toFixed(2);
          setCssVar(previewWin, '--sky-preview-clarity', ratio);
          previewWin.setAttribute('data-clarity', ratio);
        }
      };

      listen(input, 'input', () => syncRange(), disposers);
      listen(input, 'change', () => syncRange(), disposers);
      if (id) {
        watchNode(id, () => syncRange(true), disposers);
      }
      syncRange(true);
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
    cleanups.push(() => { grid.remove(); outer.removeAttribute('data-sky-foil-enhanced'); });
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
    cleanups.push(() => { specimen.remove(); outer.removeAttribute('data-sky-cjk-enhanced'); });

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

  let wallpaper: {
    host: HTMLElement;
    group: VisualFormKitNode;
    placeColors: () => void;
    dispose: () => void;
  } | undefined;
  cleanups.push(() => wallpaper?.dispose());

  function mountWallpaper(): void {
    const host = form.querySelector<HTMLElement>('[data-sky-wallpaper-preview]');
    const group = lookupNode?.('visual_background_group');
    if (wallpaper && wallpaper.host === host && wallpaper.group === group) {
      wallpaper.placeColors();
      return;
    }
    wallpaper?.dispose();
    wallpaper = undefined;
    if (!host || !lookupNode || !group || host.hasAttribute('data-sky-wallpaper-mounted'))
      return;
    host.setAttribute('data-sky-wallpaper-mounted', 'true');
    const disposers: Array<() => void> = [];
    const stage = doc.createElement('div');
    const note = doc.createElement('span');
    note.setAttribute('role', 'status');
    stage.append(note);
    const swatches = doc.createElement('div');
    swatches.className = 'sky-wallpaper-colors';
    host.append(stage);
    const placeColors = () => {
      const outer = form.querySelector('#visual_background_solid_color')?.closest('.formkit-outer');
      if (outer && swatches.parentElement !== outer)
        outer.append(swatches);
      else if (!outer && swatches.parentElement)
        swatches.remove();
    };
    const buttons = new Map<string, HTMLButtonElement>();
    for (const [color, label] of Object.entries(WALLPAPER_COLORS)) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.style.backgroundColor = color;
      button.setAttribute('aria-label', label);
      button.setAttribute('data-color', color);
      listen(button, 'click', () => {
        void lookupNode('visual_background_solid_color')?.input?.(color, false);
      }, disposers);
      buttons.set(color, button);
      swatches.append(button);
    }
    // The group retains values when FormKit unmounts mode-specific controls.
    const sync = () => {
      const bg = group.value as Record<string, unknown> | undefined;
      const read = (key: string) => lookupNode('visual_background_' + key)?.value ?? bg?.[key];
      const mode = read('mode');
      const solid = mode === 'solid';
      const color = sanitizeHexColor(read('solid_color'), '#0f172a').toLowerCase();
      const url = mode === 'image' ? sanitizeWallpaperUrl(read('image_url')) : '';
      const rawPreset = String(read('preset'));
      const preset = WALLPAPER_PRESET_OPTIONS.find(item => item.value === rawPreset) || WALLPAPER_PRESET_OPTIONS[0];
      const flow = !solid && !url && read('flow') !== false;
      stage.className = 'sky-wallpaper-stage' + (flow ? ' wallpaper-flow wallpaper-' + preset.value : '');
      stage.style.background = solid ? color : url ? `url("${url}") center / cover no-repeat`
        : flow ? 'var(--flow-base)' : `url("${preset.render}") center / cover no-repeat`;
      note.hidden = mode !== 'image' || !!url;
      note.textContent = note.hidden ? '' : '图片不可用，已显示内置墙纸';
      swatches.hidden = !solid;
      for (const [value, button] of buttons)
        button.setAttribute('aria-pressed', String(solid && value === color));
    };
    if (group.on) {
      for (const event of ['input', 'commit', 'input.deep', 'commit.deep']) {
        const receipt = group.on(event, sync);
        disposers.push(() => group.off?.(receipt));
      }
    }
    listen(form, 'input', sync, disposers);
    listen(form, 'change', sync, disposers);
    wallpaper = {
      host, group, placeColors,
      dispose() {
        for (const dispose of disposers)
          dispose();
        host.removeAttribute('data-sky-wallpaper-mounted');
        stage.remove();
        swatches.remove();
      },
    };
    placeColors();
    sync();
  }

  function scan(): void {
    if (disposed)
      return;
    previews.scan();
    enhanceHelpTooltips();
    enhanceRangeInputs();
    mountWallpaper();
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
