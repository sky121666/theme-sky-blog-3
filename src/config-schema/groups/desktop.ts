import type { ConfigGroupDefinition } from '../types.ts';
import { DEFAULT_DROPDOWN_DARK_BG, DEFAULT_DROPDOWN_LIGHT_BG, DESKTOP_FIELDS, TIME_FORMAT_OPTIONS } from '../fields.ts';
import { buildGroupHeaderNodes, settingDetails, wrapSegmentSection } from '../formkit-helpers.ts';
export { DEFAULT_DROPDOWN_DARK_BG, DEFAULT_DROPDOWN_LIGHT_BG, DESKTOP_FIELDS };
const SEGMENTS_ID = 'sky_desktop_section';
const SEGMENTS = Object.freeze([{ label: '顶栏', value: 'menubar' }, { label: 'Dock', value: 'dock' },
{ label: '通知', value: 'notification_center' }]);
export const desktopGroup: ConfigGroupDefinition = {
  key: 'desktop', label: '桌面', segmentsId: SEGMENTS_ID, segments: SEGMENTS, fields: DESKTOP_FIELDS, buildFormSchema() {
    return [
      ...buildGroupHeaderNodes({ segmentsId: SEGMENTS_ID, label: '桌面分区', defaultValue: 'menubar', segments: SEGMENTS }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID, segmentValue: 'menubar', sectionLabel: '桌面 · 顶栏', children: [{
          $formkit: 'group', id: 'desktop_menubar_group', name: 'menubar', 'outer-class': 'sky-flat-group', value: {
            search_enabled: true, auth_enabled: true, mobile_menu_enabled: true, login_label: '登录', time_enabled: true,
            time_desktop_preset: 'month-day-weekday-time', time_mobile_preset: 'time-only', time_hour_cycle: 12, icons: { mobile_menu: '', search: '', auth: '', theme_light: '', theme_dark: '' },
            dropdown_light_bg: DEFAULT_DROPDOWN_LIGHT_BG, dropdown_dark_bg: DEFAULT_DROPDOWN_DARK_BG
          }, children: [{
            $formkit: 'switch', id: 'desktop_menubar_search_enabled', name: 'search_enabled',
            label: '显示搜索', help: '⌘K / Ctrl+K', value: true
          }, { $formkit: 'switch', id: 'desktop_menubar_auth_enabled', name: 'auth_enabled', label: '登录入口', value: true }, {
            $formkit: 'text', id: 'desktop_menubar_login_label',
            name: 'login_label', label: '登录文案', preserve: true, if: '$get(desktop_menubar_auth_enabled).value === true', value: '登录'
          }, {
            $formkit: 'switch', id: 'desktop_menubar_mobile_menu_enabled', name: 'mobile_menu_enabled', label: '手机端菜单',
            value: true
          }, { $formkit: 'switch', id: 'desktop_menubar_time_enabled', 'outer-class': 'sky-host-desktop_menubar_time_enabled', name: 'time_enabled', label: '显示时间', value: true }, {
            $formkit: 'select', id: 'desktop_menubar_time_desktop_preset', name: 'time_desktop_preset',
            label: '桌面时间格式', value: 'month-day-weekday-time', preserve: true, if: '$get(desktop_menubar_time_enabled).value === true', options: [...TIME_FORMAT_OPTIONS]
          }, {
            $formkit: 'select', id: 'desktop_menubar_time_mobile_preset',
            name: 'time_mobile_preset', label: '手机时间格式', value: 'time-only', preserve: true, if: '$get(desktop_menubar_time_enabled).value === true', options: [...TIME_FORMAT_OPTIONS]
          }, {
            $formkit: 'toggle', id: 'desktop_menubar_time_hour_cycle',
            name: 'time_hour_cycle', label: '小时制', value: 12, preserve: true, if: '$get(desktop_menubar_time_enabled).value === true', options: [{ label: '12 小时', value: 12 }, { label: '24 小时', value: 24 }]
          }, settingDetails('菜单栏图标', [{
            $formkit: 'group', id: 'desktop_menubar_icons_group', name: 'icons', 'outer-class': 'sky-flat-group', value: { mobile_menu: '', search: '', auth: '', theme_light: '', theme_dark: '' }, children: [
              { $formkit: 'iconify', id: 'desktop_menubar_icon_mobile_menu', name: 'mobile_menu', label: '菜单按钮', format: 'svg', value: '' },
              { $formkit: 'iconify', id: 'desktop_menubar_icon_search', name: 'search', label: '搜索按钮', format: 'svg', value: '' },
              { $formkit: 'iconify', id: 'desktop_menubar_icon_auth', name: 'auth', label: '登录按钮', format: 'svg', value: '' },
              { $formkit: 'iconify', id: 'desktop_menubar_icon_theme_light', name: 'theme_light', label: '浅色模式', format: 'svg', value: '' },
              { $formkit: 'iconify', id: 'desktop_menubar_icon_theme_dark', name: 'theme_dark', label: '深色模式', format: 'svg', value: '' }
            ]
          }]), settingDetails('菜单背景', [{
            $formkit: 'text', id: 'desktop_menubar_dropdown_light_bg', name: 'dropdown_light_bg',
            label: '浅色下拉底色', value: DEFAULT_DROPDOWN_LIGHT_BG
          }, {
            $formkit: 'text', id: 'desktop_menubar_dropdown_dark_bg', name: 'dropdown_dark_bg', label: '深色下拉底色',
            value: DEFAULT_DROPDOWN_DARK_BG
          }])]
        }]
      }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID, segmentValue: 'dock',
        sectionLabel: '桌面 · Dock', children: [{
          $formkit: 'group', id: 'desktop_dock_group', name: 'dock', 'outer-class': 'sky-flat-group', value: {
            settings_enabled: true, show_labels: true, magnification: true, icon_size: 48,
            icon_gap: 4, dock_padding: 6, magnification_scale: 1.4, glass_blur: 60, glass_opacity: 28
          }, children: [{
            $formkit: 'switch', id: 'desktop_dock_settings_enabled', 'outer-class': 'sky-host-desktop_dock_settings_enabled', name: 'settings_enabled', label: '系统设置入口', value: true
          }, {
            $formkit: 'range', id: 'desktop_dock_icon_size', name: 'icon_size', label: '图标大小', value: 48, min: 36, max: 64, step: 2
          }, {
            $formkit: 'switch', id: 'desktop_dock_magnification', name: 'magnification', label: '图标放大', value: true
          }, {
            $formkit: 'range', id: 'desktop_dock_magnification_scale', name: 'magnification_scale', label: '放大倍率',
            if: '$get(desktop_dock_magnification).value === true', preserve: true, value: 1.4, min: 1, max: 2, step: 0.1
          }, {
            $formkit: 'switch', id: 'desktop_dock_show_labels', name: 'show_labels', label: '显示图标名称', value: true
          }, settingDetails('间距与背景', [{
            $formkit: 'range', id: 'desktop_dock_icon_gap', name: 'icon_gap', label: '图标间距', value: 4, min: 2, max: 12, step: 1
          }, {
            $formkit: 'range', id: 'desktop_dock_padding', name: 'dock_padding', label: '面板内边距', value: 6, min: 4, max: 16, step: 1
          }, {
            $formkit: 'range', id: 'desktop_dock_glass_blur', name: 'glass_blur', label: '背景模糊', value: 60, min: 20, max: 100, step: 5
          }, {
            $formkit: 'range', id: 'desktop_dock_glass_opacity', name: 'glass_opacity', label: '背景不透明度', value: 28, min: 10, max: 80, step: 2
          }])]
        }]
      }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID, segmentValue: 'notification_center', sectionLabel: '桌面 · 通知', children: [{
          $formkit: 'group',
          id: 'desktop_notification_center_group', name: 'notification_center', 'outer-class': 'sky-flat-group', value: { title: '通知中心', guest_title: '小组件', default_open: false }, children: [{
            $formkit: 'text', id: 'desktop_notification_center_title',
            name: 'title', label: '登录后名称', value: '通知中心'
          }, { $formkit: 'text', id: 'desktop_notification_center_guest_title', name: 'guest_title', label: '访客名称', value: '小组件' }, {
            $formkit: 'switch',
            id: 'desktop_notification_center_default_open', name: 'default_open', label: '默认展开', value: false
          }]
        }]
      })
    ];
  }
};
