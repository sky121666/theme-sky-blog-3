import { SETTINGS_FIELDS, SETTINGS_PANES } from './schema.js';
import { CATEGORY_ICON_OPTIONS } from './category-appearances.js';
const CONTENT_FIELDS = { categories: 'categories', tags: 'tags', posts: 'posts', singlepages: 'single_pages' };
const normalize = (value) => String(value || '').trim().toLocaleLowerCase('zh-CN');
const selectionName = (value) => typeof value === 'string' ? value : value?.name ?? value?.metadata?.name ?? value?.value;
const APP_LABELS = Object.freeze({ reader: '阅读', archives: '归档', auth: '登录', photos: '图库', docsme: '文档', bangumis: '追番', moments: '瞬间', douban: '豆瓣', links: '友链', steam: 'Steam', equipments: '装备', shop: '商店', music: '音乐', schedule: '日程' });
const APP_ALIASES = Object.freeze({ ...APP_LABELS, douban: '豆瓣 书影音', shop: '商店 商城', music: '音乐 播放器 ncm', schedule: '日程 日历 周历' });
const SEARCH_ALIASES = {
  'plugins.music.player_mode': '顶栏 悬浮 黑胶 音乐播放器',
  'plugins.schedule.view_style': '遥测 控制舱 周历 日程视图',
  'visual.typography.cjk_autospace': '排版细节',
  'visual.typography.tabular_nums': '排版细节',
  'plugins.equipments.default_card_finish': '卡面材质',
  'pages.archives.default_view': '时光机 分栏',
  'pages.reader.default_license': '版权协议',
  'pages.reader.default_license_url': '版权协议链接',
  'visual.glass_clarity': '通透度 透明度 clarity',
  'desktop.dock.glass_opacity': '透明度 底色浓度',
  'desktop.dock.settings_enabled': '系统设置入口',
  'general.navigation.dock_menu_name': '快捷入口 菜单来源',
  'desktop.menubar.search_enabled': 'spotlight cmd ctrl',
  'desktop.menubar.time_enabled': '日期与时间'
};
const searchText = (text) => normalize(text).replaceAll('程序坞', 'dock').replaceAll('顶栏', '菜单栏').replaceAll('壁纸', '墙纸');
// A pane keyword is a fallback, not a match for every control in that pane.
const searchIndex = SETTINGS_FIELDS.filter((field) => !field.consoleOnly).map((field) => {
  const pane = SETTINGS_PANES.find((item) => item.id === field.pane);
  const context = field.app ? `应用 ${APP_ALIASES[field.app]}` : pane.label;
  const glass = field.v1Path.startsWith('visual.glass_') ? '液态玻璃' : '';
  const text = searchText(`${context} ${field.label} ${field.v1Path} ${glass} ${SEARCH_ALIASES[field.v1Path] || ''}`);
  const fallback = field.app ? text : `${text} ${searchText(pane.keywords.join(' '))}`;
  return { text, fallback, result: { ...field, paneLabel: field.app ? APP_LABELS[field.app] : pane.label } };
});
export function createSettingsPanelMethods(Alpine) {
  const requests = new Map();
  let paneGeneration = 0;
  return {
    navItems: SETTINGS_PANES, paneHistory: [], paneScroll: {}, resources: {}, focusedSettingPath: '', layoutOpening: false, activeApp: null,
    paneScrollKey(pane = this.activePane, app = this.activeApp) { return pane === 'apps' && app ? `apps:${app}` : pane; },
    paneLabel(pane = this.activePane) {
      if (arguments.length === 0 && pane === 'apps' && this.activeApp)
        return APP_LABELS[this.activeApp];
      return SETTINGS_PANES.find((item) => item.id === pane)?.label || '设置';
    }, paneDirtyCount(pane) { return this.dirtyPaths.filter((path) => SETTINGS_FIELDS.some((field) => field.path === path && field.pane === pane)).length; }, searchResults() {
      const words = searchText(this.query).split(/\s+/).filter(Boolean);
      if (!words.length)
        return [];
      const matches = (text) => words.every((word) => text.includes(word));
      const direct = searchIndex.filter((entry) => matches(entry.text));
      return (direct.length ? direct : searchIndex.filter((entry) => matches(entry.fallback))).map((entry) => entry.result);
    },
    handleSearchKey(event) {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
        return;
      if (!this.query.trim() || !['Enter', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
      const sidebar = event.currentTarget;
      const input = sidebar.querySelector('input[type="search"]');
      if (event.key === 'Enter' && event.target === input) {
        const first = this.searchResults()[0];
        if (first) {
          event.preventDefault();
          this.focusSetting(first.path);
        }
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const items = [input, ...sidebar.querySelectorAll('.theme-settings-search-results > button')];
      const current = items.indexOf(event.target);
      if (current < 0 || items.length === 1) return;
      event.preventDefault();
      items[current + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
    },
    canGoBack() { return this.paneHistory.length > 0; }, backPane() {
      if (!this.canGoBack())
        return;
      const previous = this.paneHistory.at(-1);
      this.paneHistory = this.paneHistory.slice(0, -1);
      if (typeof previous === 'string')
        this.switchPane(previous, false);
      else
        this.navigatePane(previous.pane, previous.app, false);
    }, openApp(id) {
      if (!Object.hasOwn(APP_LABELS, id))
        return; this.navigatePane('apps', id);
    },
    switchPane(pane, recordHistory = true) { this.navigatePane(pane, null, recordHistory); }, navigatePane(pane, app = null, recordHistory = true) {
      if (!SETTINGS_PANES.some((item) => item.id === pane))
        return;
      const content = document.querySelector('[data-theme-settings-content]');
      const nextApp = pane === 'apps' && Object.hasOwn(APP_LABELS, app) ? app : null;
      const changed = pane !== this.activePane || nextApp !== this.activeApp;
      if (changed) {
        if (this.focusTimer != null) {
          window.clearTimeout(this.focusTimer);
          this.focusTimer = null;
        }
        this.paneScroll[this.paneScrollKey()] = content?.scrollTop || 0;
        if (recordHistory)
          this.paneHistory = [...this.paneHistory, this.activeApp ? { pane: this.activePane, app: this.activeApp } : this.activePane].slice(-30);
        this.activePane = pane;
        this.activeApp = nextApp;
      }
      const restoreFocus = this.mobileSidebarOpen && this.isMobileViewport;
      this.mobileSidebarOpen = false;
      const generation = ++paneGeneration;
      const afterRender = Alpine.nextTick || ((callback) => window.requestAnimationFrame(callback));
      afterRender(() => window.requestAnimationFrame(() => {
        if (generation !== paneGeneration || this.activePane !== pane || this.activeApp !== nextApp)
          return;
        if (changed)
          content?.scrollTo?.({ top: this.paneScroll[this.paneScrollKey()] || 0, left: 0, behavior: 'auto' });
        this.syncRadioGroupTabStops();
        if (restoreFocus)
          document.querySelector('[data-theme-settings-sidebar-toggle]')?.focus?.({ preventScroll: true });
      }));
      if ((pane === 'navigation' || pane === 'desktop-dock') && !this.resourceState('menus').loaded)
        void this.loadResources('menus');
      if (nextApp === 'shop' && !this.resourceState('shopCategories').loaded)
        void this.loadResources('shopCategories');
      if (pane === 'widgets') {
        Object.keys(CONTENT_FIELDS).forEach((kind) => {
          if (!this.resourceState(kind).loaded)
            void this.loadResources(kind);
        });
      }
    }, focusSetting(path) {
      const field = SETTINGS_FIELDS.find((item) => item.path === path);
      if (!field)
        return;
      this.query = '';
      this.focusedSettingPath = path;
      if (field.app)
        this.navigatePane('apps', field.app);
      else
        this.switchPane(field.pane);
      const generation = paneGeneration;
      const focusAfterRender = Alpine.nextTick || ((callback) => window.requestAnimationFrame(callback));
      focusAfterRender(() => window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        if (generation !== paneGeneration || this.visible === false || this.activePane !== field.pane || (field.app && this.activeApp !== field.app))
          return;
        const findRow = (key) => document.querySelector(`[data-theme-settings-window] [data-setting-path="${key}"]`);
        let row = findRow(path);
        if (row?.style?.display === 'none' && row.dataset.settingParent)
          row = findRow(row.dataset.settingParent);
        let parent = row;
        while (parent) {
          if (parent.tagName === 'DETAILS')
            parent.open = true;
          parent = parent.parentElement;
        }
        document.querySelectorAll('.theme-settings-pane .is-search-match').forEach((item) => item.classList.remove('is-search-match'));
        row?.classList.add('is-search-match');
        row?.scrollIntoView({ block: 'center', behavior: 'auto' });
        const input = row?.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])');
        input?.focus({ preventScroll: true });
      })));
    },
    appAvailable(id) { return ['reader', 'archives', 'auth'].includes(id) || document.querySelector('[data-theme-settings-protocol]')?.dataset?.[`app${id[0].toUpperCase()}${id.slice(1)}`] === 'true'; },
    resourceState(kind) { return this.resources[kind] || { items: [], busy: false, error: '', loaded: false, hasNext: false, page: 0, query: '' }; }, searchResources(kind, query) {
      this.resources = { ...this.resources, [kind]: { ...this.resourceState(kind), query: String(query || '') } };
    }, resourceOptions(kind, filter = true) {
      const state = this.resourceState(kind);
      const items = [...state.items];
      const selected = kind === 'menus'
        ? [this.value('general.navigation.header_menu_name'), this.value('general.navigation.dock_menu_name')]
        : kind === 'shopCategories' ? [...this.value('plugins.shop.navigation.sidebar_categories', []), ...this.value('plugins.shop.navigation.category_appearances', []).map((item) => item.category_id)]
          : kind === 'shopProducts' ? SETTINGS_FIELDS.filter((field) => field.source === kind).flatMap((field) => this.value(field.path, field.default))
            : this.value(`widgets.icons.${CONTENT_FIELDS[kind]}`, []);
      for (const name of selected.map(selectionName)) {
        if (name && !items.some((item) => item.name === name))
          items.push({ name, label: `${name}（未加载或已不可用）`, disabled: true });
      }
      const query = filter ? normalize(state.query) : '';
      return items.filter((item) => !query || normalize(`${item.name} ${item.label}`).includes(query));
    }, async loadResources(kind, more = false) {
      if (this.resourceState(kind).busy)
        return;
      requests.get(kind)?.abort();
      const controller = new AbortController();
      requests.set(kind, controller);
      const previous = this.resourceState(kind);
      this.resources = { ...this.resources, [kind]: { ...previous, busy: true, error: '' } };
      try {
        const { listSettingResources } = await import('./resource-client.js');
        if (requests.get(kind) !== controller || controller.signal.aborted)
          return;
        const result = await listSettingResources(kind, { page: more ? previous.page + 1 : 1, signal: controller.signal });
        if (requests.get(kind) !== controller || controller.signal.aborted)
          return;
        const merged = new Map((more ? previous.items : []).map((item) => [item.name, item]));
        result.items.forEach((item) => merged.set(item.name, item));
        this.resources = { ...this.resources, [kind]: { ...this.resourceState(kind), ...result, items: [...merged.values()], loaded: true, error: '', busy: false } };
      }
      catch (error) {
        if (requests.get(kind) === controller && !controller.signal.aborted)
          this.resources = { ...this.resources, [kind]: { ...this.resourceState(kind), busy: false, error: error.message || '资源加载失败，请重试。' } };
      }
    }, cancelResourceRequests() { requests.forEach((request) => request.abort()); requests.clear(); this.resources = {}; },
    resourceSelected(path, name) { return (this.value(path, []) || []).some((item) => selectionName(item) === name); }, selectResource(path, name) {
      const field = SETTINGS_FIELDS.find((item) => item.path === path && item.type === 'text' && item.source);
      if (!field || typeof name !== 'string')
        return;
      const resource = this.resourceState(field.source).items.find((item) => item.name === name);
      if (name && (!resource || resource.disabled))
        return;
      this.update(path, name);
    }, toggleResource(path, name) {
      const field = SETTINGS_FIELDS.find((item) => item.path === path && item.type === 'content-list');
      if (!field)
        return;
      const current = this.value(path, []);
      const resource = this.resourceState(field.source).items.find((item) => item.name === name);
      const selected = current.some((item) => selectionName(item) === name);
      if (!selected && (!resource || resource.disabled))
        return;
      if (!selected && field.maxCount && current.length >= field.maxCount)
        return;
      this.update(path, selected ? current.filter((value) => selectionName(value) !== name) : [...current, name]);
    }, moveResource(path, name, direction) {
      const field = SETTINGS_FIELDS.find((item) => item.path === path && item.type === 'content-list');
      if (!field || ![-1, 1].includes(direction))
        return;
      const current = [...this.value(path, [])];
      const index = current.findIndex((item) => selectionName(item) === name);
      const next = index + direction;
      if (index < 0 || next < 0 || next >= current.length)
        return;
      [current[index], current[next]] = [current[next], current[index]];
      this.update(path, current);
    }, customIconNameLocked(index) {
      const name = this.value('widgets.icons.custom_icons', [])[index]?.name;
      return (this.baseline.widgets.icons.custom_icons || []).some((item) => item.name === name);
    }, addCustomIcon() {
      const items = this.value('widgets.icons.custom_icons', []);
      let number = 1;
      while (items.some((item) => item.name === `新图标 ${number}`))
        number++;
      this.update('widgets.icons.custom_icons', [...items, { name: `新图标 ${number}`, href: '/', type: 'folder', external: false }]);
    }, updateCustomIcon(index, field, value) {
      const items = this.value('widgets.icons.custom_icons', []);
      if (!items[index] || !['name', 'href', 'type', 'external'].includes(field))
        return;
      if (field === 'name' && this.customIconNameLocked(index))
        return;
      if (field === 'name' && (!String(value).trim() || items.some((item, i) => i !== index && item.name === value))) {
        this.validationErrors = { ...this.validationErrors, 'widgets.icons.custom_icons': '图标名称不能为空或重复，请使用独立名称。' };
        return;
      }
      this.update('widgets.icons.custom_icons', items.map((item, i) => i === index ? { ...item, [field]: value } : item));
    },
    removeCustomIcon(index) { this.update('widgets.icons.custom_icons', this.value('widgets.icons.custom_icons', []).filter((_item, i) => i !== index)); }, categoryIconOptions: CATEGORY_ICON_OPTIONS,
    addCategoryAppearance() { const path = 'plugins.shop.navigation.category_appearances'; this.update(path, [...this.value(path, []), { category_id: '', icon: 'folder', color: '' }]); },
    updateCategoryAppearance(index, field, value) {
      const path = 'plugins.shop.navigation.category_appearances';
      const items = this.value(path, []);
      if (!items[index] || !['category_id', 'icon', 'color'].includes(field))
        return;
      if (field === 'category_id' && value) {
        const resource = this.resourceState('shopCategories').items.find((item) => item.name === value);
        if (!resource || resource.disabled || items.some((item, i) => i !== index && item.category_id === value))
          return;
      }
      this.update(path, items.map((item, i) => i === index ? { ...item, [field]: value } : item));
    }, removeCategoryAppearance(index) {
      const path = 'plugins.shop.navigation.category_appearances';
      this.update(path, this.value(path, []).filter((_item, i) => i !== index));
    }, async openLayoutEditor() {
      if (this.layoutOpening)
        return false;
      if (this.desktopLayoutReloadRequired) {
        this.statusTone = 'warning';
        this.statusMessage = '桌面图标已保存，请先刷新页面，再编辑新布局。';
        return false;
      }
      if (this.hasDirtyChanges() || this.saving) {
        this.statusTone = 'warning';
        this.statusMessage = '请先应用或放弃当前设置修改，再打开桌面布局编辑器。';
        return false;
      }
      const surface = document.querySelector('.desktop-surface');
      const desktop = surface ? Alpine.$data(surface) : null;
      if (!desktop?.openWidgetEditorFromDesktopMenu) {
        this.statusTone = 'error';
        this.statusMessage = '桌面布局编辑器尚未就绪，请稍后重试。';
        return false;
      }
      if (desktop.hasUnsavedDesktopChanges?.()) {
        this.statusTone = 'warning';
        this.statusMessage = '桌面已有未保存布局，请先在桌面编辑器中处理。';
        return false;
      }
      this.layoutOpening = true;
      try {
        await desktop.openWidgetEditorFromDesktopMenu();
        if (this.hasDirtyChanges() || this.saving) {
          if (desktop.isEditing)
            await desktop.exitEditMode?.({ force: true });
          this.statusTone = 'warning';
          this.statusMessage = '设置已发生变化，草稿已保留。请先处理修改，再打开布局编辑器。';
          return false;
        }
        if (desktop.isEditing) {
          this.close(true);
          return true;
        }
        this.statusTone = 'warning';
        this.statusMessage = '当前账号或站点设置未允许编辑默认布局。';
      }
      catch (_error) {
        this.statusTone = 'error';
        this.statusMessage = '桌面编辑器加载失败，请重试。';
      }
      finally {
        this.layoutOpening = false;
      }
      return false;
    }
  };
}
