import type { ConfigGroupDefinition } from '../types.ts';
import { PAGES_FIELDS } from '../fields.ts';
import { buildGroupHeaderNodes, wrapSegmentSection } from '../formkit-helpers.ts';
export { PAGES_FIELDS };
const SEGMENTS_ID = 'sky_pages_section';
const SEGMENTS = Object.freeze([{ label: '文章阅读页', value: 'reader' }, { label: '归档与时光机', value: 'archives' }, { label: '锁屏登录页', value: 'auth' }]);
export const pagesGroup: ConfigGroupDefinition = {
  key: 'pages', label: '阅读与内置页', segmentsId: SEGMENTS_ID, segments: SEGMENTS, fields: PAGES_FIELDS, buildFormSchema() {
    return [...buildGroupHeaderNodes({
      segmentsId: SEGMENTS_ID,
      label: '阅读与内置页分区', defaultValue: 'reader', segments: SEGMENTS
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'reader', sectionLabel: '阅读与内置页 · 文章阅读页', children: [{
        $formkit: 'group', id: 'pages_reader_group',
        name: 'reader', label: '文章阅读器（Reader）', value: {
          show_toc: true, show_copyright: true, default_license: 'CC BY-NC-SA 4.0',
          default_license_url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
          show_ai_disclosure: true
        }, children: [{ $formkit: 'switch', id: 'pages_reader_show_toc', name: 'show_toc', label: '显示章节大纲导航（TOC）', value: true }, {
          $formkit: 'switch', id: 'pages_reader_show_copyright',
          name: 'show_copyright', label: '在文章末尾显示版权与来源声明卡', help: '单篇文章可在编辑器“设置 → 注解”中覆盖原创/转载/AI 辅助/二创声明。', value: true
        }, {
          $formkit: 'text', id: 'pages_reader_default_license', name: 'default_license', label: '默认许可协议名称',
          if: '$get(pages_reader_show_copyright).value === true', value: 'CC BY-NC-SA 4.0'
        }, {
          $formkit: 'url', id: 'pages_reader_default_license_url', name: 'default_license_url', label: '默认许可协议链接',
          if: '$get(pages_reader_show_copyright).value === true', validation: 'url',
          value: 'https://creativecommons.org/licenses/by-nc-sa/4.0/'
        }, { $formkit: 'switch', id: 'pages_reader_show_ai_disclosure', name: 'show_ai_disclosure', label: '当文章标记为 AI 辅助时展示透明声明徽章', value: true }]
      }]
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'archives',
      sectionLabel: '阅读与内置页 · 归档与时光机', children: [{
        $formkit: 'group', id: 'pages_archives_group', name: 'archives', label: '文章归档与 Time Machine 时光机', value: { default_view: 'split', enable_time_machine: true }, children: [{
          $formkit: 'switch', id: 'pages_archives_enable_time_machine', name: 'enable_time_machine', label: '启用 Time Machine 时光机景深叠卡视图切换胶囊', help: '开启后归档页顶栏支持在“分栏列表”与“时光机景深栈”之间零刷新切换（特效按需懒加载）。', value: true
        }, {
          $formkit: 'select',
          id: 'pages_archives_default_view', name: 'default_view', label: '归档页默认视图', value: 'split', options: [{ label: 'Finder 分栏列表视图', value: 'split', description: '高密度年份导航与列表检索', icon: 'lucide:columns-2' },
          { label: 'Time Machine 时光机景深栈', value: 'time-machine', description: 'macOS 经典年份叠卡穿梭视图', icon: 'lucide:history' }]
        }]
      }]
    }), wrapSegmentSection({
      segmentsId: SEGMENTS_ID, segmentValue: 'auth',
      sectionLabel: '阅读与内置页 · 锁屏登录页', children: [{
        $formkit: 'group', id: 'pages_auth_group', name: 'auth', label: 'macOS 27 锁屏风格登录/注册页', value: { lockscreen_clock: true, lockscreen_glass_card: true }, children: [{
          $formkit: 'switch',
          id: 'pages_auth_lockscreen_clock', name: 'lockscreen_clock', label: '顶部显示 macOS 锁屏大号时间与日期', value: true
        }, {
          $formkit: 'switch', id: 'pages_auth_lockscreen_glass_card', name: 'lockscreen_glass_card',
          label: '登录主卡采用 L1 液态光学玻璃材质', value: true
        }]
      }]
    })];
  }
};
