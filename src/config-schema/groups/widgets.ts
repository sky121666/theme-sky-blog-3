import type { ConfigGroupDefinition } from '../types.ts';
import { EMPTY_ACTIVE_WIDGET_SOURCES } from '../sanitize.ts';
import { STANDARD_IMAGE_ACCEPTS, WIDGETS_FIELDS } from '../fields.ts';
import { buildGroupHeaderNodes, wrapSegmentSection } from '../formkit-helpers.ts';
export { WIDGETS_FIELDS };
const SEGMENTS_ID = 'sky_widgets_section';
const SEGMENTS = Object.freeze([{ label: '行为与天气', value: 'behavior' }, { label: '桌面图标', value: 'desktop_icons' }, { label: '布局同步', value: 'layout_sync' }
]);
export const widgetsGroup: ConfigGroupDefinition = {
  key: 'widgets', label: '桌面图标与小组件', segmentsId: SEGMENTS_ID, segments: SEGMENTS, fields: WIDGETS_FIELDS, buildFormSchema() {
    return [...buildGroupHeaderNodes({
      segmentsId: SEGMENTS_ID, label: '桌面图标与小组件分区', defaultValue: 'behavior', segments: SEGMENTS
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'behavior', sectionLabel: '桌面图标与小组件 · 小组件行为与天气', children: [{
        $formkit: 'group', id: 'widgets_behavior_group', name: 'behavior', label: '显示与编辑', value: { enabled: true, hide_on_mobile: false, edit_enabled: true, fallback_cover: '' }, children: [{
          $formkit: 'switch',
          id: 'widgets_behavior_enabled', name: 'enabled', label: '启用小组件', help: '切页时不重新加载', value: true
        }, {
          $formkit: 'switch', id: 'widgets_behavior_hide_on_mobile', name: 'hide_on_mobile', label: '手机端隐藏',
          value: false
        }, { $formkit: 'switch', id: 'widgets_behavior_edit_enabled', name: 'edit_enabled', label: '管理员拖拽编辑', value: true }, {
          $formkit: 'attachment', id: 'widgets_behavior_fallback_cover', name: 'fallback_cover',
          label: '回退封面', width: '12rem', aspectRatio: '16/9', value: '', accepts: [...STANDARD_IMAGE_ACCEPTS]
        }]
      }, {
        $formkit: 'group', id: 'widgets_weather_group', name: 'weather', label: '天气', value: {
          city_name: '北京',
          refresh_minutes: 30
        }, children: [{ $formkit: 'text', id: 'widgets_weather_city_name', name: 'city_name', label: '默认城市', help: '如：北京、杭州', value: '北京' }, {
          $formkit: 'range', id: 'widgets_weather_refresh_minutes',
          name: 'refresh_minutes', label: '刷新间隔', value: 30, min: 10, max: 180, step: 1
        }]
      }]
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'desktop_icons', sectionLabel: '桌面图标与小组件 · 桌面图标与挂载内容',
      children: [{
        $formkit: 'group', id: 'widgets_icons_group', name: 'icons', label: '桌面挂载图标与集合', value: { custom_icons: [], categories: [], tags: [], posts: [], single_pages: [] }, children: [{
          $el: 'div',
          attrs: { 'data-sky-settings-array': 'widgets_icons_custom' }, children: [{
            $formkit: 'array', id: 'widgets_icons_custom', name: 'custom_icons', label: '自定义图标', addLabel: '添加图标',
            help: '支持预设、Iconify 或图片', value: [], itemLabels: [{ type: 'text', label: '$value.name' }], children: [{
              $formkit: 'text', id: 'widgets_icons_custom_name', name: 'name', label: '显示名称',
              validation: 'required'
            }, {
              $formkit: 'text', id: 'widgets_icons_custom_href', name: 'href',
              label: '跳转地址', help: '如 /about 或 https://',
              validation: 'required'
            }, {
              $formkit: 'select', id: 'widgets_icons_custom_icon_mode', name: 'icon_mode', label: '图标来源', value: 'preset', options: [
                { label: '原生预设', value: 'preset', icon: 'lucide:folder' }, { label: 'Iconify 图标', value: 'iconify', icon: 'lucide:sparkles' },
                { label: '自定义图片', value: 'image', icon: 'lucide:image' }
              ]
            }, {
              $formkit: 'select', id: 'widgets_icons_custom_type', name: 'type', label: '预设样式', value: 'folder',
              if: "$get(widgets_icons_custom_icon_mode).value === 'preset'", options: [{ label: '文件夹', value: 'folder', icon: 'lucide:folder' }, { label: '文稿', value: 'document', icon: 'lucide:file-text' },
              { label: '链接', value: 'link', icon: 'lucide:globe' }]
            }, {
              $formkit: 'iconify', id: 'widgets_icons_custom_iconify', name: 'iconify', label: 'Iconify 图标', format: 'svg', value: '',
              if: "$get(widgets_icons_custom_icon_mode).value === 'iconify'"
            }, {
              $formkit: 'color', id: 'widgets_icons_custom_bg_color', name: 'bg_color', label: '图标底板色', value: '#3B82F6',
              if: "$get(widgets_icons_custom_icon_mode).value === 'iconify'"
            }, {
              $formkit: 'attachment', id: 'widgets_icons_custom_image_url', name: 'image_url', label: '图标图片', value: '',
              if: "$get(widgets_icons_custom_icon_mode).value === 'image'", accepts: [...STANDARD_IMAGE_ACCEPTS, 'image/svg+xml']
            }, {
              $formkit: 'switch', id: 'widgets_icons_custom_external', name: 'external', label: '新标签页打开',
              value: false
            }]
          }]
        }, { $formkit: 'categorySelect', id: 'widgets_icons_categories', name: 'categories', label: '桌面分类', multiple: true, value: [] }, {
          $formkit: 'tagSelect', id: 'widgets_icons_tags',
          name: 'tags', label: '桌面标签', multiple: true, value: []
        }, { $formkit: 'postSelect', id: 'widgets_icons_posts', name: 'posts', label: '桌面文章', multiple: true, value: [] }, {
          $formkit: 'singlePageSelect',
          id: 'widgets_icons_single_pages', name: 'single_pages', label: '桌面单页', multiple: true, value: []
        }]
      }]
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'layout_sync',
      sectionLabel: '桌面图标与小组件 · 布局同步', children: [{
        $formkit: 'code',
        id: 'widgets_layout_json', name: 'layout_json', label: '默认布局 JSON', help: '由前台编辑器自动保存同步', language: 'json', height: '200px', value: ''
      }, {
        $formkit: 'group', id: 'widgets_active_sources_group', name: 'active_sources', label: '活跃源索引',
        value: { ...EMPTY_ACTIVE_WIDGET_SOURCES }, children: Object.keys(EMPTY_ACTIVE_WIDGET_SOURCES).map((flagKey) => ({
          $formkit: 'hidden',
          id: `widgets_active_sources_${flagKey}`,
          name: flagKey, value: false
        }))
      }]
    })];
  }
};
