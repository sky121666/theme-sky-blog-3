import type { ConfigGroupDefinition } from '../types.ts';
import { VISUAL_FIELDS, WALLPAPER_IMAGE_ACCEPTS } from '../fields.ts';
import { buildGroupHeaderNodes, settingDetails, wrapSegmentSection } from '../formkit-helpers.ts';
export { VISUAL_FIELDS };
const SEGMENTS_ID = 'sky_visual_section';
const SEGMENTS = Object.freeze([{ label: '外观', value: 'theme' }, { label: '液态玻璃', value: 'glass' }, { label: '墙纸', value: 'wallpaper' },
{ label: '字体排版', value: 'typography' }]);
const PALETTE_PRESET_OPTIONS = Object.freeze([{ label: '海蓝', value: 'blue', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/sea-blue.svg' },
{ label: '紫藤', value: 'purple', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/wisteria.svg' }, { label: '玫粉', value: 'pink', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/rose-pink.svg' },
{ label: '樱红', value: 'red', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/cherry-red.svg' }, { label: '琥珀', value: 'orange', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/amber-orange.svg' },
{ label: '麦黄', value: 'yellow', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/wheat-yellow.svg' }, { label: '森绿', value: 'green', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/forest-green.svg' },
{ label: '石墨', value: 'graphite', render: '/themes/theme-sky-blog-3/assets/images/color-schemes/graphite-gray.svg' }]);
const WALLPAPER_PRESET_OPTIONS = Object.freeze([
  { label: '晨雾', value: 'tahoe-dawn', render: '/themes/theme-sky-blog-3/assets/images/wallpaper-presets/tahoe-dawn.svg' },
  { label: '湖蓝', value: 'tahoe-blue', render: '/themes/theme-sky-blog-3/assets/images/wallpaper-presets/tahoe-blue.svg' },
  { label: '松雾', value: 'sequoia-mist', render: '/themes/theme-sky-blog-3/assets/images/wallpaper-presets/sequoia-mist.svg' },
  { label: '石墨夜', value: 'graphite-night', render: '/themes/theme-sky-blog-3/assets/images/wallpaper-presets/graphite-night.svg' },
  { label: '霞粉', value: 'sonoma-sunset', render: '/themes/theme-sky-blog-3/assets/images/wallpaper-presets/sonoma-sunset.svg' },
  { label: '薄荷', value: 'aurora-mint', render: '/themes/theme-sky-blog-3/assets/images/wallpaper-presets/aurora-mint.svg' },
  { label: '淡紫', value: 'alpine-lilac', render: '/themes/theme-sky-blog-3/assets/images/wallpaper-presets/alpine-lilac.svg' },
  { label: '珊瑚', value: 'coral-haze', render: '/themes/theme-sky-blog-3/assets/images/wallpaper-presets/coral-haze.svg' },
  { label: '银霜', value: 'arctic-pearl', render: '/themes/theme-sky-blog-3/assets/images/wallpaper-presets/arctic-pearl.svg' },
  { label: '靛夜', value: 'midnight-indigo', render: '/themes/theme-sky-blog-3/assets/images/wallpaper-presets/midnight-indigo.svg' },
  { label: '金砂', value: 'golden-amber', render: '/themes/theme-sky-blog-3/assets/images/wallpaper-presets/golden-amber.svg' },
  { label: '深海', value: 'deep-sea', render: '/themes/theme-sky-blog-3/assets/images/wallpaper-presets/deep-sea.svg' }
]);
export const visualGroup: ConfigGroupDefinition = {
  key: 'visual', label: '外观与墙纸', segmentsId: SEGMENTS_ID,
  segments: SEGMENTS, fields: VISUAL_FIELDS, buildFormSchema() {
    return [...buildGroupHeaderNodes({ segmentsId: SEGMENTS_ID, label: '外观与墙纸分区', defaultValue: 'theme', segments: SEGMENTS }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID,
      segmentValue: 'theme', sectionLabel: '外观与墙纸 · 外观', children: [{
        $formkit: 'toggle', id: 'visual_color_scheme', name: 'color_scheme', label: '外观模式', value: 'system', options: [{ label: '自动', value: 'system' },
        { label: '浅色', value: 'light' }, { label: '深色', value: 'dark' }]
      }, { $formkit: 'switch', id: 'visual_enable_frontend_setting', name: 'enable_frontend_setting', label: '访客切换外观', help: '顶栏显示深浅色开关', value: true }, {
        $formkit: 'group', id: 'visual_palette_group', name: 'palette', label: '强调色与色板', value: {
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
      sectionLabel: '外观与墙纸 · 液态玻璃', children: [{
        $formkit: 'range',
        id: 'visual_glass_clarity', name: 'glass_clarity', label: '玻璃强度', help: '兼容系统降低透明度偏好', value: 50, min: 0, max: 100, step: 1
      }, settingDetails('着色与折射', [{
        $formkit: 'range',
        id: 'visual_glass_tint_light', name: 'glass_tint_light', label: '浅色着色', help: '0 仅保留模糊与边缘折射，1 为默认', value: 1, min: 0, max: 1.5, step: 0.05
      }, {
        $formkit: 'range',
        id: 'visual_glass_tint_dark', name: 'glass_tint_dark', label: '深色着色', help: '深色模式独立调节，切色平滑过渡', value: 1, min: 0, max: 1.5, step: 0.05
      }, {
        $formkit: 'switch',
        id: 'visual_glass_edge_refraction', name: 'glass_edge_refraction', label: '边缘微折射', help: 'Chromium 桌面生效，拖动窗口时暂停', value: true
      }])]
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'wallpaper', sectionLabel: '外观与墙纸 · 墙纸', children: [{
        $formkit: 'group', id: 'visual_background_group', name: 'background', label: '墙纸', value: {
          mode: 'preset', preset: 'tahoe-dawn', flow: true,
          image_url: '', solid_color: '#0f172a'
        }, children: [{
          $formkit: 'toggle', id: 'visual_background_mode', name: 'mode', label: '背景模式', value: 'preset', options: [{ label: '内置', value: 'preset' },
          { label: '纯色', value: 'solid' }, { label: '上传', value: 'image' }]
        }, {
          $formkit: 'toggle', id: 'visual_background_preset', name: 'preset', label: '内置背景', 'render-type': 'image', size: 64, gap: 6, value: 'tahoe-dawn',
          if: "$get(visual_background_mode).value === 'preset'", options: [...WALLPAPER_PRESET_OPTIONS]
        }, {
          $formkit: 'switch', id: 'visual_background_flow', name: 'flow', label: '动态光影', preserve: true, value: true,
          if: "$get(visual_background_mode).value === 'preset'"
        }, {
          $formkit: 'attachment', id: 'visual_background_image_url', name: 'image_url', label: '墙纸图片', width: '12rem',
          aspectRatio: '16/9', value: '', help: '推荐 16:9，自动适配顶栏对比度', if: "$get(visual_background_mode).value === 'image'", accepts: [...WALLPAPER_IMAGE_ACCEPTS]
        }, {
          $formkit: 'color',
          id: 'visual_background_solid_color', name: 'solid_color', label: '桌面纯色', value: '#0f172a', if: "$get(visual_background_mode).value === 'solid'"
        }]
      }]
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID,
      segmentValue: 'typography', sectionLabel: '外观与墙纸 · 字体排版', children: [{
        $formkit: 'group', id: 'visual_typography_group', name: 'typography', label: '排版细节', value: { cjk_autospace: true, tabular_nums: true }, children: [{
          $formkit: 'switch', id: 'visual_typography_cjk_autospace', name: 'cjk_autospace', label: '中西文间距', help: '含标点挤压与标题均衡断行', value: true
        }, {
          $formkit: 'switch',
          id: 'visual_typography_tabular_nums', name: 'tabular_nums', label: '等宽数字', help: '时钟与计数跳动不抖动', value: true
        }]
      }]
    })];
  }
};
