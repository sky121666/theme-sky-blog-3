import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pluginStatusHints, renderPluginStatus } from '../src/console/plugin-status.ts';
const helpersMod = await import('../src/console/settings-dom.ts').catch(() => null);
const visualMod = await import('../src/console/settings-visual.ts').catch(() => null);

test('应用设置仅提示异常，权限不足和不完整列表不误报未安装', () => {
  const list = { last: true, items: [
    { metadata: { name: 'PluginMoments' }, spec: { enabled: false } },
    { metadata: { name: 'PluginPhotos' }, status: { phase: 'STARTING' } },
    { metadata: { name: 'steam' }, status: { phase: 'STARTED' } }
  ] };
  const hints = pluginStatusHints(list);
  assert.equal(hints.moments, '插件已停用');
  assert.equal(hints.photos, '插件尚未启动');
  assert.equal(hints.steam, undefined);
  assert.equal(hints.shop, undefined);
  assert.equal(hints.links, '插件未安装');
  assert.equal(pluginStatusHints({ ...list, last: false }).links, '无法确认插件状态');
  assert.equal(pluginStatusHints(null).moments, '无法确认插件状态');
  assert.equal(pluginStatusHints({ items: [{ metadata: { name: 'PluginPhotos' } }] }).photos, '无法确认插件状态');
});
function createMiniDom() {
  const elementsById = new Map();
  class MiniElement {
    constructor(tagName, ownerDocument) {
      this.tagName = String(tagName).toUpperCase();
      this.ownerDocument = ownerDocument;
      this.id = '';
      this.className = '';
      this.textContent = '';
      this.type = '';
      this.value = '';
      this.checked = false;
      this.tabIndex = -1;
      this.open = false;
      this.hidden = false;
      this.dataset = {};
      this.style = {};
      this.attributes = new Map();
      this.children = [];
      this.parentElement = null;
      this.listeners = new Map();
    }
    setAttribute(name, value) {
      const str = String(value);
      this.attributes.set(name, str);
      if (name === 'id') {
        this.id = str;
        this.ownerDocument._registerId(str, this);
      }
      if (name === 'class') {
        this.className = str;
      }
      if (name === 'type') {
        this.type = str;
      }
      if (name.startsWith('data-')) {
        const camel = name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[camel] = str;
      }
    }
    getAttribute(name) {
      if (name === 'id')
        return this.id || null;
      if (name === 'type')
        return this.type || this.attributes.get('type') || null;
      return this.attributes.has(name) ? this.attributes.get(name) : null;
    }
    hasAttribute(name) { return this.attributes.has(name) || (name === 'id' && Boolean(this.id)); }
    removeAttribute(name) { this.attributes.delete(name); }
    toggleAttribute(name, force) {
      const shouldSet = force === undefined ? !this.hasAttribute(name) : Boolean(force); if (shouldSet)
        this.setAttribute(name, '');
      else
        this.removeAttribute(name);
    }
    append(...nodes) {
      for (const node of nodes) {
        node.parentElement = this;
        this.children.push(node);
      }
    }
    insertBefore(newNode, refNode) {
      newNode.parentElement = this;
      if (!refNode) {
        this.children.push(newNode);
        return newNode;
      }
      const idx = this.children.indexOf(refNode);
      if (idx < 0)
        this.children.push(newNode);
      else
        this.children.splice(idx, 0, newNode);
      return newNode;
    }
    get nextSibling() { return this.nextElementSibling; }
    remove() {
      if (!this.parentElement)
        return; const idx = this.parentElement.children.indexOf(this); if (idx >= 0)
        this.parentElement.children.splice(idx, 1); this.parentElement = null;
    }
    get nextElementSibling() {
      if (!this.parentElement)
        return null; const idx = this.parentElement.children.indexOf(this); return idx >= 0 ? this.parentElement.children[idx + 1] || null : null;
    }
    get previousElementSibling() {
      if (!this.parentElement)
        return null; const idx = this.parentElement.children.indexOf(this); return idx > 0 ? this.parentElement.children[idx - 1] || null : null;
    }
    contains(target) {
      let cur = target;
      while (cur) {
        if (cur === this)
          return true;
        cur = cur.parentElement;
      }
      return false;
    }
    matches(selector) {
      return selector.split(',').some((part) => {
        const s = part.trim();
        if (!s)
          return false;
        if (s === 'details')
          return this.tagName === 'DETAILS';
        if (s === 'span')
          return this.tagName === 'SPAN';
        if (s.startsWith('#'))
          return this.id === s.slice(1);
        if (s.startsWith('.'))
          return this.className.split(/\s+/).includes(s.slice(1));
        if (s.includes('[')) {
          const tagMatch = /^([a-zA-Z0-9-]+)/.exec(s);
          if (tagMatch && this.tagName !== tagMatch[1].toUpperCase())
            return false;
          const attrMatches = [...s.matchAll(/\[([^\]]+)\]/g)];
          if (!attrMatches.length)
            return false;
          return attrMatches.every((m) => {
            const inner = m[1];
            const eqIdx = inner.indexOf('=');
            if (eqIdx < 0)
              return this.hasAttribute(inner);
            const attr = inner.slice(0, eqIdx);
            const expected = inner.slice(eqIdx + 1).replace(/^['"]|['"]$/g, '');
            return this.getAttribute(attr) === expected;
          });
        }
        return false;
      });
    }
    closest(selector) {
      let cur = this;
      while (cur) {
        if (cur.matches(selector))
          return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    querySelectorAll(selector) {
      if (selector === ':scope > span') {
        return this.children.filter((child) => child.tagName === 'SPAN');
      }
      const out = [];
      const walk = (node) => {
        for (const child of node.children) {
          if (child.matches(selector))
            out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    focus() { this.ownerDocument.activeElement = this; }
    getClientRects() { return []; }
    addEventListener(type, fn) {
      if (!this.listeners.has(type))
        this.listeners.set(type, new Set()); this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
    dispatchEvent(event) {
      const ev = { target: this, preventDefault() {}, stopPropagation() {}, ...event };
      for (const fn of this.listeners.get(ev.type) || []) {
        fn(ev);
      }
      return true;
    }
  }
  const docListeners = new Map();
  const doc = {
    activeElement: null,
    body: null,
    _registerId(id, el) { elementsById.set(id, el); },
    createElement(tag) { return new MiniElement(tag, doc); },
    getElementById(id) { return elementsById.get(id) || null; },
    addEventListener(type, fn) {
      if (!docListeners.has(type))
        docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { docListeners.get(type)?.delete(fn); },
    dispatchEvent(event) {
      for (const fn of docListeners.get(event.type) || []) {
        fn(event);
      }
      return true;
    },
  };
  doc.body = new MiniElement('body', doc);
  return { doc, MiniElement };
}
test('switches segment pill, opens ancestor <details>, and focuses invalid field when locating SkyBlogSettingsFeedback item', async () => {
  assert.ok(helpersMod, 'src/console/settings-dom.ts must exist');
  const { collectInvalidFields, locateInvalidField } = helpersMod;
  const { doc } = createMiniDom();
  const form = doc.createElement('form');
  form.setAttribute('id', 'desktop');
  doc.body.append(form);
  const segmentWrapper = doc.createElement('div');
  segmentWrapper.setAttribute('data-sky-settings-reveal', 'sky_desktop_section:menubar');
  segmentWrapper.setAttribute('data-sky-settings-section', '桌面 · 顶栏');
  form.append(segmentWrapper);
  const details = doc.createElement('details');
  details.open = false;
  segmentWrapper.append(details);
  const invalidInput = doc.createElement('input');
  invalidInput.setAttribute('id', 'desktop_menubar_dropdown_light_bg');
  details.append(invalidInput);
  const segmentNode = {
    value: 'dock', props: { options: [{ label: '顶部菜单栏', value: 'menubar' }, { label: 'Dock 程序坞', value: 'dock' }] },
    async input(val) { this.value = val; }
  };
  const mockRoot = {
    walk(visitor) {
      visitor({
        props: { id: 'desktop_menubar_dropdown_light_bg' }, context: { state: { valid: false } }, store: {
          rule_color: {
            type: 'validation', blocking: true,
            value: '请输入合法的 CSS 颜色值'
          }
        }
      });
    }
  };
  const fields = collectInvalidFields(form, mockRoot);
  assert.equal(fields.length, 1);
  assert.equal(fields[0].section, '桌面 · 顶栏');
  assert.deepEqual(fields[0].steps, ['sky_desktop_section:menubar']);
  const lookupNode = (id) => (id === 'sky_desktop_section' ? segmentNode : null);
  const result = await locateInvalidField(fields[0], form, lookupNode);
  assert.equal(result.located, true);
  assert.equal(segmentNode.value, 'menubar');
  assert.equal(details.open, true);
  assert.equal(doc.activeElement, invalidInput);
});
test('renders human-readable summary title and color swatch for repeater array cards without $value.category_id literals', () => {
  assert.ok(helpersMod, 'src/console/settings-dom.ts must exist');
  const { formatArrayItemSummary, syncArrayCardDom } = helpersMod;
  const { doc } = createMiniDom();
  const categoryNames = new Map([['cat-audio', '音频设备']]);
  const summaryNamed = formatArrayItemSummary('plugins_shop_category_appearances', { category_id: 'cat-audio', icon_mode: 'iconify', color: '#4CCBA0' }, 0, { categoryNames });
  assert.equal(summaryNamed.title, '音频设备');
  assert.ok(!summaryNamed.title.includes('$value'));
  assert.equal(summaryNamed.color, '#4CCBA0');
  const summaryUnnamed = formatArrayItemSummary('plugins_shop_category_appearances', { category_id: '', icon: 'sparkles' }, 0, { categoryNames });
  assert.equal(summaryUnnamed.title, '分类外观 #1');
  assert.ok(!summaryUnnamed.title.includes('$value'));
  const card = doc.createElement('button');
  const label = doc.createElement('span');
  label.textContent = '$valueLabel';
  card.append(label);
  const rawPlaceholder = doc.createElement('span');
  rawPlaceholder.textContent = '$value.category_id';
  card.append(rawPlaceholder);
  syncArrayCardDom(card, summaryNamed);
  assert.equal(rawPlaceholder.hidden, true);
  assert.ok(!label.hidden && card.children.includes(label));
  const spans = card.querySelector('[data-sky-array-summary]').querySelectorAll(':scope > span');
  assert.ok(spans.some((s) => s.textContent === '音频设备'));
  assert.ok(!spans.some((s) => s.textContent.includes('$value')));
  const swatch = card.querySelector('[data-sky-color-swatch]');
  assert.ok(swatch, 'Must render color swatch element when color is present');
  assert.equal(swatch.getAttribute('data-sky-color-swatch'), '#4CCBA0');
  syncArrayCardDom(card, summaryUnnamed);
  assert.equal(card.querySelectorAll('[data-sky-array-summary]').length, 1);
  assert.equal(card.querySelector('[data-sky-array-summary]').children[0].textContent, summaryUnnamed.title);
  assert.equal(card.querySelector('[data-sky-color-swatch]'), null);
});
test('builds ui-plugin/dist/ui-plugin.json cleanly without leaking vue or src/console into templates/assets/', () => {
  const manifestPath = path.resolve('ui-plugin/dist/ui-plugin.json');
  assert.equal(fs.existsSync(manifestPath), true, 'ui-plugin/dist/ui-plugin.json must be built');
  const uiManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(uiManifest.format, 'esm');
  assert.match(String(uiManifest.entry || ''), /^\.\/main\.[A-Za-z0-9_-]+\.js$/);
  const entryPath = path.resolve('ui-plugin/dist', uiManifest.entry);
  assert.equal(fs.existsSync(entryPath), true, 'ui-plugin entry bundle must exist');
  const entryCode = fs.readFileSync(entryPath, 'utf8');
  assert.ok(entryCode.includes('@formkit/core') && entryCode.includes('vue'), 'Must externalize @formkit/core and vue');
  assert.ok(entryCode.includes('SkyBlogSettingsFeedback'), 'Must export SkyBlogSettingsFeedback');
  const walkJs = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory())
      return walkJs(full);
    return full.endsWith('.js') ? [full] : [];
  });
  for (const jsFile of walkJs(path.resolve('templates/assets/js'))) {
    const content = fs.readFileSync(jsFile, 'utf8');
    assert.ok(!content.includes('SkyBlogSettingsFeedback'), `Console ui-plugin leaked into frontend visitor bundle: ${jsFile}`);
  }
});

test('mountVisualSettingsPolish enhances help tooltips, range pills, glass stage, 7 foil swatches, and CJK specimen without hiding validation messages', () => {
  assert.ok(visualMod, 'src/console/settings-visual.ts must exist');
  const { EQUIPMENT_FOIL_FINISHES, mountVisualSettingsPolish } = visualMod;
  assert.equal(EQUIPMENT_FOIL_FINISHES.length, 7);

  const { doc } = createMiniDom();
  const form = doc.createElement('form');
  doc.body.append(form);

  // 1. Glass clarity range with help + validation message
  const glassOuter = doc.createElement('div');
  glassOuter.className = 'formkit-outer';
  const glassLabel = doc.createElement('label');
  glassLabel.className = 'formkit-label';
  glassLabel.textContent = '玻璃通透度';
  const glassInner = doc.createElement('div');
  glassInner.className = 'formkit-inner';
  const glassRange = doc.createElement('input');
  glassRange.setAttribute('id', 'visual_glass_clarity');
  glassRange.setAttribute('type', 'range');
  glassRange.value = '50';
  glassInner.append(glassRange);
  const glassHelp = doc.createElement('div');
  glassHelp.className = 'formkit-help';
  glassHelp.textContent = '兼容系统降低透明度偏好';
  const glassErr = doc.createElement('li');
  glassErr.className = 'formkit-message';
  glassErr.textContent = '请输入有效数值';
  glassOuter.append(glassLabel, glassInner, glassHelp, glassErr);
  form.append(glassOuter);

  // 2. Equipment foil select
  const foilOuter = doc.createElement('div');
  foilOuter.className = 'formkit-outer';
  const foilInner = doc.createElement('div');
  foilInner.className = 'formkit-inner';
  const foilSelect = doc.createElement('select');
  foilSelect.setAttribute('id', 'plugins_equipments_default_card_finish');
  foilSelect.value = 'holo-iridescent';
  foilInner.append(foilSelect);
  foilOuter.append(foilInner);
  form.append(foilOuter);

  // 3. CJK autospace switch
  const cjkOuter = doc.createElement('div');
  cjkOuter.className = 'formkit-outer';
  const cjkSwitch = doc.createElement('input');
  cjkSwitch.setAttribute('id', 'visual_typography_cjk_autospace');
  cjkSwitch.setAttribute('type', 'checkbox');
  cjkSwitch.checked = true;
  cjkOuter.append(cjkSwitch);
  form.append(cjkOuter);

  const foilNode = {
    value: 'holo-iridescent',
    input(val) { this.value = val; },
  };
  const dispose = mountVisualSettingsPolish(form, (id) => (id === 'plugins_equipments_default_card_finish' ? foilNode : null));

  // Tooltip collapsed help, kept validation error untouched, toggles on click & Escape
  assert.equal(glassHelp.hasAttribute('data-sky-help-collapsed'), true);
  assert.equal(glassErr.hasAttribute('data-sky-help-collapsed'), false);
  const trigger = glassLabel.querySelector('[data-sky-help-trigger]');
  const wrap = glassLabel.querySelector('[data-sky-help-wrap]');
  assert.ok(trigger && wrap);
  trigger.dispatchEvent({ type: 'click' });
  assert.equal(wrap.getAttribute('data-open'), 'true');
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  assert.equal(wrap.getAttribute('data-open'), null);

  // Range readout pill & glass stage react to input
  const pill = glassOuter.querySelector('[data-sky-range-pill]');
  const previewWin = glassOuter.querySelector('[data-sky-glass-preview-win]');
  assert.equal(pill.textContent, '50%');
  assert.equal(previewWin.getAttribute('data-clarity'), '0.50');
  glassRange.value = '80';
  glassRange.dispatchEvent({ type: 'input' });
  assert.equal(pill.textContent, '80%');
  assert.equal(previewWin.getAttribute('data-clarity'), '0.80');

  // 7 foil swatch cards sync bidirectionally
  const foilCards = foilOuter.querySelectorAll('[data-foil]');
  assert.equal(foilCards.length, 7);
  const chromeBtn = foilOuter.querySelector('[data-foil="chrome"]');
  chromeBtn.dispatchEvent({ type: 'click' });
  assert.equal(foilNode.value, 'chrome');
  assert.equal(foilSelect.value, 'chrome');
  assert.equal(chromeBtn.getAttribute('aria-checked'), 'true');
  foilNode.value = 'etched';
  foilSelect.value = 'etched';
  foilSelect.dispatchEvent({ type: 'change' });
  assert.equal(foilOuter.querySelector('[data-foil="etched"]').getAttribute('aria-checked'), 'true');

  // CJK specimen toggles with switch
  const specimen = cjkOuter.querySelector('[data-sky-cjk-specimen]');
  assert.equal(specimen.getAttribute('data-spaced'), 'true');
  cjkSwitch.checked = false;
  cjkSwitch.dispatchEvent({ type: 'change' });
  assert.equal(specimen.getAttribute('data-spaced'), 'false');

  dispose();
});

test('one application switcher filters options and reveals display management for hidden errors', async () => {
  const { pluginsGroup } = await import('../src/config-schema/groups/plugins.ts');
  const schema = pluginsGroup.buildFormSchema();
  assert.equal(JSON.stringify(schema).match(/"\$formkit":"radio"/g).length, 1);
  assert.equal(schema.at(-1).$el, 'details');
  assert.ok(pluginsGroup.segments.some((item) => item.value === 'music'), 'pluginsGroup must include music tab');
  assert.ok(pluginsGroup.segments.some((item) => item.value === 'schedule'), 'pluginsGroup must include schedule tab');
  const shopPanel = schema.find((node) => node?.attrs?.['data-sky-settings-reveal'] === 'sky_plugin_section:shop');
  assert.ok(shopPanel?.attrs, 'shop panel must exist in pluginsGroup schema');
  const { doc } = createMiniDom();
  const form = doc.createElement('form');
  doc.body.append(form);
  const bar = doc.createElement('div');
  bar.setAttribute('data-sky-plugin-switcher', '');
  const wrapper = doc.createElement('label');
  wrapper.className = 'formkit-option';
  const radio = doc.createElement('input');
  radio.type = 'radio';
  radio.value = 'shop';
  wrapper.append(radio);
  bar.append(wrapper);
  const details = doc.createElement('details');
  const checkbox = doc.createElement('input');
  checkbox.setAttribute('id', 'sky_enabled_plugin_tabs');
  details.append(checkbox);
  const branch = doc.createElement('div');
  for (const [name, value] of Object.entries(shopPanel.attrs)) branch.setAttribute(name, value);
  const invalid = doc.createElement('input');
  invalid.setAttribute('id', 'plugins_shop_cat_appearance_id');
  branch.append(invalid);
  form.append(bar, branch, details);
  const [field] = helpersMod.collectInvalidFields(form, {
    walk: visit => visit({ props: { id: invalid.id }, store: { required: { type: 'validation', blocking: true, value: '必填' } }, context: { state: { valid: false } } })
  });
  const nodes = {
    sky_enabled_plugin_tabs: { value: [] },
    sky_plugin_section: { props: { options: pluginsGroup.segments }, input(value) { this.value = value; } }
  };
  const locate = () => helpersMod.locateInvalidField(field, form, id => nodes[id]);
  helpersMod.filterPluginOptions(form, []);
  assert.equal(wrapper.hidden, true);
  assert.match((await locate()).notice, /显示管理/);
  assert.equal(details.open, true);
  assert.equal(doc.activeElement, checkbox);
  nodes.sky_enabled_plugin_tabs.value = ['shop'];
  helpersMod.filterPluginOptions(form, ['shop']);
  assert.equal(wrapper.hidden, false);
  assert.equal((await locate()).located, true);
  assert.equal(nodes.sky_plugin_section.value, 'shop');
  assert.equal(doc.activeElement, invalid);
});

test('wallpaper group syncs flow, fallback, images and seven color shortcuts', async (t) => {
  const previous = globalThis.MutationObserver;
  let rescan;
  globalThis.MutationObserver = class {
    constructor(callback) { rescan = callback; }
    observe() {}
    disconnect() {}
  };
  t.after(() => {
    if (previous) globalThis.MutationObserver = previous;
    else delete globalThis.MutationObserver;
  });
  const { doc } = createMiniDom();
  const form = doc.createElement('form');
  const host = doc.createElement('div');
  host.setAttribute('data-sky-wallpaper-preview', '');

  const bg = { mode: 'preset', preset: 'deep-sea', flow: true };
  let group;
  const events = new Map();
  const sync = () => events.get('commit')();
  const dispose = visualMod.mountVisualSettingsPolish(form, id => id === 'visual_background_group' ? group
    : id === 'visual_background_solid_color' ? { input(color) { bg.solid_color = color; sync(); } } : null);
  form.append(host);
  await rescan();
  assert.equal(host.children.length, 0);
  group = {
    value: bg,
    on(event, listener) {
      assert.ok(!events.has(event));
      events.set(event, listener);
      return event;
    },
    off(event) { events.delete(event); },
  };
  await rescan();
  assert.equal(host.children.length, 1);
  assert.ok(host.hasAttribute('data-sky-wallpaper-mounted'));
  assert.deepEqual([...events.keys()], ['input', 'commit', 'input.deep', 'commit.deep']);
  const [stage] = host.children;
  assert.match(stage.className, /wallpaper-flow wallpaper-deep-sea/);
  assert.match(stage.style.background, /wallpapers\/deep-sea\.webp/);
  bg.flow = false;
  events.get('input.deep')();
  assert.doesNotMatch(stage.className, /wallpaper-flow/);
  assert.match(stage.style.background, /wallpapers\/deep-sea\.webp/);
  bg.mode = 'image';
  form.dispatchEvent({ type: 'change' });
  assert.equal(stage.children[0].hidden, false);
  bg.image_url = '/wall.webp';
  events.get('commit.deep')();
  assert.match(stage.style.background, /wall.webp/);
  assert.equal(stage.children[0].hidden, true);
  bg.mode = 'solid';
  form.dispatchEvent({ type: 'input' });
  const outer = doc.createElement('div');
  outer.className = 'formkit-outer';
  const control = doc.createElement('input');
  control.setAttribute('id', 'visual_background_solid_color');
  outer.append(control);
  form.append(outer);
  await rescan();
  await rescan();
  assert.equal(host.children.length, 1);
  assert.equal(outer.children.length, 2);
  const colors = outer.children[1];
  assert.equal(colors.className, 'sky-wallpaper-colors');
  assert.equal(colors.hidden, false);
  assert.deepEqual(colors.children.map(b => b.dataset.color), ['#0f172a','#1c1c1e','#596b5b','#748a9b','#a48b95','#c3b59d','#e6e5e0']);
  colors.children[2].dispatchEvent({ type: 'click' });
  assert.equal(bg.solid_color, '#596b5b');
  bg.solid_color = '#C3B59D';
  sync();
  assert.equal(colors.children[5].getAttribute('aria-pressed'), 'true');
  assert.equal(stage.style.background, '#c3b59d');
  outer.remove();
  await rescan();
  assert.equal(outer.children.length, 1);
  form.append(outer);
  await rescan();
  assert.equal(outer.children[1], colors);
  dispose();
  assert.equal(events.size, 0);
  assert.equal(host.children.length, 0);
  assert.ok(!host.hasAttribute('data-sky-wallpaper-mounted'));
  assert.equal(outer.children.length, 1);
});

function previewForm(initial) {
  const { doc } = createMiniDom();
  const form = doc.createElement('form');
  const nodes = new Map();
  const controls = {};
  const find = selector => form.querySelector(selector);
  function field(id, value) {
    const outer = doc.createElement('div');
    outer.className = 'formkit-outer';
    const el = doc.createElement('input');
    el.setAttribute('id', id);
    el.setAttribute('type', typeof value === 'boolean' ? 'checkbox' : typeof value === 'number' ? 'range' : 'text');
    el.value = String(value);
    el.checked = value === true;
    controls[id] = el;
    outer.append(el);
    form.append(outer);
    const listeners = new Map();
    nodes.set(id, {
      value, listeners,
      on(type, fn) { const key = Symbol(type); listeners.set(key, fn); return key; },
      off(key) { listeners.delete(key); },
      input(next) {
        this.value = next;
        for (const fn of listeners.values()) fn({ payload: next });
      },
    });
  }
  for (const [key, value] of Object.entries(initial)) field(key, value);
  const mount = () => visualMod.mountVisualSettingsPolish(form, id => nodes.get(id));
  const dispose = mount();
  function checkCleanup() {
    const elements = form.querySelectorAll('input[type],button[type],[role],[data-preview-mode],[data-mode]');
    dispose();
    for (const node of nodes.values()) assert.equal(node.listeners.size, 0);
    for (const el of elements) for (const set of el.listeners.values()) assert.equal(set.size, 0);
    for (const el of Object.values(controls)) assert.deepEqual(el.parentElement.children, [el]);
    mount()();
    for (const node of nodes.values()) assert.equal(node.listeners.size, 0);
  }
  return { form, nodes, controls, field, find, checkCleanup, set: (id, value) => nodes.get(id).input(value) };
}

test('theme, startup, archive and photos cards follow FormKit and support keyboard selection', () => {
  const cases = [
    ['visual_color_scheme', 'system', 'dark'], ['general_startup_mode', 'direct', 'boot'],
    ['pages_archives_default_view', 'split', 'time-machine'], ['plugins_photos_default_layout', 'masonry', 'grid'],
  ];
  const { find, controls, nodes, set, checkCleanup } = previewForm({
    ...Object.fromEntries(cases), general_startup_logo_mode: 'apple',
  });
  for (const [id, first, last] of cases) {
    const group = find('[data-sky-mode-cards="' + id + '"]');
    assert.equal(group.getAttribute('role'), 'radiogroup');
    const buttons = group.querySelectorAll('[role=radio]');
    assert.equal(buttons.length, id === 'visual_color_scheme' ? 3 : 2);
    assert.equal(buttons[0].getAttribute('aria-checked'), 'true');
    buttons.at(-1).dispatchEvent({ type: 'click' });
    assert.equal(nodes.get(id).value, last);
    assert.equal(controls[id].value, last);
    buttons.at(-1).dispatchEvent({ type: 'keydown', key: 'ArrowRight' });
    assert.equal(nodes.get(id).value, first);
    set(id, last);
    assert.equal(buttons.at(-1).getAttribute('aria-checked'), 'true');
    controls[id].value = first;
    controls[id].dispatchEvent({ type: 'change' });
    assert.equal(buttons[0].tabIndex, 0);
  }
  set('general_startup_logo_mode', 'custom');
  assert.equal(find('[data-logo]').getAttribute('data-logo'), 'custom');
  checkCleanup();
});

test('glass preview isolates its light/dark switch and watches both tints, clarity and edge', () => {
  const { find, set, nodes, controls, checkCleanup } = previewForm({
    visual_glass_clarity: 50, visual_glass_tint_light: 1, visual_glass_tint_dark: 1, visual_glass_edge_refraction: true,
  });
  const win = find('[data-sky-glass-preview-win]');
  set('visual_glass_clarity', 35);
  assert.equal(win.getAttribute('data-clarity'), '0.35');
  set('visual_glass_tint_dark', .65);
  controls.visual_glass_tint_light.value = '1.25';
  controls.visual_glass_tint_light.dispatchEvent({ type: 'input' });
  assert.equal(win.style['--sky-tint-light'], '1.25');
  assert.equal(win.style['--sky-tint-dark'], '0.65');
  set('visual_glass_edge_refraction', false);
  assert.equal(win.getAttribute('data-edge'), 'false');
  for (const mode of ['dark', 'light']) {
    const btn = find('[data-preview-mode="' + mode + '"]');
    btn.dispatchEvent({ type: 'click' });
    assert.equal(btn.getAttribute('aria-pressed'), 'true');
    assert.equal(find('[data-sky-glass-preview]').getAttribute('data-mode'), mode);
  }
  assert.deepEqual([...nodes.values()].map(n => n.value), [35, 1, .65, false]);
  checkCleanup();
});

test('tabular digits and lockscreen show live switch state', () => {
  const { find, set, checkCleanup } = previewForm({
    visual_typography_tabular_nums: true, pages_auth_lockscreen_clock: true, pages_auth_lockscreen_glass_card: true,
  });
  const specimen = find('[data-sky-tabular-specimen]');
  assert.equal(specimen.style.fontVariantNumeric, 'tabular-nums');
  set('visual_typography_tabular_nums', false);
  assert.equal(specimen.getAttribute('data-tabular'), 'false');
  assert.equal(specimen.style.fontVariantNumeric, 'proportional-nums');
  assert.equal(specimen.children[1].textContent, '比例数字');
  const lock = find('[data-sky-lockscreen-preview]');
  set('pages_auth_lockscreen_clock', false);
  set('pages_auth_lockscreen_glass_card', false);
  assert.equal(lock.children[0].hidden, true);
  assert.equal(lock.getAttribute('data-glass'), 'false');
  checkCleanup();
});

test('Dock respects conditional magnification remount, geometry, glass, labels and settings', async t => {
  let rescan;
  const original = globalThis.MutationObserver;
  globalThis.MutationObserver = class {
    constructor(fn) { rescan = fn; }
    observe() {}
    disconnect() {}
  };
  t.after(() => { globalThis.MutationObserver = original; });
  const { form, field, find, set, checkCleanup } = previewForm({
    desktop_dock_settings_enabled: true, desktop_dock_icon_size: 48, desktop_dock_icon_gap: 4,
    desktop_dock_padding: 6, desktop_dock_magnification: false, desktop_dock_show_labels: true,
    desktop_dock_glass_blur: 60, desktop_dock_glass_opacity: 28,
  });
  assert.equal(find('[data-sky-dock-preview]').getAttribute('data-scale'), '1');
  set('desktop_dock_magnification', true);
  field('desktop_dock_magnification_scale', 1.4);
  await rescan();
  await rescan();
  assert.equal(form.querySelectorAll('[data-sky-dock-preview]').length, 1);
  const dock = find('[data-sky-dock-preview]');
  const tray = dock.children[0];
  set('desktop_dock_magnification_scale', 1.8);
  set('desktop_dock_settings_enabled', false);
  set('desktop_dock_show_labels', false);
  assert.equal(dock.getAttribute('data-scale'), '1.8');
  assert.equal(dock.getAttribute('data-labels'), 'false');
  assert.equal(tray.children[3].hidden, true);
  for (const [key, value, prop] of [['padding', 10, 'padding'], ['icon_gap', 8, 'gap'], ['icon_size', 60, 'fontSize'],
    ['glass_blur', 85, 'backdropFilter'], ['glass_opacity', 72, 'backgroundColor']]) {
    const before = tray.style[prop];
    set('desktop_dock_' + key, value);
    assert.notEqual(tray.style[prop], before);
  }
  checkCleanup();
});

test('menubar shows both clock formats and keeps free CSS input alongside RGBA controls', () => {
  const { find, set, controls, nodes, checkCleanup } = previewForm({
    desktop_menubar_time_enabled: true, desktop_menubar_time_desktop_preset: 'month-day-weekday-time',
    desktop_menubar_time_mobile_preset: 'time-only', desktop_menubar_time_hour_cycle: '12',
    desktop_menubar_dropdown_light_bg: '#abc8', desktop_menubar_dropdown_dark_bg: 'rgba(70, 74, 82, 0.72)',
  });
  const time = find('[data-sky-menubar-time-preview]');
  const labels = () => time.children.map(row => row.children[0].textContent);
  assert.deepEqual(labels(), ['12月7日 周一 下午 2:30', '下午 2:30']);
  set('desktop_menubar_time_hour_cycle', 24);
  set('desktop_menubar_time_desktop_preset', 'weekday-date-time');
  set('desktop_menubar_time_mobile_preset', 'time-seconds');
  assert.deepEqual(labels(), ['周一 12月7日 14:30', '14:30:05']);
  set('desktop_menubar_time_enabled', false);
  assert.equal(time.hidden, true);
  for (const mode of ['light', 'dark']) {
    const id = 'desktop_menubar_dropdown_' + mode + '_bg';
    const helper = find('[data-sky-rgba-helper="' + id + '"]');
    const [dot, , , , , color, alpha] = helper.children[1].children;
    assert.equal(color.value, mode === 'light' ? '#aabbcc' : '#464a52');
    assert.equal(alpha.value, mode === 'light' ? '53' : '72');
    dot.dispatchEvent({ type: 'click' });
    assert.equal(color.value, '#585c64');
    alpha.value = '45';
    alpha.dispatchEvent({ type: 'input' });
    assert.equal(nodes.get(id).value, 'rgba(88, 92, 100, 0.45)');
    color.value = '#0011ff';
    color.dispatchEvent({ type: 'input' });
    assert.equal(controls[id].value, 'rgba(0, 17, 255, 0.45)');
    controls[id].value = 'rebeccapurple';
    controls[id].dispatchEvent({ type: 'input' });
    assert.equal(helper.children[0].children[0].style.backgroundColor, 'rebeccapurple');
    assert.equal(controls[id].value, 'rebeccapurple');
  }
  checkCleanup();
});

test('plugin status badge has semantic tones and stays silent for running apps', () => {
  assert.equal(renderPluginStatus(), null);
  for (const [hint, tone] of [['插件未安装', 'warning'], ['插件已停用', 'muted'], ['插件尚未启动', 'muted'],
    ['无法确认插件状态', 'neutral'], ['请在「显示管理」中选择应用。', 'neutral']]) {
    const badge = renderPluginStatus(hint);
    assert.equal(badge.props['data-tone'], tone);
    assert.equal(badge.props.role, 'status');
    assert.equal(badge.children, hint);
  }
});

test(`Halo 2.28 array DOM preserves host controls and keyboard order`, async (t) => {
  const { chromium } = await import('playwright');
  const { build } = await import('esbuild');
  const bundle = await build({
    entryPoints: ['src/console/settings-arrays.ts'], bundle: true, write: false, format: 'iife', globalName: 'arrays',
    plugins: [{
      name: 'fixture-formkit',
      setup(builder) {
        builder.onResolve({ filter: /^@formkit\/core$/ }, () => ({ path: 'formkit', namespace: 'fixture' }));
        builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
          contents: 'export const getNode = id => id === "items" ? window.fixtureNode : undefined;',
        }));
      },
    }],
  });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(3000);
  const edit = '<button type="button"><svg class="icon"></svg></button>';
  const remove = '<button type="button" disabled><svg></svg></button>';
  const drag = '<svg class="drag-handle"></svg>';
  await page.setContent(`<form><section data-sky-settings-array="items">
    <div id="first">${drag}${edit}${remove}</div>
    <div id="last">${drag}${edit}<button type="button" id="add">新增</button></div>
  </section></form>`);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(() => {
    window.fixtureNode = { props: { addLabel: '新增' }, value: [{ id: 1 }, { id: 2 }], input(items) { this.value = items; } };
    window.dispose = window.arrays.mountSettingsArrays(document.querySelector('form'));
    window.activations = 0;
    document.querySelector('[data-sky-settings-array-edit]').onclick = () => window.activations++;
    document.querySelector('[data-sky-settings-array-remove]').onclick = () => {
      window.fixtureNode.value.shift();
      document.querySelector('#first').remove();
    };
  });
  const cards = page.locator('[data-sky-settings-array-edit]');
  const deletion = page.locator('[data-sky-settings-array-remove]');
  assert.equal(await cards.count(), 2);
  assert.equal(await deletion.count(), 1);
  assert.equal(await page.locator('#first > [data-sky-settings-array-remove]').count(), 1);
  assert.equal(await page.locator('.drag-handle[data-sky-settings-array-remove], #add[data-sky-settings-array-remove]').count(), 0);
  assert.equal(await page.locator('#add[data-sky-settings-array-add]').count(), 1);
  assert.equal(await cards.first().getAttribute('aria-haspopup'), 'dialog');
  assert.equal(await cards.first().getAttribute('role'), null);
  assert.equal(await cards.first().getAttribute('tabindex'), null);
  assert.equal(await cards.locator('.icon').count(), 2);
  assert.equal(await deletion.getAttribute('role'), null);
  assert.equal(await deletion.getAttribute('aria-disabled'), 'true');
  assert.equal(await deletion.getAttribute('tabindex'), null);
  await deletion.evaluate(el => el.removeAttribute('disabled'));
  await page.locator('[data-sky-settings-array-remove][aria-disabled="false"]').waitFor({ state: 'attached' });
  assert.equal(await deletion.getAttribute('tabindex'), null);
  await cards.first().press('Enter');
  await cards.first().press('Space');
  assert.equal(await page.evaluate(() => window.activations), 2);
  await cards.first().press('Alt+ArrowDown');
  await page.waitForFunction(() => document.activeElement.parentElement?.id === 'last');
  assert.deepEqual(await page.evaluate(() => window.fixtureNode.value.map(item => item.id)), [2, 1]);
  await deletion.press('Enter');
  await page.waitForFunction(() => document.activeElement === document.querySelector('#last [data-sky-settings-array-edit]'));
  assert.equal(await cards.count(), 1);
  await page.evaluate(() => window.dispose());
});
