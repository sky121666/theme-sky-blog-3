import type { ConfigGroupDefinition } from '../types.ts';
import { GENERAL_FIELDS, STANDARD_IMAGE_ACCEPTS } from '../fields.ts';
import { buildGroupHeaderNodes, wrapSegmentSection } from '../formkit-helpers.ts';
export { GENERAL_FIELDS };
const SEGMENTS_ID = 'sky_general_section';
const SEGMENTS = Object.freeze([{ label: '品牌标识', value: 'brand' }, { label: '菜单来源', value: 'menus' }, { label: '开机与启动', value: 'startup' },
{ label: '开发与调试', value: 'developer' }]);
export const generalGroup: ConfigGroupDefinition = {
  key: 'general', label: '基础与导航', segmentsId: SEGMENTS_ID, segments: SEGMENTS, fields: GENERAL_FIELDS, buildFormSchema() {
    return [
      ...buildGroupHeaderNodes({ segmentsId: SEGMENTS_ID, label: '基础与导航分区', defaultValue: 'brand', segments: SEGMENTS }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID, segmentValue: 'brand', sectionLabel: '基础与导航 · 品牌标识', children: [{
          $formkit: 'group', id: 'general_logo_group', name: 'logo', label: '品牌标识', value: { icon: '', title: '' }, children: [{
            $formkit: 'iconify', id: 'general_logo_icon', name: 'icon', label: '应用图标', help: '左上角菜单栏品牌图标，留空显示默认苹果风格图标。',
            format: 'svg', value: ''
          }, { $formkit: 'text', id: 'general_logo_title', name: 'title', label: '应用名称', help: '留空时默认使用站点标题。', value: '' }]
        }]
      }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID, segmentValue: 'menus',
        sectionLabel: '基础与导航 · 菜单来源', children: [{
          $formkit: 'group', id: 'general_navigation_group', name: 'navigation', label: '导航菜单来源', value: { header_menu_name: '', dock_menu_name: '' }, children: [{
            $formkit: 'menuRadio',
            id: 'general_navigation_header_menu_name', name: 'header_menu_name', label: 'Header 顶栏菜单', help: '支持一级与二级级联菜单。留空默认使用 primary。', value: ''
          }, {
            $formkit: 'menuRadio', id: 'general_navigation_dock_menu_name',
            name: 'dock_menu_name', label: 'Dock 快捷入口菜单', help: '读取一级菜单项作为底部程序坞图标。留空默认使用 primary。', value: ''
          }]
        }]
      }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID, segmentValue: 'startup', sectionLabel: '基础与导航 · 开机与启动', children: [
          {
            $formkit: 'group', id: 'general_startup_group', name: 'startup', label: '首屏加载与开机动画', value: { mode: 'direct', frequency: 'tab_once', logo_mode: 'apple', logo_url: '' }, children: [{
              $formkit: 'toggle',
              id: 'general_startup_mode', name: 'mode', label: '启动方式', value: 'direct', help: '普通显示直接呈现页面；开机启动在首次完整访问时播放过渡。', options: [{ label: '普通显示', value: 'direct' }, { label: '开机启动', value: 'boot' }]
            }, {
              $formkit: 'select',
              id: 'general_startup_frequency', name: 'frequency', label: '播放频率', value: 'tab_once', if: "$get(general_startup_mode).value === 'boot'", options: [
                { label: '每个标签页首次', value: 'tab_once', description: '同一浏览器标签页仅播放一次', icon: 'lucide:app-window' }, { label: '首次及每次主动刷新', value: 'every_reload', description: '每次浏览器完整刷新时重播', icon: 'lucide:rotate-cw' }
              ]
            }, {
              $formkit: 'select', id: 'general_startup_logo_mode', name: 'logo_mode', label: '启动标识', value: 'apple', if: "$get(general_startup_mode).value === 'boot'", options: [
                { label: '苹果标识', value: 'apple', description: '经典 macOS 启动标志', icon: 'lucide:apple' }, { label: '站点标识', value: 'site', description: '自动读取站点 Logo', icon: 'lucide:globe' },
                { label: '自定义图片', value: 'custom', description: '使用单独上传的启动徽标', icon: 'lucide:image' }
              ]
            }, {
              $formkit: 'attachment', id: 'general_startup_logo_url', name: 'logo_url', label: '自定义启动图片', value: '',
              if: "$get(general_startup_mode).value === 'boot' && $get(general_startup_logo_mode).value === 'custom'", accepts: [...STANDARD_IMAGE_ACCEPTS]
            }]
          }
        ]
      }), wrapSegmentSection({
        segmentsId: SEGMENTS_ID,
        segmentValue: 'developer', sectionLabel: '基础与导航 · 开发与调试', children: [{
          $formkit: 'group', id: 'general_developer_group', name: 'developer', label: '开发者与动效调参', value: { debug_mode: false }, children: [{
            $formkit: 'switch',
            id: 'general_developer_debug_mode', name: 'debug_mode', label: '调试模式与实时动效调参面板', help: '开启后输出导航与桌面生命周期日志，并可通过 Alt+Shift+M 唤起实时弹簧与液态玻璃调参面板。', value: false
          }]
        }]
      })
    ];
  }
};
