import type { ConfigGroupDefinition } from '../types.ts';
import { GENERAL_FIELDS, STANDARD_IMAGE_ACCEPTS } from '../fields.ts';
import { buildGroupHeaderNodes, wrapSegmentSection } from '../formkit-helpers.ts';
export { GENERAL_FIELDS };
const SEGMENTS_ID = 'sky_general_section';
const SEGMENTS = Object.freeze([{ label: '品牌', value: 'brand' }, { label: '菜单', value: 'menus' }, { label: '启动', value: 'startup' },
{ label: '高级', value: 'developer' }]);
export const generalGroup: ConfigGroupDefinition = {
  key: 'general', label: '基础', segmentsId: SEGMENTS_ID, segments: SEGMENTS, fields: GENERAL_FIELDS, buildFormSchema() {
    return [
      ...buildGroupHeaderNodes({ segmentsId: SEGMENTS_ID, label: '基础分区', defaultValue: 'brand', segments: SEGMENTS }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID, segmentValue: 'brand', sectionLabel: '基础 · 品牌', children: [{
          $formkit: 'group', id: 'general_logo_group', name: 'logo', 'outer-class': 'sky-flat-group', value: { icon: '', title: '' }, children: [{
            $formkit: 'iconify', id: 'general_logo_icon', name: 'icon', label: '应用图标', placeholder: '默认图标', format: 'svg', value: ''
          }, { $formkit: 'text', id: 'general_logo_title', name: 'title', label: '应用名称', placeholder: '站点标题', value: '' }]
        }]
      }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID, segmentValue: 'menus',
        sectionLabel: '基础 · 菜单', children: [{
          $formkit: 'group', id: 'general_navigation_group', name: 'navigation', 'outer-class': 'sky-flat-group', value: { header_menu_name: '', dock_menu_name: '' }, children: [{
            $formkit: 'menuRadio',
            id: 'general_navigation_header_menu_name', name: 'header_menu_name', label: '顶栏菜单', help: '支持二级菜单', value: ''
          }, {
            $formkit: 'menuRadio', id: 'general_navigation_dock_menu_name',
            name: 'dock_menu_name', label: 'Dock 菜单', help: '仅读取一级菜单', value: ''
          }]
        }]
      }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID, segmentValue: 'startup', sectionLabel: '基础 · 启动', children: [
          {
            $formkit: 'group', id: 'general_startup_group', name: 'startup', 'outer-class': 'sky-flat-group', value: { mode: 'direct', frequency: 'tab_once', logo_mode: 'apple', logo_url: '' }, children: [{
              $formkit: 'toggle',
              id: 'general_startup_mode', 'outer-class': 'sky-host-general_startup_mode', name: 'mode', label: '启动方式', value: 'direct', options: [{ label: '普通显示', value: 'direct' }, { label: '开机启动', value: 'boot' }]
            }, {
              $formkit: 'select',
              id: 'general_startup_frequency', name: 'frequency', label: '播放频率', value: 'tab_once', if: "$get(general_startup_mode).value === 'boot'", options: [
                { label: '标签页首次', value: 'tab_once', icon: 'lucide:app-window' }, { label: '每次刷新', value: 'every_reload', icon: 'lucide:rotate-cw' }
              ]
            }, {
              $formkit: 'select', id: 'general_startup_logo_mode', name: 'logo_mode', label: '启动标识', value: 'apple', if: "$get(general_startup_mode).value === 'boot'", options: [
                { label: '苹果标识', value: 'apple', icon: 'lucide:apple' }, { label: '站点标识', value: 'site', icon: 'lucide:globe' },
                { label: '自定义图片', value: 'custom', icon: 'lucide:image' }
              ]
            }, {
              $formkit: 'attachment', id: 'general_startup_logo_url', name: 'logo_url', label: '自定义图片', value: '',
              if: "$get(general_startup_mode).value === 'boot' && $get(general_startup_logo_mode).value === 'custom'", accepts: [...STANDARD_IMAGE_ACCEPTS]
            }]
          }
        ]
      }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID,
        segmentValue: 'developer', sectionLabel: '基础 · 高级', children: [{
          $formkit: 'group', id: 'general_developer_group', name: 'developer', 'outer-class': 'sky-flat-group', value: { debug_mode: false }, children: [{
            $formkit: 'switch',
            id: 'general_developer_debug_mode', name: 'debug_mode', label: '调试模式', help: 'Alt+Shift+M', value: false
          }]
        }]
      })
    ];
  }
};
