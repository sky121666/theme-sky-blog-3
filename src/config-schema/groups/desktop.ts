import type { ConfigGroupDefinition } from '../types.ts';
import { DEFAULT_DROPDOWN_DARK_BG, DEFAULT_DROPDOWN_LIGHT_BG, DESKTOP_FIELDS, TIME_FORMAT_OPTIONS } from '../fields.ts';
import { buildGroupHeaderNodes, wrapSegmentSection } from '../formkit-helpers.ts';
export { DEFAULT_DROPDOWN_DARK_BG, DEFAULT_DROPDOWN_LIGHT_BG, DESKTOP_FIELDS };
const SEGMENTS_ID = 'sky_desktop_section';
const SEGMENTS = Object.freeze([{ label: '顶部菜单栏', value: 'menubar' }, { label: 'Dock 程序坞', value: 'dock' },
{ label: '通知中心', value: 'notification_center' }]);
export const desktopGroup: ConfigGroupDefinition = {
  key: 'desktop', label: '桌面与壳层', segmentsId: SEGMENTS_ID, segments: SEGMENTS, fields: DESKTOP_FIELDS, buildFormSchema() {
    return [
      ...buildGroupHeaderNodes({ segmentsId: SEGMENTS_ID, label: '桌面与壳层分区', defaultValue: 'menubar', segments: SEGMENTS }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID, segmentValue: 'menubar', sectionLabel: '桌面与壳层 · 顶部菜单栏', children: [{
          $formkit: 'group', id: 'desktop_menubar_group', name: 'menubar', label: '顶部菜单栏', value: {
            search_enabled: true, auth_enabled: true, mobile_menu_enabled: true, login_label: '登录', time_enabled: true,
            time_desktop_preset: 'month-day-weekday-time', time_mobile_preset: 'time-only', time_hour_cycle: 12, icons: { mobile_menu: '', search: '', auth: '', theme_light: '', theme_dark: '' },
            dropdown_light_bg: DEFAULT_DROPDOWN_LIGHT_BG, dropdown_dark_bg: DEFAULT_DROPDOWN_DARK_BG
          }, children: [{
            $formkit: 'switch', id: 'desktop_menubar_search_enabled', name: 'search_enabled',
            label: '启用 Spotlight 搜索与 Cmd/Ctrl + K', value: true
          }, { $formkit: 'switch', id: 'desktop_menubar_auth_enabled', name: 'auth_enabled', label: '显示登录入口', value: true }, {
            $formkit: 'text', id: 'desktop_menubar_login_label',
            name: 'login_label', label: '登录按钮文案', if: '$get(desktop_menubar_auth_enabled).value === true', value: '登录'
          }, {
            $formkit: 'switch', id: 'desktop_menubar_mobile_menu_enabled', name: 'mobile_menu_enabled', label: '启用手机端菜单',
            value: true
          }, { $formkit: 'switch', id: 'desktop_menubar_time_enabled', name: 'time_enabled', label: '显示顶栏时间', value: true }, {
            $formkit: 'select', id: 'desktop_menubar_time_desktop_preset', name: 'time_desktop_preset',
            label: '桌面端时间格式', value: 'month-day-weekday-time', if: '$get(desktop_menubar_time_enabled).value === true', options: [...TIME_FORMAT_OPTIONS]
          }, {
            $formkit: 'select', id: 'desktop_menubar_time_mobile_preset',
            name: 'time_mobile_preset', label: '手机端时间格式', value: 'time-only', if: '$get(desktop_menubar_time_enabled).value === true', options: [...TIME_FORMAT_OPTIONS]
          }, {
            $formkit: 'toggle', id: 'desktop_menubar_time_hour_cycle',
            name: 'time_hour_cycle', label: '小时制', value: 12, if: '$get(desktop_menubar_time_enabled).value === true', options: [{ label: '12 小时', value: 12 }, { label: '24 小时', value: 24 }]
          }, {
            $el: 'details',
            attrs: { class: 'sky-settings-details' }, children: [{ $el: 'summary', children: '高级：二级下拉菜单底色与自定义工具栏图标' }, {
              $formkit: 'text', id: 'desktop_menubar_dropdown_light_bg', name: 'dropdown_light_bg',
              label: '二级菜单浅色背景（rgba / rgb / hex）', value: DEFAULT_DROPDOWN_LIGHT_BG
            }, {
              $formkit: 'text', id: 'desktop_menubar_dropdown_dark_bg', name: 'dropdown_dark_bg', label: '二级菜单深色背景（rgba / rgb / hex）',
              value: DEFAULT_DROPDOWN_DARK_BG
            }, {
              $formkit: 'group', id: 'desktop_menubar_icons_group', name: 'icons', label: '自定义工具栏图标', value: { mobile_menu: '', search: '', auth: '', theme_light: '', theme_dark: '' }, children: [
                { $formkit: 'iconify', id: 'desktop_menubar_icon_mobile_menu', name: 'mobile_menu', label: '菜单按钮', format: 'svg', value: '' },
                { $formkit: 'iconify', id: 'desktop_menubar_icon_search', name: 'search', label: '搜索按钮', format: 'svg', value: '' },
                { $formkit: 'iconify', id: 'desktop_menubar_icon_auth', name: 'auth', label: '登录按钮', format: 'svg', value: '' },
                { $formkit: 'iconify', id: 'desktop_menubar_icon_theme_light', name: 'theme_light', label: '浅色模式', format: 'svg', value: '' },
                { $formkit: 'iconify', id: 'desktop_menubar_icon_theme_dark', name: 'theme_dark', label: '深色模式', format: 'svg', value: '' }
              ]
            }]
          }]
        }]
      }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID, segmentValue: 'dock',
        sectionLabel: '桌面与壳层 · Dock 程序坞', children: [{
          $formkit: 'group', id: 'desktop_dock_group', name: 'dock', label: 'Dock 外观与无重排弹簧交互', value: {
            settings_enabled: true, show_labels: true, magnification: true, icon_size: 48,
            icon_gap: 4, dock_padding: 6, magnification_scale: 1.4, glass_blur: 60, glass_opacity: 28
          }, children: [{ $formkit: 'switch', id: 'desktop_dock_settings_enabled', name: 'settings_enabled', label: '显示系统设置入口', value: true }, {
            $formkit: 'switch', id: 'desktop_dock_show_labels', name: 'show_labels', label: '悬停显示名称提示胶囊', value: true
          }, { $formkit: 'switch', id: 'desktop_dock_magnification', name: 'magnification', label: '启用高斯邻域放大效果', value: true },
          { $formkit: 'range', id: 'desktop_dock_magnification_scale', name: 'magnification_scale', label: '放大倍率（1.0–2.0x）', if: '$get(desktop_dock_magnification).value === true', value: 1.4, min: 1, max: 2, step: 0.1 }, {
            $formkit: 'range', id: 'desktop_dock_icon_size', name: 'icon_size', label: '图标基础尺寸（36–64 px）', value: 48, min: 36, max: 64, step: 2
          }, {
            $formkit: 'range', id: 'desktop_dock_icon_gap', name: 'icon_gap',
            label: '图标间距（2–12 px）', value: 4, min: 2, max: 12, step: 1
          }, { $formkit: 'range', id: 'desktop_dock_padding', name: 'dock_padding', label: '托盘内边距（4–16 px）', value: 6, min: 4, max: 16, step: 1 }, {
            $formkit: 'range',
            id: 'desktop_dock_glass_blur', name: 'glass_blur', label: '玻璃模糊半径（20–100 px）', value: 60, min: 20, max: 100, step: 5
          }, {
            $formkit: 'range', id: 'desktop_dock_glass_opacity', name: 'glass_opacity', label: '玻璃底色浓度（10–80%）',
            value: 28, min: 10, max: 80, step: 2
          }]
        }]
      }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID, segmentValue: 'notification_center', sectionLabel: '桌面与壳层 · 通知中心', children: [{
          $formkit: 'group',
          id: 'desktop_notification_center_group', name: 'notification_center', label: '右侧通知中心抽屉', value: { title: '通知中心', guest_title: '小组件', default_open: false }, children: [{
            $formkit: 'text', id: 'desktop_notification_center_title',
            name: 'title', label: '登录态标题', value: '通知中心'
          }, { $formkit: 'text', id: 'desktop_notification_center_guest_title', name: 'guest_title', label: '访客态标题', value: '小组件' }, {
            $formkit: 'switch',
            id: 'desktop_notification_center_default_open', name: 'default_open', label: '首次进入桌面时默认展开', value: false
          }]
        }]
      })
    ];
  }
};
