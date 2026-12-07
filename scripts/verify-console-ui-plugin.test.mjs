import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const helpersMod = await import('../src/console/settings-dom.ts').catch(() => null);
function createMiniDom() {
  const elementsById = new Map();
  class MiniElement {
    constructor(tagName, ownerDocument) {
      this.tagName = String(tagName).toUpperCase();
      this.ownerDocument = ownerDocument;
      this.id = '';
      this.className = '';
      this.textContent = '';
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
      if (name.startsWith('data-')) {
        const camel = name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[camel] = str;
      }
    }
    getAttribute(name) {
      if (name === 'id')
        return this.id || null; return this.attributes.has(name) ? this.attributes.get(name) : null;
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
        if (s.startsWith('[') && s.endsWith(']')) {
          const inner = s.slice(1, -1);
          const eqIdx = inner.indexOf('=');
          if (eqIdx < 0)
            return this.hasAttribute(inner);
          const attr = inner.slice(0, eqIdx);
          const expected = inner.slice(eqIdx + 1).replace(/^['"]|['"]$/g, '');
          return this.getAttribute(attr) === expected;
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
  }
  const doc = { activeElement: null, body: null, _registerId(id, el) { elementsById.set(id, el); }, createElement(tag) { return new MiniElement(tag, doc); }, getElementById(id) { return elementsById.get(id) || null; } };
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
  segmentWrapper.setAttribute('data-sky-settings-section', '桌面与壳层 · 顶部菜单栏');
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
  assert.equal(fields[0].section, '桌面与壳层 · 顶部菜单栏');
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
  const card = doc.createElement('div');
  const rawPlaceholder = doc.createElement('span');
  rawPlaceholder.textContent = '$value.category_id';
  card.append(rawPlaceholder);
  syncArrayCardDom(card, summaryNamed);
  const spans = card.querySelectorAll(':scope > span');
  assert.ok(spans.some((s) => s.textContent === '音频设备'));
  assert.ok(!spans.some((s) => s.textContent.includes('$value')));
  const swatch = card.querySelector('[data-sky-color-swatch]');
  assert.ok(swatch, 'Must render color swatch element when color is present');
  assert.equal(swatch.getAttribute('data-sky-color-swatch'), '#4CCBA0');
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
