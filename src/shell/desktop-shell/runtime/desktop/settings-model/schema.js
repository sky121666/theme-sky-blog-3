import { ALL_CONFIG_FIELDS } from '../../../../../config-schema/fields.ts';
export const SETTINGS_PANES = Object.freeze([
  { id: 'appearance', label: '外观', detail: '选择外观模式、液态玻璃透明度与桌面配色', keywords: ['主题', '深色', '浅色', '强调色', '文件夹', '玻璃', '透明度', '折射'], icon: 'icon-[lucide--palette]', color: 'purple', group: 'personalization' },
  { id: 'wallpaper', label: '墙纸', detail: '设置桌面的背景图片或颜色', keywords: ['壁纸', '背景', '图片', '纯色'], icon: 'icon-[lucide--image]', color: 'blue', group: 'personalization' },
  { id: 'desktop-dock', label: 'Dock', detail: '管理 Dock 快捷入口与外观', keywords: ['程序坞', '图标', '快捷入口', '系统设置', '放大'], icon: 'icon-[lucide--panel-bottom]', color: 'blue', group: 'personalization' },
  { id: 'menu-control', label: '菜单栏', detail: '设置品牌标识、工具按钮与时间', keywords: ['顶栏', '品牌', '搜索', '登录', '时间', '控制中心'], icon: 'icon-[lucide--panel-top]', color: 'gray', group: 'desktop' },
  { id: 'navigation', label: '导航菜单', detail: '选择菜单栏使用的后台菜单', keywords: ['导航', '菜单来源'], icon: 'icon-[lucide--navigation]', color: 'blue', group: 'desktop' },
  { id: 'widgets', label: '小组件', detail: '管理桌面小组件、图标与布局', keywords: ['组件', '天气', '城市', '封面', '桌面', '分类', '标签', '文章', '单页', '布局'], icon: 'icon-[lucide--layout-grid]', color: 'green', group: 'desktop' },
  { id: 'notifications', label: '通知中心', detail: '设置通知中心名称与展开方式', keywords: ['侧边栏', '通知', '访客'], icon: 'icon-[lucide--bell]', color: 'red', group: 'desktop' },
  { id: 'startup', label: '首屏加载', detail: '选择首屏显示方式与开机效果', keywords: ['首屏', '加载', '开机', '动画', '启动'], icon: 'icon-[lucide--power]', color: 'gray', group: 'system' },
  { id: 'apps', label: '应用', detail: '自定义阅读、归档时光机、瞬间、书影音、友链、装备和商店页面', keywords: ['阅读', '归档', '时光机', '瞬间', '豆瓣', '书影音', '友链', 'Steam', '装备', '商城', '商店'], icon: 'icon-[lucide--app-window]', color: 'orange', group: 'system' },
  { id: 'advanced', label: '高级', detail: '管理调试选项', keywords: ['调试', '日志'], icon: 'icon-[lucide--settings-2]', color: 'gray', group: 'system' }
].map(Object.freeze));
export const SETTINGS_FIELDS = Object.freeze(ALL_CONFIG_FIELDS.map((descriptor) => Object.freeze({ ...descriptor, path: descriptor.legacyPath || descriptor.v1Path, v1Path: descriptor.v1Path, legacyPath: descriptor.legacyPath })));
