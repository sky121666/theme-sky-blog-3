import type { ConfigFieldDescriptor, PluginTabId } from './types.ts';
export const STANDARD_IMAGE_ACCEPTS = Object.freeze(['image/png', 'image/jpeg', 'image/webp']);
export const WALLPAPER_IMAGE_ACCEPTS = Object.freeze(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml']);
export const DEFAULT_DROPDOWN_LIGHT_BG = 'rgba(88, 92, 100, 0.66)';
export const DEFAULT_DROPDOWN_DARK_BG = 'rgba(70, 74, 82, 0.72)';
export const ALL_PLUGIN_TABS: ReadonlyArray<{
  id: PluginTabId;
  label: string;
  icon: string;
}> = Object.freeze([{ id: 'moments', label: '瞬间', icon: 'lucide:aperture' }, { id: 'photos', label: '图库', icon: 'lucide:images' },
{ id: 'links', label: '友链', icon: 'lucide:link-2' }, { id: 'docsme', label: '文档', icon: 'lucide:book-open-text' }, { id: 'douban', label: '豆瓣', icon: 'lucide:clapperboard' }, { id: 'bangumis', label: '追番', icon: 'lucide:tv' },
{ id: 'steam', label: 'Steam', icon: 'lucide:gamepad-2' }, { id: 'equipments', label: '装备', icon: 'lucide:cpu' }, { id: 'shop', label: '商城', icon: 'lucide:shopping-bag' }]);
export const DEFAULT_ENABLED_PLUGIN_TABS: PluginTabId[] = ALL_PLUGIN_TABS.map((t) => t.id);
export const TIME_FORMAT_OPTIONS = Object.freeze([{ value: 'time-only', label: '仅时间', description: '例如 14:30', icon: 'lucide:clock' },
{ value: 'time-seconds', label: '时间含秒', description: '例如 14:30:05', icon: 'lucide:timer' }, { value: 'date-time', label: '日期 + 时间', description: '例如 12月7日 14:30', icon: 'lucide:calendar-clock' },
{ value: 'weekday-date-time', label: '星期 + 日期 + 时间', description: '例如 周一 12月7日 14:30', icon: 'lucide:calendar-days' }, { value: 'month-day-weekday-time', label: '月日 + 星期 + 时间', description: 'macOS 标准顶栏时间样式', icon: 'lucide:apple' }]);
const opts = (pairs: ReadonlyArray<readonly [
  string | number,
  string
]>) => Object.freeze(pairs.map(([value, label]) => Object.freeze({ value, label })));
export function defineField(descriptor: ConfigFieldDescriptor): ConfigFieldDescriptor { return Object.freeze({ ...descriptor }); }
const f = (v1Path: string, legacyPath: string | undefined, pane: string, label: string, type: ConfigFieldDescriptor['type'], defaultValue: unknown, extra: Partial<ConfigFieldDescriptor> = {}): ConfigFieldDescriptor => Object.freeze({
  v1Path, ...(legacyPath ? { legacyPath } : {}), pane, label, type, default: defaultValue, writable: extra.writable ?? true,
  consoleOnly: extra.consoleOnly ?? (!legacyPath && !['visual.glass_clarity', 'visual.glass_tint_light', 'visual.glass_tint_dark', 'visual.glass_edge_refraction'].includes(v1Path)), ...extra
});
export const GENERAL_FIELDS = Object.freeze([
  f('general.logo.icon', 'header.logo.icon', 'menu-control', '应用图标', 'icon', ''), f('general.logo.title', 'header.logo.title', 'menu-control', '应用名称', 'text', ''),
  f('general.navigation.header_menu_name', 'navigation.header.menu_name', 'navigation', '菜单栏导航', 'menu', '', { source: 'menus' }),
  f('general.navigation.dock_menu_name', 'navigation.dock.menu_name', 'desktop-dock', 'Dock 快捷入口', 'menu', '', { source: 'menus' }), f('general.startup.mode', 'desktop.startup.mode', 'startup', '启动方式', 'select', 'direct', {
    options: [
      { value: 'direct', label: '普通显示', description: '零延迟直接呈现桌面与窗口' }, { value: 'boot', label: '开机启动', description: '在完整首次访问时播放短暂 macOS 启动过渡' }
    ]
  }),
  f('general.startup.frequency', 'desktop.startup.frequency', 'startup', '播放频率', 'select', 'tab_once', {
    options: [{ value: 'tab_once', label: '每个标签页首次', description: '同一浏览器标签页仅播放一次', icon: 'lucide:app-window' },
    { value: 'every_reload', label: '首次及每次主动刷新', description: '每次浏览器完整刷新时重播', icon: 'lucide:rotate-cw' }]
  }), f('general.startup.logo_mode', 'desktop.startup.logo_mode', 'startup', '启动标识', 'select', 'apple', {
    options: [
      { value: 'apple', label: '苹果标识', description: '经典 macOS 启动标志', icon: 'lucide:apple' }, { value: 'site', label: '站点标识', description: '自动读取站点 Logo', icon: 'lucide:globe' },
      { value: 'custom', label: '自定义图片', description: '使用单独上传的启动徽标', icon: 'lucide:image' }
    ]
  }), f('general.startup.logo_url', 'desktop.startup.logo_url', 'startup', '自定义启动图片', 'image', '', { accepts: STANDARD_IMAGE_ACCEPTS }),
  f('general.developer.debug_mode', 'developer.debug_mode', 'advanced', '调试模式', 'boolean', false)
]);
export const VISUAL_FIELDS = Object.freeze([
  f('visual.color_scheme', 'header.theme.default_mode', 'appearance', '默认外观模式', 'select', 'system', { options: opts([['system', '跟随系统'], ['light', '浅色'], ['dark', '深色']]) }),
  f('visual.enable_frontend_setting', 'header.theme.enable_frontend_setting', 'appearance', '允许访客切换深浅色', 'boolean', true), f('visual.glass_clarity', undefined, 'appearance', '液态玻璃透明度（Clarity）', 'number', 50, { min: 0, max: 100, step: 1 }),
  f('visual.glass_tint_light', undefined, 'appearance', '浅色玻璃着色强度', 'number', 1, { min: 0, max: 1.5, step: 0.05 }),
  f('visual.glass_tint_dark', undefined, 'appearance', '深色玻璃着色强度', 'number', 1, { min: 0, max: 1.5, step: 0.05 }),
  f('visual.glass_edge_refraction', undefined, 'appearance', '大容器边缘光学微折射', 'boolean', true), f('visual.palette.mode', 'desktop.appearance.mode', 'appearance', '配色模式', 'select', 'preset', {
    options: opts([['preset', '内置'], ['custom', '自定义']])
  }), f('visual.palette.preset', 'desktop.appearance.preset', 'appearance', '内置配色', 'select', 'blue', {
    options: opts([['blue', '海蓝'], ['purple', '紫藤'], ['pink', '玫粉'], ['red', '樱红'],
    ['orange', '琥珀'], ['yellow', '麦黄'], ['green', '森绿'], ['graphite', '石墨']])
  }), f('visual.palette.accent_color', 'desktop.appearance.accent_color', 'appearance', '全局强调色', 'color', '#2E5FBD'),
  f('visual.palette.selection_color', 'desktop.appearance.selection_color', 'appearance', '选中态颜色', 'color', '#244D9B'), f('visual.palette.folder_color1', 'desktop.appearance.folder_color1', 'appearance', '文件夹主色调', 'color', '#4A90E2'),
  f('visual.palette.folder_color2', 'desktop.appearance.folder_color2', 'appearance', '文件夹阴影层', 'color', '#64B5F6'), f('visual.palette.folder_color3', 'desktop.appearance.folder_color3', 'appearance', '文件夹亮部层', 'color', '#90CAF9'),
  f('visual.background.mode', 'desktop.background.mode', 'wallpaper', '背景模式', 'select', 'preset', { options: opts([['preset', '内置'], ['solid', '纯色'], ['image', '上传']]) }),
  f('visual.background.preset', 'desktop.background.preset', 'wallpaper', '内置背景', 'select', 'tahoe-dawn', {
    options: opts([['tahoe-dawn', '晨雾'], ['tahoe-blue', '湖蓝'], ['sequoia-mist', '松雾'], ['graphite-night', '石墨夜'],
    ['sonoma-sunset', '霞粉'], ['aurora-mint', '薄荷'], ['alpine-lilac', '淡紫'], ['coral-haze', '珊瑚'], ['arctic-pearl', '银霜'], ['midnight-indigo', '靛夜'], ['golden-amber', '金砂'], ['deep-sea', '深海']])
  }),
  f('visual.background.image_url', 'desktop.background.image_url', 'wallpaper', '桌面背景图', 'image', '', { accepts: WALLPAPER_IMAGE_ACCEPTS }),
  f('visual.background.solid_color', 'desktop.background.solid_color', 'wallpaper', '桌面纯色', 'color', '#0f172a'), f('visual.typography.cjk_autospace', undefined, 'appearance', '中西文自动间距与标点挤压', 'boolean', true),
  f('visual.typography.tabular_nums', undefined, 'appearance', '动态数字等宽防抖（tabular-nums）', 'boolean', true)
]);
export const DESKTOP_FIELDS = Object.freeze([
  f('desktop.menubar.search_enabled', 'header.actions.search_enabled', 'menu-control', '搜索入口与 Cmd/Ctrl+K', 'boolean', true), f('desktop.menubar.auth_enabled', 'header.actions.auth_enabled', 'menu-control', '登录入口', 'boolean', true),
  f('desktop.menubar.mobile_menu_enabled', 'header.actions.mobile_menu_enabled', 'menu-control', '启用手机端菜单', 'boolean', true), f('desktop.menubar.login_label', 'header.auth.login_label', 'menu-control', '登录文案', 'text', '登录'),
  f('desktop.menubar.time_enabled', 'header.time.enabled', 'menu-control', '显示顶栏时间', 'boolean', true),
  f('desktop.menubar.time_desktop_preset', 'header.time.desktop_preset', 'menu-control', '桌面端时间格式', 'select', 'month-day-weekday-time', { options: TIME_FORMAT_OPTIONS }),
  f('desktop.menubar.time_mobile_preset', 'header.time.mobile_preset', 'menu-control', '手机端时间格式', 'select', 'time-only', { options: TIME_FORMAT_OPTIONS }),
  f('desktop.menubar.time_hour_cycle', 'header.time.hour_cycle', 'menu-control', '小时制', 'select', 12, { options: opts([[12, '12 小时'], [24, '24 小时']]) }),
  f('desktop.menubar.icons.mobile_menu', 'header.icons.mobile_menu', 'menu-control', '菜单按钮图标', 'icon', ''), f('desktop.menubar.icons.search', 'header.icons.search', 'menu-control', '搜索按钮图标', 'icon', ''),
  f('desktop.menubar.icons.auth', 'header.icons.auth', 'menu-control', '登录按钮图标', 'icon', ''), f('desktop.menubar.icons.theme_light', 'header.icons.theme_light', 'menu-control', '浅色模式图标', 'icon', ''),
  f('desktop.menubar.icons.theme_dark', 'header.icons.theme_dark', 'menu-control', '深色模式图标', 'icon', ''),
  f('desktop.menubar.dropdown_light_bg', 'header.dropdown.light_bg', 'menu-control', '二级菜单浅色背景', 'css-color', DEFAULT_DROPDOWN_LIGHT_BG),
  f('desktop.menubar.dropdown_dark_bg', 'header.dropdown.dark_bg', 'menu-control', '二级菜单深色背景', 'css-color', DEFAULT_DROPDOWN_DARK_BG),
  f('desktop.dock.settings_enabled', 'dock.appearance.settings_enabled', 'desktop-dock', '显示系统设置入口', 'boolean', true), f('desktop.dock.show_labels', 'dock.appearance.show_labels', 'desktop-dock', '显示名称标签', 'boolean', true),
  f('desktop.dock.magnification', 'dock.appearance.magnification', 'desktop-dock', '启用放大效果', 'boolean', true), f('desktop.dock.icon_size', 'dock.appearance.icon_size', 'desktop-dock', '图标大小', 'number', 48, { min: 36, max: 64, step: 2 }),
  f('desktop.dock.icon_gap', 'dock.appearance.icon_gap', 'desktop-dock', '图标间距', 'number', 4, { min: 2, max: 12, step: 1 }),
  f('desktop.dock.dock_padding', 'dock.appearance.dock_padding', 'desktop-dock', '内边距', 'number', 6, { min: 4, max: 16, step: 1 }),
  f('desktop.dock.magnification_scale', 'dock.appearance.magnification_scale', 'desktop-dock', '放大倍率', 'number', 1.4, { min: 1, max: 2, step: 0.1 }),
  f('desktop.dock.glass_blur', 'dock.appearance.glass_blur', 'desktop-dock', '背景模糊', 'number', 60, { min: 20, max: 100, step: 5 }),
  f('desktop.dock.glass_opacity', 'dock.appearance.glass_opacity', 'desktop-dock', '背景透明度', 'number', 28, { min: 10, max: 80, step: 2 }),
  f('desktop.notification_center.title', 'sidebar.notification_center.title', 'notifications', '通知中心名称', 'text', '通知中心'),
  f('desktop.notification_center.guest_title', 'sidebar.notification_center.guest_title', 'notifications', '未登录名称', 'text', '小组件'),
  f('desktop.notification_center.default_open', 'sidebar.notification_center.default_open', 'notifications', '默认展开', 'boolean', false)
]);
export const ICON_ARRANGE_DIRECTION_FIELD = f('widgets.icons.arrange_direction', undefined, 'widgets', '图标整理方向', 'select', 'right', {
  options: opts([['left', '靠左'], ['right', '靠右']])
});
export const WIDGETS_FIELDS = Object.freeze([
  f('widgets.behavior.enabled', 'widgets.behavior.enabled', 'widgets', '启用桌面小组件', 'boolean', true), f('widgets.behavior.hide_on_mobile', 'widgets.behavior.hide_on_mobile', 'widgets', '手机端隐藏桌面小组件', 'boolean', false),
  f('widgets.behavior.edit_enabled', 'widgets.behavior.edit_enabled', 'widgets', '允许编辑桌面布局', 'boolean', true),
  f('widgets.behavior.fallback_cover', 'widgets.behavior.fallback_cover', 'widgets', '组件回退封面', 'image', '', { accepts: STANDARD_IMAGE_ACCEPTS }),
  f('widgets.weather.city_name', 'widgets.modules.weather.city_name', 'widgets', '默认城市', 'text', '北京'),
  f('widgets.weather.refresh_minutes', 'widgets.modules.weather.refresh_minutes', 'widgets', '天气刷新间隔（分钟）', 'number', 30, { min: 10, max: 180, step: 1 }),
  ICON_ARRANGE_DIRECTION_FIELD,
  f('widgets.icons.custom_icons', 'desktop.icons.custom_icons', 'widgets', '自定义桌面图标', 'custom-icons', []), f('widgets.icons.categories', 'desktop.icons.categories', 'widgets', '桌面分类文件夹', 'content-list', [], { source: 'categories' }),
  f('widgets.icons.tags', 'desktop.icons.tags', 'widgets', '桌面标签文件夹', 'content-list', [], { source: 'tags' }), f('widgets.icons.posts', 'desktop.icons.posts', 'widgets', '桌面文章文稿', 'content-list', [], { source: 'posts' }),
  f('widgets.icons.single_pages', 'desktop.icons.single_pages', 'widgets', '桌面独立单页', 'content-list', [], { source: 'singlepages' }),
  f('widgets.layout_json', 'default_layout.layout_json', 'widgets', '已发布默认桌面布局', 'external-editor', '', { writable: false, editor: 'desktop-layout' })
]);
export const PAGES_FIELDS = Object.freeze([
  f('pages.reader.show_toc', undefined, 'apps', '显示文章大纲目录', 'boolean', true), f('pages.reader.show_copyright', undefined, 'apps', '默认显示文章版权声明卡', 'boolean', true),
  f('pages.reader.default_license', undefined, 'apps', '默认知识共享协议名称', 'text', 'CC BY-NC-SA 4.0'),
  f('pages.reader.default_license_url', undefined, 'apps', '默认知识共享协议链接', 'url', 'https://creativecommons.org/licenses/by-nc-sa/4.0/'),
  f('pages.reader.show_ai_disclosure', undefined, 'apps', '展示文章 AI 参与声明横幅', 'boolean', true), f('pages.archives.default_view', undefined, 'apps', '归档默认视图', 'select', 'split', {
    options: [
      { value: 'split', label: 'Finder 分栏列表视图', description: '高密度年份导航与列表检索', icon: 'lucide:columns-2' }, { value: 'time-machine', label: 'Time Machine 时光机景深栈', description: 'macOS 经典年份叠卡穿梭视图', icon: 'lucide:history' }
    ]
  }),
  f('pages.archives.enable_time_machine', undefined, 'apps', '启用归档时光机视图切换', 'boolean', true), f('pages.auth.lockscreen_clock', undefined, 'apps', '锁屏登录页显示大号景深时钟', 'boolean', true),
  f('pages.auth.lockscreen_glass_card', undefined, 'apps', '锁屏登录主卡采用 macOS 27 L1 液态玻璃', 'boolean', true)
]);
export const PLUGINS_FIELDS = Object.freeze([
  f('plugins.moments.cover.image_url', 'moments.cover.image_url', 'apps', '瞬间封面图片', 'image', '', { app: 'moments', accepts: STANDARD_IMAGE_ACCEPTS }),
  f('plugins.moments.profile.display_name', 'moments.profile.display_name', 'apps', '瞬间封面名称', 'text', '', { app: 'moments' }),
  f('plugins.moments.profile.subtitle', 'moments.profile.subtitle', 'apps', '瞬间封面副标题', 'text', '', { app: 'moments' }),
  f('plugins.moments.style.color_mode', 'moments.style.color_mode', 'apps', '瞬间配色模式', 'select', 'wechat', { app: 'moments', options: opts([['wechat', '微信风格'], ['theme', '跟随主题']]) }),
  f('plugins.moments.publish.enabled', 'moments.publish.enabled', 'apps', '启用瞬间前端发布', 'boolean', true, { app: 'moments' }),
  f('plugins.moments.publish.image_upload', 'moments.publish.image_upload', 'apps', '瞬间图片上传', 'boolean', true, { app: 'moments' }),
  f('plugins.moments.publish.video_upload', 'moments.publish.video_upload', 'apps', '瞬间视频上传', 'boolean', true, { app: 'moments' }),
  f('plugins.moments.publish.audio_upload', 'moments.publish.audio_upload', 'apps', '瞬间音频上传', 'boolean', true, { app: 'moments' }),
  f('plugins.photos.enable_coverflow', undefined, 'apps', '启用图库精选相册 CoverFlow 展廊', 'boolean', true, { app: 'photos' }),
  f('plugins.photos.default_layout', undefined, 'apps', '图库默认网格布局', 'select', 'masonry', { app: 'photos', options: opts([['masonry', '自适应瀑布流'], ['grid', '等比规整网格']]) }),
  f('plugins.links.profile.display_name', 'links.profile.display_name', 'apps', '全部友链标题', 'text', '', { app: 'links' }), f('plugins.docsme.enable_3d_bookshelf', undefined, 'apps', '启用文档书架 3D 悬停微翻页封面', 'boolean', true, { app: 'docsme' }),
  f('plugins.douban.profile.icon', 'douban.profile.icon', 'apps', '书影音图标', 'icon', '', { app: 'douban' }), f('plugins.douban.profile.display_name', 'douban.profile.display_name', 'apps', '书影音标题', 'text', '', { app: 'douban' }),
  f('plugins.douban.profile.subtitle', 'douban.profile.subtitle', 'apps', '书影音说明', 'textarea', '', { app: 'douban' }),
  f('plugins.douban.style.color_mode', 'douban.style.color_mode', 'apps', '书影音配色模式', 'select', 'douban', { app: 'douban', options: opts([['douban', '豆瓣绿'], ['theme', '跟随主题']]) }),
  f('plugins.douban.enable_3d_books', undefined, 'apps', '读书分类启用 3D 立体书脊悬停微翻页', 'boolean', true, { app: 'douban' }),
  f('plugins.bangumis.default_tab', undefined, 'apps', '追番默认筛选标签', 'select', 'watching', { app: 'bangumis', options: opts([['watching', '在看'], ['wish', '想看'], ['done', '已看']]) }),
  f('plugins.steam.cover.image_url', 'steam.cover.image_url', 'apps', 'Steam 背景图片', 'image', '', { app: 'steam', accepts: STANDARD_IMAGE_ACCEPTS }),
  f('plugins.equipments.profile.display_name', 'equipments.profile.display_name', 'apps', '全部装备标题', 'text', '', { app: 'equipments' }),
  f('plugins.equipments.profile.subtitle', 'equipments.profile.subtitle', 'apps', '全部装备描述', 'textarea', '', { app: 'equipments' }),
  f('plugins.equipments.default_card_finish', undefined, 'apps', '装备页默认 3D 卡面光学材质', 'select', 'holo-iridescent', {
    app: 'equipments', options: opts([['holo-iridescent', '棱镜 × 虹彩（旗舰全息）'], ['holo', '棱镜折射'], ['iridescent', '柔光虹彩'],
    ['pearl', '珠光陶瓷'], ['sparkle', '星闪微粒'], ['chrome', '阳极镜铬'], ['etched', '精密蚀刻']])
  }), f('plugins.shop.display.show_description', 'shop.display.show_description', 'apps', '显示商品简介', 'boolean', true, { app: 'shop' }),
  f('plugins.shop.display.dock_entry_enabled', 'shop.display.dock_entry_enabled', 'apps', '显示商店Dock入口', 'boolean', false, { app: 'shop' }),
  f('plugins.shop.navigation.sidebar_categories', 'shop.navigation.sidebar_categories', 'apps', '侧栏精选分类', 'content-list', [], { app: 'shop', source: 'shopCategories' }),
  f('plugins.shop.navigation.category_appearances', 'shop.navigation.category_appearances', 'apps', '分类图标与颜色', 'category-appearances', [], { app: 'shop' }),
  f('plugins.shop.home.hero_product', 'shop.home.hero_product', 'apps', '首页主推商品', 'text', '', { app: 'shop', source: 'shopProducts' }),
  f('plugins.shop.home.hero_image', 'shop.home.hero_image', 'apps', '主推宣传图', 'image', '', { app: 'shop', accepts: STANDARD_IMAGE_ACCEPTS }),
  f('plugins.shop.home.hero_title', 'shop.home.hero_title', 'apps', '主推标题', 'text', '', { app: 'shop' }), f('plugins.shop.home.hero_description', 'shop.home.hero_description', 'apps', '主推简介', 'textarea', '', { app: 'shop' }),
  f('plugins.shop.home.featured_products', 'shop.home.featured_products', 'apps', '首页双推荐', 'content-list', [], { app: 'shop', source: 'shopProducts', maxCount: 2 }),
  f('plugins.shop.home.compact_products', 'shop.home.compact_products', 'apps', '首页商品行', 'content-list', [], { app: 'shop', source: 'shopProducts' }),
  f('plugins.shop.home.preview_products', 'shop.home.preview_products', 'apps', '首页预览图集', 'content-list', [], { app: 'shop', source: 'shopProducts' }),
  f('plugins.shop.enable_coverflow', undefined, 'apps', '启用商城探索页精选专题 CoverFlow 展廊', 'boolean', true, { app: 'shop' })
]);
export const ALL_CONFIG_FIELDS: ReadonlyArray<ConfigFieldDescriptor> = Object.freeze([...GENERAL_FIELDS,
...VISUAL_FIELDS, ...DESKTOP_FIELDS, ...WIDGETS_FIELDS, ...PAGES_FIELDS, ...PLUGINS_FIELDS]);
