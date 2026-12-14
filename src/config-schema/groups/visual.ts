import { WALLPAPER_PRESET_OPTIONS } from '../wallpaper-presets.ts';
import type { ConfigGroupDefinition } from '../types.ts';
import { VISUAL_FIELDS, WALLPAPER_IMAGE_ACCEPTS } from '../fields.ts';
import { buildGroupHeaderNodes, settingDetails, wrapSegmentSection } from '../formkit-helpers.ts';
export { VISUAL_FIELDS };
const SEGMENTS_ID = 'sky_visual_section';
const SEGMENTS = Object.freeze([{ label: '主题', value: 'theme' }, { label: '玻璃', value: 'glass' }, { label: '墙纸', value: 'wallpaper' },
{ label: '排版', value: 'typography' }]);
const PALETTE_PRESET_OPTIONS = Object.freeze([{ label: '海蓝', value: 'blue', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/sea-blue.svg' },
{ label: '紫藤', value: 'purple', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/wisteria.svg' }, { label: '玫粉', value: 'pink', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/rose-pink.svg' },
{ label: '樱红', value: 'red', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/cherry-red.svg' }, { label: '琥珀', value: 'orange', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/amber-orange.svg' },
{ label: '麦黄', value: 'yellow', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/wheat-yellow.svg' }, { label: '森绿', value: 'green', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/forest-green.svg' },
{ label: '石墨', value: 'graphite', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/graphite-gray.svg' }]);
export const visualGroup: ConfigGroupDefinition = {
  key: 'visual', label: '外观', segmentsId: SEGMENTS_ID,
  segments: SEGMENTS, fields: VISUAL_FIELDS, buildFormSchema() {
    return [...buildGroupHeaderNodes({ segmentsId: SEGMENTS_ID, label: '外观分区', defaultValue: 'theme', segments: SEGMENTS }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID,
      segmentValue: 'theme', sectionLabel: '外观 · 主题', children: [{
        $formkit: 'toggle', id: 'visual_color_scheme', 'outer-class': 'sky-host-visual_color_scheme', name: 'color_scheme', label: '外观模式', value: 'system', options: [{ label: '自动', value: 'system' },
        { label: '浅色', value: 'light' }, { label: '深色', value: 'dark' }]
      }, { $formkit: 'switch', id: 'visual_enable_frontend_setting', name: 'enable_frontend_setting', label: '访客切换外观', value: true }, {
        $formkit: 'group', id: 'visual_palette_group', name: 'palette', label: '配色', value: {
          mode: 'preset', preset: 'blue', accent_color: '#2E5FBD', selection_color: '#244D9B', folder_color1: '#4A90E2',
          folder_color2: '#64B5F6', folder_color3: '#90CAF9'
        }, children: [{
          $formkit: 'toggle', id: 'visual_palette_mode', name: 'mode', label: '配色模式', value: 'preset', options: [{ label: '内置', value: 'preset' },
          { label: '自定义', value: 'custom' }]
        }, {
          $formkit: 'toggle', id: 'visual_palette_preset', name: 'preset', label: '内置配色', 'render-type': 'image', size: 64, gap: 6, value: 'blue',
          if: "$get(visual_palette_mode).value === 'preset'", options: [...PALETTE_PRESET_OPTIONS]
        }, {
          $formkit: 'color', id: 'visual_palette_accent_color', name: 'accent_color', label: '全局强调色', value: '#2E5FBD',
          if: "$get(visual_palette_mode).value === 'custom'"
        }, {
          $formkit: 'color', id: 'visual_palette_selection_color', name: 'selection_color', label: '选中态颜色', value: '#244D9B', if: "$get(visual_palette_mode).value === 'custom'"
        }, { $formkit: 'color', id: 'visual_palette_folder_color1', name: 'folder_color1', label: '文件夹主色调', value: '#4A90E2', if: "$get(visual_palette_mode).value === 'custom'" }, {
          $formkit: 'color',
          id: 'visual_palette_folder_color2', name: 'folder_color2', label: '文件夹阴影层', value: '#64B5F6', if: "$get(visual_palette_mode).value === 'custom'"
        }, {
          $formkit: 'color', id: 'visual_palette_folder_color3',
          name: 'folder_color3', label: '文件夹亮部层', value: '#90CAF9', if: "$get(visual_palette_mode).value === 'custom'"
        }]
      }]
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'glass',
      sectionLabel: '外观 · 玻璃', children: [{
        $formkit: 'range',
        id: 'visual_glass_clarity', name: 'glass_clarity', label: '玻璃强度', value: 50, min: 0, max: 100, step: 1
      }, settingDetails('着色与折射', [{
        $formkit: 'range',
        id: 'visual_glass_tint_light', name: 'glass_tint_light', label: '浅色着色', value: 1, min: 0, max: 1.5, step: 0.05
      }, {
        $formkit: 'range',
        id: 'visual_glass_tint_dark', name: 'glass_tint_dark', label: '深色着色', value: 1, min: 0, max: 1.5, step: 0.05
      }, {
        $formkit: 'switch',
        id: 'visual_glass_edge_refraction', name: 'glass_edge_refraction', label: '边缘微折射', value: true
      }])]
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'wallpaper', sectionLabel: '外观 · 墙纸', children: [{
        $el: 'div', attrs: { 'data-sky-wallpaper-preview': '' }
      }, {
        $formkit: 'group', id: 'visual_background_group', name: 'background', 'outer-class': 'sky-flat-group', value: {
          mode: 'preset', preset: 'tahoe-dawn', flow: true,
          image_url: '', solid_color: '#0f172a'
        }, children: [{
          $formkit: 'toggle', id: 'visual_background_mode', name: 'mode', label: '类型', value: 'preset', options: [{ label: '内置', value: 'preset' },
          { label: '纯色', value: 'solid' }, { label: '图片', value: 'image' }]
        }, {
          $formkit: 'switch', id: 'visual_background_flow', name: 'flow', label: '动态光影', preserve: true, value: true,
          if: "$get(visual_background_mode).value === 'preset'"
        }, {
          $formkit: 'toggle', id: 'visual_background_preset', 'outer-class': 'sky-host-visual_background_preset', preserve: true, name: 'preset', 'aria-label': '内置墙纸', 'render-type': 'image', size: 64, gap: 6, value: 'tahoe-dawn',
          if: "$get(visual_background_mode).value === 'preset'", options: WALLPAPER_PRESET_OPTIONS.map(({ value, label, render }) => ({ value, label, render }))
        }, {
          $formkit: 'attachment', id: 'visual_background_image_url', preserve: true, name: 'image_url', label: '图片', width: '12rem',
          aspectRatio: '16/9', value: '', if: "$get(visual_background_mode).value === 'image'", accepts: [...WALLPAPER_IMAGE_ACCEPTS]
        }, {
          $formkit: 'color',
          id: 'visual_background_solid_color', preserve: true, name: 'solid_color', label: '颜色', value: '#0f172a', if: "$get(visual_background_mode).value === 'solid'"
        }]
      }]
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID,
      segmentValue: 'typography', sectionLabel: '外观 · 排版', children: [{
        $formkit: 'group', id: 'visual_typography_group', name: 'typography', 'outer-class': 'sky-flat-group', value: { cjk_autospace: true, tabular_nums: true }, children: [{
          $formkit: 'switch', id: 'visual_typography_cjk_autospace', name: 'cjk_autospace', label: '中西文间距', value: true
        }, {
          $formkit: 'switch',
          id: 'visual_typography_tabular_nums', 'outer-class': 'sky-host-visual_typography_tabular_nums', name: 'tabular_nums', label: '等宽数字', value: true
        }]
      }]
    })];
  }
};
