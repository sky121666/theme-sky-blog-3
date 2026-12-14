import { WALLPAPER_PRESET_OPTIONS, getWallpaperPreset } from '../config-schema/wallpaper-presets.ts';
import type { LookupFormKitNode } from './settings-visual.ts';

const cards = [
  ['visual_background_preset', '内置墙纸', Object.fromEntries(WALLPAPER_PRESET_OPTIONS.map(item => [item.value, item.label]))],
  ['visual_color_scheme', '外观模式', { system: '自动', light: '浅色', dark: '深色' }],
  ['general_startup_mode', '启动方式', { direct: '普通显示', boot: '开机启动' }],
  ['pages_archives_default_view', '默认视图', { split: '分栏列表', 'time-machine': '时光机栈' }],
  ['plugins_photos_default_layout', '默认布局', { masonry: '瀑布流', grid: '规整网格' }],
] as const;

function parseColor(value: string) {
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(value)?.[1];
  if (hex) {
    const full = hex.length < 5 ? [...hex].map(c => c + c).join('') : hex;
    return { color: '#' + full.slice(0, 6), alpha: parseInt(full.slice(6) || 'ff', 16) / 255 };
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*(\d*\.?\d+%?))?\s*\)$/i.exec(value);
  if (!rgb) return;
  const channels = rgb.slice(1, 4).map(Number);
  const alpha = rgb[4] ? parseFloat(rgb[4]) / (rgb[4].endsWith('%') ? 100 : 1) : 1;
  if (channels.some(n => n > 255) || alpha > 1) return;
  return { color: '#' + channels.map(n => n.toString(16).padStart(2, '0')).join(''), alpha };
}

export function createSettingsPreviews(form: HTMLFormElement, lookup?: LookupFormKitNode) {
  const doc = form.ownerDocument;
  const mounted = new Map<string, { sources: unknown[]; root: HTMLElement; dispose: () => void }>();
  function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = '') {
    const el = doc.createElement(tag);
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  }
  function button(parent: HTMLElement, text = '') {
    const el = add(parent, 'button', text);
    el.type = 'button';
    return el;
  }
  type View = {
    root: HTMLElement;
    read: (id: string, fallback?: unknown) => unknown;
    write: (value: string) => void;
    on: (el: HTMLElement, event: string, fn: (event: Event) => void) => void;
  };

  // Conditional FormKit fields can be replaced without unmounting the section.
  function bind(ids: string[], kind: string, build: (view: View) => () => void, before = false) {
    const id = ids[0];
    const controls = ids.map(key => form.querySelector<HTMLInputElement>('#' + key));
    const control = controls[0];
    const schemaHost = form.querySelector<HTMLElement>('.sky-host-' + id);
    const host = schemaHost
      || control?.closest<HTMLElement>('.formkit-outer') || control?.parentElement;
    const old = mounted.get(id);
    if (!host && !old) return;
    const nodes = ids.map(key => lookup?.(key));
    const isCards = kind === 'mode-cards';
    // Halo toggles can render a grid directly in the field, without an inner
    // wrapper or even an input id. Only take over the dedicated schema host.
    const native: Element[] = [];
    if (isCards && schemaHost) {
      const metadata = [
        '.formkit-label', '.formkit-legend', '.formkit-help', '.formkit-messages', '.formkit-message',
        '[role="alert"]', 'legend', 'h1', 'h2', 'h3', 'h4', '[role="heading"]', `label[for="${id}"]`,
      ].join(',');
      function collect(parent: Element) {
        for (const child of parent.children) {
          if (child === old?.root || child.matches(metadata)) continue;
          if (child.querySelector(metadata)) collect(child);
          else native.push(child);
        }
      }
      collect(schemaHost);
    } else if (isCards && control && host?.contains(control)) {
      const inner = control.closest('.formkit-inner');
      native.push(inner && inner !== host && host.contains(inner) ? inner : control);
    }
    const sources = [host, ...controls, ...nodes, ...native];
    if (old && host?.contains(old.root) && sources.length === old.sources.length
      && sources.every((v, i) => old.sources[i] === v)) return;
    const hadFocus = old?.root.contains(doc.activeElement);
    old?.dispose();
    mounted.delete(id);
    if (!host || (isCards && (!nodes[0]?.input || !native.length))) return;
    const root = doc.createElement('div');
    root.setAttribute('data-sky-' + kind, id);
    const cleanup: Array<() => void> = [];
    const on: View['on'] = (el, type, fn) => {
      el.addEventListener(type, fn);
      cleanup.push(() => el.removeEventListener(type, fn));
    };
    const values = new Map<string, unknown>();
    const read: View['read'] = (key, fallback) => values.get(key) ?? fallback;
    function write(value: string) {
      if (control?.disabled) return;
      void nodes[0]?.input?.(value, false);
      if (control && 'value' in control && control.type !== 'radio') {
        control.value = value;
        if (!isCards && typeof Event !== 'undefined' && typeof control.dispatchEvent === 'function') {
          for (const type of ['input', 'change']) control.dispatchEvent(new Event(type, { bubbles: true }));
        }
      }
      values.set(id, value);
      update();
    }
    const update = build({ root, read, write, on });
    ids.forEach((key, i) => {
      const el = controls[i];
      const node = nodes[i];
      const domValue = () => el?.type === 'checkbox' ? el.checked : el?.value;
      values.set(key, node?.value ?? domValue());
      for (const type of ['input', 'change']) {
        if (el) on(el, type, () => {
          values.set(key, domValue());
          update();
        });
      }
      if (node?.on) {
        for (const type of ['input', 'commit']) {
          const receipt = node.on(type, (event?: { payload?: unknown }) => {
            values.set(key, event?.payload ?? node.value);
            update();
          });
          cleanup.push(() => node.off?.(receipt));
        }
      }
    });
    update();
    if (before && typeof host.insertBefore === 'function') host.insertBefore(root, host.children[0] || null);
    else host.append(root);
    const transferFocus = native.some(el => el.contains(doc.activeElement));
    for (const el of native) el.setAttribute('data-sky-native-choice', '');
    if (hadFocus || transferFocus) root.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    mounted.set(id, { root, sources, dispose() {
      for (const fn of cleanup) fn();
      for (const el of native) el.removeAttribute('data-sky-native-choice');
      root.remove();
    } });
  }

  function choices() {
    for (const [id, title, options] of cards) {
      const wallpaper = id === 'visual_background_preset';
      const startup = id === 'general_startup_mode';
      bind(startup ? [id, 'general_startup_logo_mode'] : [id], 'mode-cards', ({ root, read, write, on }) => {
        root.setAttribute('role', 'radiogroup');
        root.setAttribute('aria-label', title);
        const entries = Object.entries(options);
        const buttons = entries.map(([value, label], index) => {
          const btn = button(root);
          btn.setAttribute('role', 'radio');
          btn.setAttribute('data-mode', value);
          const art = add(btn, 'span');
          art.setAttribute('aria-hidden', 'true');
          if (wallpaper) {
            art.style.background = `url("${getWallpaperPreset(value).render}") center / cover no-repeat`;
          } else {
            for (let i = 0; i < 3; i++) add(art, 'i');
          }
          add(btn, 'span', label);
          on(btn, 'click', () => write(value));
          on(btn, 'keydown', (event) => {
            const key = (event as KeyboardEvent).key;
            if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(key)) return;
            event.preventDefault();
            const next = (index + (['ArrowRight', 'ArrowDown'].includes(key) ? 1 : -1) + entries.length) % entries.length;
            write(entries[next][0]);
            buttons[next].focus?.();
          });
          return btn;
        });
        return () => {
          const current = wallpaper ? getWallpaperPreset(read(id)).value : read(id);
          const selected = Math.max(0, entries.findIndex(([value]) => value === current));
          buttons.forEach((btn, i) => {
            btn.tabIndex = i === selected ? 0 : -1;
            btn.setAttribute('aria-checked', String(i === selected));
          });
          if (startup) root.setAttribute('data-logo', String(read('general_startup_logo_mode', 'apple')));
        };
      });
    }
  }

  function dock() {
    const prefix = 'desktop_dock_';
    const fields = ['settings_enabled', 'icon_size', 'icon_gap', 'padding', 'magnification', 'magnification_scale', 'show_labels', 'glass_blur', 'glass_opacity'];
    bind(fields.map(k => prefix + k), 'dock-preview', ({ root, read }) => {
      const tray = add(root, 'div');
      const icons = ['文章', '图库', '音乐', '系统设置'].map((name, i) => {
        const icon = add(tray, 'span', ['✎', '✿', '♫', '⚙︎'][i]);
        icon.setAttribute('data-label', name);
        return icon;
      });
      const get = (key: string, fallback: unknown) => read(prefix + key, fallback);
      return () => {
        tray.style.gap = Number(get('icon_gap', 4)) * .7 + 'px';
        tray.style.padding = Number(get('padding', 6)) * .7 + 'px';
        tray.style.fontSize = Number(get('icon_size', 48)) * .6 + 'px';
        tray.style.backdropFilter = 'blur(' + Number(get('glass_blur', 60)) * .18 + 'px)';
        tray.style.backgroundColor = 'rgb(255 255 255 / ' + get('glass_opacity', 28) + '%)';
        root.setAttribute('data-labels', String(get('show_labels', true)));
        const scale = String(get('magnification', true) ? get('magnification_scale', 1.4) : 1);
        root.style.setProperty?.('--sky-zoom', scale);
        root.setAttribute('data-scale', scale);
        icons[3].hidden = !get('settings_enabled', true);
      };
    }, true);
  }

  function time() {
    const prefix = 'desktop_menubar_time_';
    bind(['enabled', 'desktop_preset', 'mobile_preset', 'hour_cycle'].map(k => prefix + k), 'menubar-time-preview', ({ root, read }) => {
      const rows = ['桌面', '手机'].map(label => add(add(root, 'div', label), 'span'));
      return () => {
        root.hidden = !read(prefix + 'enabled', true);
        const clock = String(read(prefix + 'hour_cycle')) === '24' ? '14:30' : '下午 2:30';
        const samples: Record<string, string> = {
          'time-seconds': clock + ':05', 'date-time': '12月7日 ' + clock,
          'weekday-date-time': '周一 12月7日 ' + clock, 'month-day-weekday-time': '12月7日 周一 ' + clock,
        };
        rows.forEach((row, i) => {
          const preset = read(prefix + (i ? 'mobile_preset' : 'desktop_preset'), i ? 'time-only' : 'month-day-weekday-time');
          row.textContent = samples[String(preset)] || clock;
        });
      };
    });
  }

  function menuColor(mode: string) {
    const id = 'desktop_menubar_dropdown_' + mode + '_bg';
    bind([id], 'rgba-helper', ({ root, read, write, on }) => {
      const sample = add(root, 'div');
      const menu = add(sample, 'span');
      const palette = add(root, 'div');
      const color = doc.createElement('input');
      color.type = 'color';
      color.setAttribute('aria-label', '菜单颜色');
      const opacity = doc.createElement('input');
      opacity.type = 'range';
      opacity.min = '0';
      opacity.max = '100';
      opacity.value = '100';
      opacity.setAttribute('aria-label', '菜单不透明度');
      const apply = () => {
        const rgb = color.value.slice(1).match(/../g)?.map(v => parseInt(v, 16));
        if (rgb?.length === 3) write('rgba(' + rgb.join(', ') + ', ' + Number(opacity.value) / 100 + ')');
      };
      for (const [hex, name] of Object.entries({ '#585c64': '岩灰', '#464a52': '石墨', '#243352': '午夜蓝', '#625677': '暮紫', '#e2e8f0': '银白' })) {
        const dot = button(palette);
        dot.style.backgroundColor = hex;
        dot.setAttribute('aria-label', name);
        on(dot, 'click', () => { color.value = hex; apply(); });
      }
      palette.append(color, opacity);
      const output = add(palette, 'span');
      on(color, 'input', apply);
      on(opacity, 'input', apply);
      return () => {
        const raw = String(read(id, '')).trim();
        menu.style.backgroundColor = raw;
        const parsed = parseColor(raw);
        opacity.disabled = !parsed;
        output.textContent = parsed ? Math.round(parsed.alpha * 100) + '%' : '—';
        if (!parsed) return;
        color.value = parsed.color;
        opacity.value = String(Math.round(parsed.alpha * 100));
      };
    });
  }

  function scan() {
    choices();
    dock();
    time();
    menuColor('light');
    menuColor('dark');
    const nums = 'visual_typography_tabular_nums';
    bind([nums], 'tabular-specimen', ({ root, read }) => {
      root.className = 'sky-cjk-specimen';
      const digits = add(root, 'span', '08:56:12\n11:11:11');
      digits.style.whiteSpace = 'pre';
      const badge = add(root, 'span');
      badge.className = 'sky-cjk-badge';
      return () => {
        const enabled = !!read(nums, true);
        root.setAttribute('data-tabular', String(enabled));
        root.style.fontVariantNumeric = enabled ? 'tabular-nums' : 'proportional-nums';
        badge.textContent = enabled ? '等宽对齐' : '比例数字';
      };
    });
    const clock = 'pages_auth_lockscreen_clock';
    const glass = 'pages_auth_lockscreen_glass_card';
    bind([clock, glass], 'lockscreen-preview', ({ root, read }) => {
      const time = add(root, 'strong', '09:41');
      add(root, 'span');
      return () => {
        time.hidden = !read(clock, true);
        root.setAttribute('data-glass', String(read(glass, true)));
      };
    }, true);
  }
  return { scan, dispose() {
    for (const view of mounted.values()) view.dispose();
    mounted.clear();
  } };
}
