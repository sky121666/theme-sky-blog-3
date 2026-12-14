import type { ConfigGroupDefinition } from '../types.ts';
import { EMPTY_ACTIVE_WIDGET_SOURCES } from '../sanitize.ts';
import { ICON_ARRANGE_DIRECTION_FIELD, STANDARD_IMAGE_ACCEPTS, WIDGETS_FIELDS } from '../fields.ts';
import { buildGroupHeaderNodes, settingDetails, wrapSegmentSection } from '../formkit-helpers.ts';
export { WIDGETS_FIELDS };
const SEGMENTS_ID = 'sky_widgets_section';
const SEGMENTS = Object.freeze([{ label: '行为', value: 'behavior' }, { label: '图标', value: 'desktop_icons' }, { label: '布局', value: 'layout_sync' }
]);
const ICON_ARRANGE_PREVIEW_CSS = `
.sky-icon-arrange {
  --arrange-surface: #fff;
  --arrange-border: #cbd5e1;
  --arrange-text: #334155;
  --arrange-accent: #2563eb;
  --arrange-wall: linear-gradient(145deg, #dbeafe, #eef2f7);
  --arrange-edge: rgb(15 23 42 / .12);
}
.sky-icon-arrange > .formkit-fieldset {
  min-width: 0;
  padding: 0;
  border: 0;
}
.sky-icon-arrange .formkit-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr));
  gap: 8px;
  max-width: 21rem;
  margin: 8px 0 6px;
}
.sky-icon-arrange .formkit-wrapper {
  position: relative;
  display: grid;
  grid-template-columns: 58px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 7px 9px;
  border: 1px solid var(--arrange-border);
  border-radius: 9px;
  background: var(--arrange-surface);
  color: var(--arrange-text);
  cursor: pointer;
}
.sky-icon-arrange .formkit-wrapper > .formkit-label {
  color: inherit;
  font-weight: inherit;
}
.sky-icon-arrange .formkit-wrapper > .formkit-inner {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.sky-icon-arrange .formkit-wrapper::before {
  --outer-icon-x: 7px;
  --inner-icon-x: 17px;
  content: '';
  width: 58px;
  height: 36px;
  border-radius: 5px;
  box-shadow: inset 0 0 0 1px var(--arrange-edge);
  background:
    linear-gradient(#60a5fa, #3b82f6) var(--outer-icon-x) 7px / 7px 7px no-repeat,
    linear-gradient(#6ee7b7, #10b981) var(--outer-icon-x) 17px / 7px 7px no-repeat,
    linear-gradient(#fcd34d, #f59e0b) var(--inner-icon-x) 7px / 7px 7px no-repeat,
    linear-gradient(#c4b5fd, #8b5cf6) var(--inner-icon-x) 17px / 7px 7px no-repeat,
    var(--arrange-wall);
}
.sky-icon-arrange .formkit-wrapper:has(input[value='right'])::before {
  --outer-icon-x: calc(100% - 7px);
  --inner-icon-x: calc(100% - 17px);
}
.sky-icon-arrange .formkit-wrapper:has(input:checked) {
  border-color: var(--arrange-accent);
  background: color-mix(in srgb, var(--arrange-surface), var(--arrange-accent) 9%);
  font-weight: 600;
}
.sky-icon-arrange .formkit-wrapper:has(input:focus-visible) {
  outline: 2px solid var(--arrange-accent);
  outline-offset: 2px;
}
.sky-icon-arrange .formkit-wrapper:has(input:disabled) {
  cursor: default;
  opacity: .6;
}
:is(.dark, [data-theme='dark']) .sky-icon-arrange {
  --arrange-surface: #182539;
  --arrange-border: #475569;
  --arrange-text: #e2e8f0;
  --arrange-accent: #93c5fd;
  --arrange-wall: linear-gradient(145deg, #233e61, #0f172a);
  --arrange-edge: rgb(148 163 184 / .3);
}
`.trim();

export const widgetsGroup: ConfigGroupDefinition = {
  key: 'widgets', label: '小组件', segmentsId: SEGMENTS_ID, segments: SEGMENTS, fields: WIDGETS_FIELDS, buildFormSchema() {
    return [...buildGroupHeaderNodes({
      segmentsId: SEGMENTS_ID, label: '小组件分区', defaultValue: 'behavior', segments: SEGMENTS
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'behavior', sectionLabel: '小组件 · 行为', children: [{
        $formkit: 'group', id: 'widgets_behavior_group', name: 'behavior', 'outer-class': 'sky-flat-group', value: { enabled: true, hide_on_mobile: false, edit_enabled: true, fallback_cover: '' }, children: [{
          $formkit: 'switch',
          id: 'widgets_behavior_enabled', name: 'enabled', label: '启用桌面小组件', value: true
        }, {
          $formkit: 'switch', id: 'widgets_behavior_hide_on_mobile', name: 'hide_on_mobile', label: '手机端隐藏',
          preserve: true, if: '$get(widgets_behavior_enabled).value === true',
          value: false
        }, { $formkit: 'switch', id: 'widgets_behavior_edit_enabled', name: 'edit_enabled', label: '允许编辑布局',
          preserve: true, if: '$get(widgets_behavior_enabled).value === true', value: true }, {
          $formkit: 'attachment', id: 'widgets_behavior_fallback_cover', name: 'fallback_cover',
          label: '回退封面', width: '12rem', aspectRatio: '16/9', value: '', accepts: [...STANDARD_IMAGE_ACCEPTS]
        }]
      }, {
        $formkit: 'group', id: 'widgets_weather_group', name: 'weather', label: '天气', value: {
          city_name: '北京',
          refresh_minutes: 30
        }, children: [{ $formkit: 'text', id: 'widgets_weather_city_name', name: 'city_name', label: '默认城市', value: '北京' }, {
          $formkit: 'range', id: 'widgets_weather_refresh_minutes',
          name: 'refresh_minutes', label: '刷新间隔', value: 30, min: 10, max: 180, step: 1
        }]
      }]
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'desktop_icons', sectionLabel: '小组件 · 图标',
      children: [{ $el: 'style', attrs: { hidden: true }, children: ICON_ARRANGE_PREVIEW_CSS }, {
        $formkit: 'group', id: 'widgets_icons_group', name: 'icons', 'outer-class': 'sky-flat-group', value: {
          arrange_direction: ICON_ARRANGE_DIRECTION_FIELD.default, custom_icons: [], categories: [], tags: [], posts: [], single_pages: []
        }, children: [{
          $formkit: 'radio', id: 'widgets_icons_arrange_direction', name: 'arrange_direction', label: ICON_ARRANGE_DIRECTION_FIELD.label,
          'outer-class': 'sky-icon-arrange', help: '下次整理时生效', value: ICON_ARRANGE_DIRECTION_FIELD.default, options: ICON_ARRANGE_DIRECTION_FIELD.options
        }, {
          $el: 'div',
          attrs: { 'data-sky-settings-array': 'widgets_icons_custom' }, children: [{
            $formkit: 'array', id: 'widgets_icons_custom', name: 'custom_icons', label: '自定义图标', addLabel: '添加图标',
            value: [], itemLabels: [{ type: 'text', label: '$value.name' }], children: [{
              $formkit: 'text', id: 'widgets_icons_custom_name', name: 'name', label: '显示名称',
              validation: 'required'
            }, {
              $formkit: 'text', id: 'widgets_icons_custom_href', name: 'href',
              label: '跳转地址', placeholder: '/about', validation: 'required'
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
      sectionLabel: '小组件 · 布局', children: [{
        $el: 'p', attrs: { class: 'sky-settings-note' }, children: '默认布局请在前台桌面编辑器中调整。'
      }, settingDetails('布局数据', [{
        $formkit: 'code', id: 'widgets_layout_json', name: 'layout_json', label: '默认布局 JSON', language: 'json', height: '200px', value: ''
      }]), {
        $el: 'div', attrs: { hidden: true }, children: [{
          $formkit: 'group', id: 'widgets_active_sources_group', name: 'active_sources', 'outer-class': 'sky-flat-group',
          value: { ...EMPTY_ACTIVE_WIDGET_SOURCES }, children: Object.keys(EMPTY_ACTIVE_WIDGET_SOURCES).map((flagKey) => ({
            $formkit: 'hidden',
            id: `widgets_active_sources_${flagKey}`,
            name: flagKey, value: false
          }))
        }]
      }]
    })];
  }
};
