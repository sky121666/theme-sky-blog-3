import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { readCssBundleSync } from './lib/read-css-bundle.mjs';
const root = process.cwd();
const core = await import(pathToFileURL(path.join(root, 'src/shell/desktop-shell/runtime/desktop/theme-settings-core.js')).href);
function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}
function read(relativePath) { return fs.readFileSync(path.join(root, relativePath), 'utf8'); }
const sourceConfig = {
  general: {
    logo: { title: 'Sky Desktop' },
    developer: { debug_mode: true }
  },
  visual: {
    color_scheme: 'dark',
    enable_frontend_setting: false,
    palette: { mode: 'preset', preset: 'green', accent_color: '#123456' },
    background: {
      mode: 'preset', preset: 'deep-sea', solid_color: '#112233',
      image_url: 'https://example.com/wallpaper.webp'
    }
  },
  desktop: {
    menubar: {
      search_enabled: false, auth_enabled: true, mobile_menu_enabled: false,
      time_enabled: true, time_desktop_preset: 'date-time', time_mobile_preset: 'time-only', time_hour_cycle: 24,
      login_label: '账户',
      dropdown_light_bg: 'rgba(80, 82, 88, 0.64)', dropdown_dark_bg: '#222326'
    },
    dock: { show_labels: 'true', magnification: true, icon_size: '46', icon_gap: '12', dock_padding: '10', magnification_scale: '1.4', glass_blur: '100', glass_opacity: '10' },
    notification_center: { title: '消息中心', guest_title: '桌面组件', default_open: true }
  },
  widgets: {
    behavior: {
      enabled: true, hide_on_mobile: false, edit_enabled: true,
      fallback_cover: 'https://example.com/fallback.webp',
      grid_columns: 16
    },
    icons: { posts: ['post-a'] },
    weather: { city_name: '张家港', refresh_minutes: '30', mode: 'city' },
    latest_posts: { limit: 5 }
  }
};
const draft = core.buildThemeSettingsDraft(sourceConfig);
assert(draft.general.logo.title === 'Sky Desktop', '应读取 general.logo.title');
assert(draft.visual.color_scheme === 'dark', '应读取 visual.color_scheme');
assert(draft.visual.enable_frontend_setting === false, '应读取访客切换开关');
assert(draft.desktop.menubar.search_enabled === false, '应读取搜索入口开关');
assert(draft.desktop.menubar.mobile_menu_enabled === false, '应读取手机菜单开关');
assert(draft.desktop.menubar.time_desktop_preset === 'date-time', '应读取桌面时间格式');
assert(draft.desktop.menubar.time_hour_cycle === 24, '应读取小时制');
assert(draft.desktop.menubar.login_label === '账户', '应读取登录文案');
assert(draft.desktop.menubar.dropdown_dark_bg === '#222326', '应读取并规范化二级菜单颜色');
assert(draft.visual.palette.preset === 'green', '应读取桌面配色预设');
assert(draft.visual.background.preset === 'deep-sea', '应读取桌面背景预设');
assert(draft.visual.background.image_url === 'https://example.com/wallpaper.webp', '应保留只读背景图片');
assert(draft.desktop.dock.icon_size === 46, 'Dock 数字字符串应规范化为数字');
assert(draft.widgets.weather.refresh_minutes === 30, '天气刷新间隔应规范化为数字');
assert(draft.widgets.behavior.fallback_cover === 'https://example.com/fallback.webp', '应保留只读回退封面');
assert(draft.desktop.notification_center.title === '消息中心', '应读取通知中心标题');
assert(draft.desktop.notification_center.default_open === true, '应读取通知中心默认展开状态');
const clearedTitleDraft = core.updateThemeSettingsDraft(draft, 'general.logo.title', '');
assert(clearedTitleDraft.general.logo.title === '', '应用名称必须允许清空并回退站点标题');
let updatedDraft = core.updateThemeSettingsDraft(draft, 'desktop.dock.icon_size', 64);
updatedDraft = core.updateThemeSettingsDraft(updatedDraft, 'widgets.weather.city_name', ' 杭州 ');
updatedDraft = core.updateThemeSettingsDraft(updatedDraft, 'visual.background.solid_color', '#abcdef');
updatedDraft = core.updateThemeSettingsDraft(updatedDraft, 'general.logo.title', ' 5ee 桌面 ');
updatedDraft = core.updateThemeSettingsDraft(updatedDraft, 'desktop.menubar.time_hour_cycle', '12');
updatedDraft = core.updateThemeSettingsDraft(updatedDraft, 'desktop.menubar.dropdown_light_bg', 'rgba(20,30,40,0.5)');
updatedDraft = core.updateThemeSettingsDraft(updatedDraft, 'desktop.notification_center.guest_title', '访客组件');
assert(updatedDraft.desktop.dock.icon_size === 64, '应更新 Dock 图标大小');
assert(updatedDraft.widgets.weather.city_name === ' 杭州 ', '编辑期间应保留输入空格');
assert(updatedDraft.visual.background.solid_color === '#ABCDEF', '应规范化颜色值');
assert(updatedDraft.general.logo.title === ' 5ee 桌面 ', '编辑期间应保留名称空格');
assert(updatedDraft.desktop.menubar.time_hour_cycle === 12, '小时制应规范化为数字');
assert(updatedDraft.desktop.menubar.dropdown_light_bg === 'rgba(20, 30, 40, 0.5)', '应规范化菜单背景颜色');
assert(updatedDraft.desktop.notification_center.guest_title === '访客组件', '应更新访客通知标题');
let rejected = false;
try {
  core.updateThemeSettingsDraft(updatedDraft, 'general.developer.unsupported_setting', false);
}
catch (_error) {
  rejected = true;
}
assert(rejected, '不得更新白名单之外的主题字段');
const merged = core.applyThemeSettingsDraftToConfig(sourceConfig, updatedDraft, ['desktop.dock.icon_size', 'widgets.weather.city_name', 'visual.background.solid_color', 'general.logo.title',
  'desktop.menubar.time_hour_cycle', 'desktop.menubar.dropdown_light_bg', 'desktop.notification_center.guest_title', 'general.developer.debug_mode']);
assert(merged.desktop.dock.icon_size === 64, '应合并 Dock 修改');
assert(merged.widgets.weather.city_name === ' 杭州 ', '应保留草稿中的天气城市修改');
assert(merged.visual.background.solid_color === '#ABCDEF', '应合并背景颜色修改');
assert(merged.general.logo.title === ' 5ee 桌面 ', '应合并应用名称修改');
assert(merged.desktop.menubar.time_hour_cycle === 12, '应合并小时制修改');
assert(merged.desktop.menubar.dropdown_light_bg === 'rgba(20, 30, 40, 0.5)', '应合并菜单背景颜色修改');
assert(merged.desktop.notification_center.guest_title === '访客组件', '应合并通知访客标题修改');
assert(merged.general.developer.debug_mode === true, '必须保留本次未修改的调试设置');
assert(merged.desktop.menubar.search_enabled === false, '不得覆盖未修改的同组字段');
assert(merged.widgets.icons.posts[0] === 'post-a', '不得覆盖桌面内容选择');
assert(merged.widgets.behavior.grid_columns === 16, '不得覆盖小组件高级字段');
assert(merged.widgets.latest_posts.limit === 5, '不得覆盖其他小组件模块');
assert(sourceConfig.desktop.dock.icon_size === '46', '合并过程不得修改原配置对象');
const wrappedConfig = {
  spec: { value: sourceConfig }, metadata: { name: 'theme-sky-blog-3' }
};
const wrappedMerged = core.applyThemeSettingsDraftToConfig(wrappedConfig, updatedDraft, ['desktop.dock.icon_size']);
assert(wrappedMerged.spec.value.desktop.dock.icon_size === 64, '应兼容 spec.value 配置外壳');
assert(wrappedMerged.metadata.name === 'theme-sky-blog-3', '不得破坏配置外壳元数据');
const savedBaseline = core.buildThemeSettingsDraft(merged);
let editedDuringSave = core.updateThemeSettingsDraft(savedBaseline, 'desktop.dock.icon_size', 48);
editedDuringSave = core.updateThemeSettingsDraft(editedDuringSave, 'general.logo.title', '保存期间的新标题');
const rebasedAfterSave = core.rebaseThemeSettingsDraftAfterSave(savedBaseline, editedDuringSave, ['desktop.dock.icon_size', 'general.logo.title']);
assert(JSON.stringify(rebasedAfterSave.dirtyPaths.sort())
  === JSON.stringify(['desktop.dock.icon_size', 'general.logo.title'].sort()), '保存期间产生的新修改必须继续保持 dirty');
assert(rebasedAfterSave.draft.desktop.dock.icon_size === 48, '同一路径保存后的再次修改不得丢失');
assert(rebasedAfterSave.draft.general.logo.title === '保存期间的新标题', '保存期间新增路径必须保留');
const cleanRebase = core.rebaseThemeSettingsDraftAfterSave(savedBaseline, savedBaseline, ['desktop.dock.icon_size']);
assert(cleanRebase.dirtyPaths.length === 0, '与新基线一致的值不得残留 dirty 状态');
import { readModularShellSource } from './lib/shell-template-source.mjs';
const layoutTemplate = readModularShellSource(root);
const headerTemplate = read('templates/modules/shell/header.html');
const settingsTemplate = read('templates/modules/shell/theme-settings.html') + fs.readdirSync(path.join(root, 'templates/modules/shell/settings')).filter((name) => name.endsWith('.html')).map((name) => read(`templates/modules/shell/settings/${name}`)).join('\n');
const settingsRuntime = read('src/shell/desktop-shell/runtime/desktop/theme-settings.js') + read('src/shell/desktop-shell/runtime/desktop/settings-model/preview.js');
const probeAccessSource = settingsRuntime.slice(settingsRuntime.indexOf('    async probeAccess() {'), settingsRuntime.indexOf('    async requestOpen() {'));
assert(probeAccessSource.includes('this.setEntryFeedback('), '必须从真实设置 Store 提取权限错误反馈');
const probeAccess = vm.runInNewContext(`({ ${probeAccessSource} })`).probeAccess;
for (const [error, expectedFeedback] of [[new DOMException('cancelled', 'AbortError'), '主题设置暂时无法连接，请稍后重试。'], [Object.assign(new Error('配置模块加载失败，请刷新重试。'), { code: 'module-load-failed' }), '配置模块加载失败，请刷新重试。']]) {
  let feedback = '';
  const state = { authenticated: true, endpoint: '/fixture', loading: false, fetchConfig: async () => { throw error; }, setEntryFeedback: (message) => { feedback = message; } };
  assert(await probeAccess.call(state) === false, '读取配置失败必须返回 false');
  assert(feedback === expectedFeedback, '异常代码不论数字或字符串都必须显示正确的设置反馈');
  assert(state.loading === false, '读取失败后必须退出 loading 状态');
}
const themeConfigClient = read('src/shell/desktop-shell/runtime/shared/theme-config-client.js');
const desktopSurfaceRuntime = read('src/shell/desktop-shell/runtime/desktop/surface/index.js');
const settingsStyles = ['theme-settings', 'theme-settings-controls', 'theme-settings-panes'].map((name) => read(`src/shell/desktop-shell/styles/desktop/${name}.css`)).join('\n');
const dockStyles = read('src/shell/desktop-shell/styles/desktop/dock.css');
const windowManagerRuntime = read('src/shell/desktop-shell/runtime/desktop/window-manager.js');
const dockRuntime = read('src/shell/desktop-shell/runtime/desktop/dock-runtime.js') + read('src/shell/desktop-shell/runtime/desktop/dock-geometry.js');
const authStyles = readCssBundleSync(path.join(root, 'src/entries/auth.css'));
const shellRuntime = read('src/shell/desktop-shell/runtime/desktop/shell.js');
assert(layoutTemplate.includes('modules/shell/theme-settings :: host(') || layoutTemplate.includes('modules/shell/theme-settings :: window('), 'Shell 必须挂载系统设置窗口或懒加载宿主槽位');
assert(layoutTemplate.includes('api.console.halo.run/v1alpha1/themes/{name}/json-config'), '必须使用 Halo 官方主题配置接口');
assert(headerTemplate.includes('menubar-control-center-btn'), '菜单栏右侧必须提供控制中心入口');
assert(headerTemplate.includes('$store.themeSettings.requestOpen()'), '控制中心按钮必须连接系统设置入口');
assert(headerTemplate.includes('icon-[lucide--settings]'), '系统设置入口必须使用清晰的齿轮图标');
assert(!/icon-\[lucide--toggle-(?:left|right)\]/.test(headerTemplate), '系统设置入口不得继续叠加开关图标');
assert(settingsTemplate.includes('data-theme-settings-protocol'), '系统设置模板必须声明权限与端点协议');
assert(settingsTemplate.includes('Halo 配置是唯一数据源'), '设置窗口必须明确唯一配置源');
assert(settingsTemplate.includes('theme-settings-sidebar-toggle'), '手机端必须提供侧栏展开按钮');
assert(settingsTemplate.includes('theme-settings-sidebar-backdrop'), '手机端侧栏必须提供可关闭遮罩');
assert(settingsTemplate.includes('aria-modal="false"'), '系统设置必须声明为可与菜单栏和 Dock 共存的非模态窗口');
assert(settingsTemplate.includes(':inert="$store.themeSettings.mobileSidebarOpen"'), '手机侧栏打开时必须隔离后方设置内容');
assert(settingsTemplate.includes(':inert="$store.themeSettings.isMobileViewport && !$store.themeSettings.mobileSidebarOpen"'), '手机侧栏关闭时不得保留隐藏焦点');
assert(settingsTemplate.includes("activePane === 'menu-control'"), '系统设置必须提供菜单栏与控制中心页面');
assert(settingsTemplate.includes("activePane === 'notifications'"), '系统设置必须提供通知页面');
assert(settingsTemplate.includes("desktop.menubar.search_enabled"), '菜单栏页面必须接入后台搜索开关');
assert(settingsTemplate.includes("desktop.notification_center.default_open"), '通知页面必须接入默认展开设置');
core.THEME_SETTINGS_WRITABLE_PATHS.forEach((writablePath) => {
  const generatedIconField = core.THEME_SETTINGS_ICON_FIELDS.some((field) => field.path === writablePath)
    && settingsTemplate.includes('$store.themeSettings.iconFields')
    && settingsTemplate.includes('$store.themeAssets.openIcon(field.path)');
  assert(settingsTemplate.includes(writablePath) || generatedIconField, `系统设置界面缺少可写配置项: ${writablePath}`);
});
assert(!settingsTemplate.includes('Dock 预览'), 'Dock 设置不得保留重复的静态预览块');
assert(!settingsTemplate.includes('theme-settings-dock-preview'), 'Dock 设置必须直接联动桌面 Dock');
assert(settingsTemplate.includes('searchResults()') && settingsTemplate.includes('focusSetting(result.path)'), '设置搜索必须能定位真实字段');
assert(!settingsTemplate.includes('<small>显示与背景</small>'), '侧栏项目不得重复显示说明文本');
assert(!settingsTemplate.includes('<small>图标与显示</small>'), '侧栏项目不得重复显示说明文本');
assert(!settingsTemplate.includes('<small>显示与天气</small>'), '侧栏项目不得重复显示说明文本');
assert(!/\.theme-settings-window\s*\{[^}]*linear-gradient/s.test(settingsStyles), '窗口表面不得使用泛白渐变材质');
assert(settingsStyles.includes('.theme-settings-window'), '系统设置样式必须定义窗口表面');
assert(settingsStyles.includes('width: min(940px'), '桌面设置窗口必须保持设计稿宽度');
assert(settingsStyles.includes('height: min(730px'), '桌面设置窗口必须保持设计稿高度');
assert(settingsStyles.includes('220px'), '桌面设置侧栏必须采用紧凑的固定宽度');
assert(settingsStyles.includes('z-index: 9997'), '系统设置必须位于菜单栏和 Dock 下方');
assert(!/\.theme-settings-layer\.is-open\s*\{[^}]*pointer-events:\s*auto/s.test(settingsStyles), '系统设置透明层不得阻断菜单栏与桌面交互');
assert(/\.theme-settings-layer\.is-open \.theme-settings-window\s*\{[^}]*pointer-events:\s*auto/s.test(settingsStyles), '系统设置打开后必须只恢复窗口本体交互');
assert(!settingsStyles.includes('.theme-settings-layer.is-dock-pane'), '切换 Dock 设置不得移动系统设置窗口');
assert(!settingsStyles.includes('.theme-settings-layer.is-widgets-pane'), '切换小组件设置不得移动系统设置窗口');
assert(!/backdrop-filter:\s*blur/.test(settingsStyles), '设置窗口使用独立表面避免全层模糊');
assert(settingsStyles.includes('--ts-accent: var(--theme-accent'), '系统设置交互色必须继承主题强调色');
assert(!/#(?:0a84ff|007aff|0077ed|409cff)/i.test(settingsStyles), '系统设置不得写死 macOS 蓝色交互色');
const panelsSource = read('src/shell/desktop-shell/runtime/desktop/settings-model/panels.js');
assert(panelsSource.includes('paneScroll[this.paneScrollKey()]'), '切换分类与应用详情必须分别保存滚动位置');
assert(!settingsRuntime.includes("behavior: 'smooth'"), '切换设置分区不得使用可见的平滑滚动');
assert(authStyles.includes('--auth-theme-accent: var(--theme-accent'), '登录注册页交互色必须继承主题强调色');
assert(!/#(?:0a66ff|0a84ff|4f46e5|ff4d79)/i.test(authStyles), '登录注册页不得混入固定蓝紫或粉色装饰色');
assert(settingsStyles.includes('.theme-settings-sidebar.is-open'), '手机端侧栏必须具备展开状态');
assert(/transform:\s*translateX\(-10[02]%\)/.test(settingsStyles), '手机端侧栏默认必须隐藏在视口外');
assert(settingsStyles.includes('inset: 44px 0 calc(92px + env(safe-area-inset-bottom, 0px));'), '手机设置窗口必须为菜单栏和真实 Dock 预留空间');
assert(settingsRuntime.includes('if (!this.authenticated || !this.endpoint)'), '访客不得探测受保护配置接口');
assert(settingsRuntime.includes('mobileSidebarOpen: false'), '系统设置 Store 必须维护手机侧栏状态');
assert(settingsRuntime.includes('handleMobileSidebarFocusTrap(event)'), '手机设置抽屉必须具备独立焦点循环');
assert(settingsRuntime.includes("sidebar?.querySelector('button.is-active')"), '打开手机设置抽屉后焦点必须进入当前分类');
assert(settingsRuntime.includes('this.mobileSidebarOpen = false;'), '切换分类与关闭窗口必须收起手机侧栏');
assert(settingsRuntime.includes('mergeSettingsChanges(latestConfig, saveDraft, savePaths') && read('src/shell/desktop-shell/runtime/desktop/settings-model/save.js').includes('applyThemeSettingsDraftToConfig(latestConfig, draft, paths)'), '保存前必须重新读取并增量合并');
assert(settingsRuntime.includes('mutateThemeConfig('), '系统设置必须通过共享主题配置写入器保存');
assert(desktopSurfaceRuntime.includes('mutateThemeConfig('), '桌面布局必须通过共享主题配置写入器保存');
assert(themeConfigClient.includes("headers['X-XSRF-TOKEN'] = csrfToken"), '共享写入器必须回传 Halo CSRF 令牌');
assert(themeConfigClient.includes("headers['If-Match'] = etag"), '服务端提供 ETag 时必须执行条件写入');
assert(/locks\.request\(lockNameForEndpoint\(endpoint\),\s*\{\s*mode: 'exclusive',\s*\.\.\.\(signal \? \{ signal \} : \{\}\)/.test(themeConfigClient), '共享写入器必须使用可取消的跨标签页独占锁');
assert(themeConfigClient.includes('Theme config request timed out'), '主题配置读取和写入必须有截止时间');
assert(themeConfigClient.includes('response.redirected'), '共享写入器必须拒绝登录重定向假成功');
assert(settingsRuntime.includes('rebaseThemeSettingsDraftAfterSave('), '保存期间的新编辑必须重放到新基线');
assert(settingsRuntime.includes("document.querySelector('.dock-container')"), 'Dock 草稿必须应用到真实桌面 Dock');
assert(settingsRuntime.includes("new CustomEvent(DOCK_RUNTIME_SYNC_EVENT)"), 'Dock 草稿与恢复必须通知运行时重新同步');
assert(settingsRuntime.includes("new CustomEvent(MENUBAR_RUNTIME_SYNC_EVENT"), '菜单栏草稿必须通知运行时同步');
assert(settingsRuntime.includes("new CustomEvent(WIDGET_RUNTIME_SYNC_EVENT"), '小组件草稿必须通知真实桌面运行时同步');
assert(desktopSurfaceRuntime.includes("window.addEventListener(THEME_SETTINGS_WIDGET_SYNC_EVENT"), '桌面小组件必须监听主题设置同步事件');
assert(desktopSurfaceRuntime.includes('void this.loadWeather(true)'), '默认天气参数变化后必须刷新真实天气组件');
assert(dockRuntime.includes("DOCK_RUNTIME_SYNC_EVENT = 'theme:dock-settings-change'"), 'Dock 引擎必须监听设置同步事件');
assert(windowManagerRuntime.includes('registerDock(Alpine)'), '窗口入口必须注册独立 Dock 运行时');
assert(windowManagerRuntime.includes("MENUBAR_RUNTIME_SYNC_EVENT = 'theme:menubar-settings-change'"), '菜单栏必须监听设置同步事件');
assert(headerTemplate.includes('menubar-notification-trigger'), '隐藏时间后必须保留独立通知中心入口');
assert(headerTemplate.includes('x-show="timeEnabled"'), '时间入口必须支持运行时显示切换');
assert(headerTemplate.includes('x-show="authEnabled"'), '登录入口必须支持运行时显示切换');
assert(dockRuntime.includes('let settings = applySettings()'), 'Dock 引擎必须支持运行时重读当前参数');
assert(dockRuntime.includes('tooltip.hidden = !settings.showLabels'), 'Dock 引擎必须同步恢复名称标签状态');
assert(dockStyles.includes('blur(var(--dock-blur'), '真实 Dock 必须使用可调玻璃模糊参数');
assert(dockStyles.includes('var(--dock-opacity'), '真实 Dock 必须使用可调玻璃透明度参数');
assert(shellRuntime.includes('registerThemeSettings(Alpine)'), '系统设置 Store 必须在 Alpine 启动前注册');
const surfaceStyles = readCssBundleSync(path.join(root, 'src/shell/desktop-shell/styles/desktop/surface.css'));
for (const token of [
  '--cf-',
  '--halo-contact-form-',
  '--halo-restrict-widget-',
  '--vote-',
  '--halo-hyperlink-card-',
  '--halo-hyperlink-card-skeleton-color',
  '--halo-asw-',
  '--lottery-bg',
  '--lottery-text',
  '--ncm-player-color-scheme',
  '--halo-cw-content-img-max-width'
]) {
  assert(surfaceStyles.includes(token), `surface.css 必须映射 Halo 插件配色变量: ${token}`);
}
console.log('前端主题设置契约验证通过');
