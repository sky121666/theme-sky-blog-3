import type { ConfigGroupDefinition } from '../types.ts';
import { PAGES_FIELDS } from '../fields.ts';
import { buildGroupHeaderNodes, wrapSegmentSection } from '../formkit-helpers.ts';
export { PAGES_FIELDS };
const SEGMENTS_ID = 'sky_pages_section';
const SEGMENTS = Object.freeze([{ label: '阅读', value: 'reader' }, { label: '归档', value: 'archives' }, { label: '登录', value: 'auth' }]);
export const pagesGroup: ConfigGroupDefinition = {
  key: 'pages', label: '页面', segmentsId: SEGMENTS_ID, segments: SEGMENTS, fields: PAGES_FIELDS, buildFormSchema() {
    return [...buildGroupHeaderNodes({
      segmentsId: SEGMENTS_ID,
      label: '页面分区', defaultValue: 'reader', segments: SEGMENTS
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'reader', sectionLabel: '页面 · 阅读', children: [{
        $formkit: 'group', id: 'pages_reader_group',
        name: 'reader', 'outer-class': 'sky-flat-group', value: {
          show_toc: true, show_copyright: false, default_license: 'CC BY-NC-SA 4.0',
          default_license_url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
          show_ai_disclosure: true
        }, children: [{ $formkit: 'switch', id: 'pages_reader_show_toc', name: 'show_toc', label: '章节目录', value: true }, {
          $formkit: 'switch', id: 'pages_reader_show_copyright',
          name: 'show_copyright', label: '默认显示版权声明卡', help: '可在文章元数据中单独设置或隐藏声明卡。', value: false
        }, {
          $formkit: 'text', id: 'pages_reader_default_license', name: 'default_license', label: '默认许可协议',
          if: '$get(pages_reader_show_copyright).value === true', value: 'CC BY-NC-SA 4.0'
        }, {
          $formkit: 'url', id: 'pages_reader_default_license_url', name: 'default_license_url', label: '许可协议链接',
          if: '$get(pages_reader_show_copyright).value === true', validation: 'url',
          value: 'https://creativecommons.org/licenses/by-nc-sa/4.0/'
        }, { $formkit: 'switch', id: 'pages_reader_show_ai_disclosure', name: 'show_ai_disclosure', label: 'AI 辅助徽章', value: true }]
      }]
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'archives',
      sectionLabel: '页面 · 归档', children: [{
        $formkit: 'group', id: 'pages_archives_group', name: 'archives', 'outer-class': 'sky-flat-group', value: { default_view: 'split', enable_time_machine: true }, children: [{
          $formkit: 'switch', id: 'pages_archives_enable_time_machine', name: 'enable_time_machine', label: '时光机切换', help: '时光机栈默认展开', value: true
        }, {
          $formkit: 'select',
          id: 'pages_archives_default_view', 'outer-class': 'sky-host-pages_archives_default_view', name: 'default_view', label: '默认视图', value: 'split', options: [{ label: '分栏列表', value: 'split', icon: 'lucide:columns-2' },
          { label: '时光机栈', value: 'time-machine', icon: 'lucide:history' }]
        }]
      }]
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'auth',
      sectionLabel: '页面 · 登录', children: [{
        $formkit: 'group', id: 'pages_auth_group', name: 'auth', 'outer-class': 'sky-flat-group', value: { lockscreen_clock: true, lockscreen_glass_card: true }, children: [{
          $formkit: 'switch',
          id: 'pages_auth_lockscreen_clock', 'outer-class': 'sky-host-pages_auth_lockscreen_clock', name: 'lockscreen_clock', label: '大号时钟', value: true
        }, {
          $formkit: 'switch', id: 'pages_auth_lockscreen_glass_card', name: 'lockscreen_glass_card',
          label: '液态玻璃主卡', value: true
        }]
      }]
    })];
  }
};
