import type { FormKitNode } from './types.ts';
export { defineField, STANDARD_IMAGE_ACCEPTS, TIME_FORMAT_OPTIONS, WALLPAPER_IMAGE_ACCEPTS } from './fields.ts';
const CONSOLE_SEGMENTS_INLINE_CSS = [
  '.sky-setting-segments > .formkit-fieldset { min-width: 0; max-width: none; padding: 0; border: 0; }', '.sky-setting-segments .formkit-legend { padding: 0; }',
  '.sky-setting-segments .formkit-options { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 12px; padding: 3px; border: 1px solid #e5e7eb; border-radius: 9px; background: #f6f7f9; width: fit-content; max-width: 100%; }',
  '.sky-setting-segments .formkit-wrapper { position: relative; display: flex; align-items: center; min-height: 32px; margin: 0; padding: 4px 12px; border: 0; border-radius: 7px; cursor: pointer; }',
  '.sky-setting-segments .formkit-input { position: absolute; width: 1px; height: 1px; margin: 0; clip-path: inset(50%); }', '.sky-setting-segments .formkit-wrapper:hover { background: #eef0f3; }',
  '.sky-setting-segments .formkit-wrapper:has(input:checked) { background: #ffffff; color: #146846; box-shadow: inset 0 0 0 1px #4ccba0, 0 1px 2px rgb(15 23 42 / 0.08); font-weight: 500; }',
  '.sky-setting-segments .formkit-wrapper:has(input:focus-visible) { outline: 2px solid #2563eb; outline-offset: 1px; }',
  '.sky-settings-note { max-width: 36rem; margin: 0; padding: 6px 0 10px; color: #4b5563; font-size: 13px; line-height: 1.55; }', '.sky-settings-details { max-width: 36rem; margin-block: 8px; }',
  '.sky-settings-details > summary { display: flex; align-items: center; justify-content: space-between; min-height: 38px; padding: 8px 12px; border: 1px solid #dfe3e8; border-radius: 7px; background: #f8fafc; cursor: pointer; font-size: 13px; font-weight: 500; list-style: none; }',
  '.sky-settings-details > summary::-webkit-details-marker { display: none; }'
].join('\n');
export function settingDetails(label: string, fields: FormKitNode[]): FormKitNode {
  return {
    $el: 'details', attrs: { class: 'sky-settings-details' },
    children: [{ $el: 'summary', children: label }, ...fields]
  };
}
export function buildGroupHeaderNodes(options: {
  segmentsId: string;
  label: string;
  defaultValue: string;
  segments: ReadonlyArray<{
    label: string;
    value: string;
  }>;
}): FormKitNode[] {
  return [{ $el: 'style', attrs: { hidden: true }, children: CONSOLE_SEGMENTS_INLINE_CSS }, {
    $formkit: 'radio', id: options.segmentsId, label: options.label,
    'outer-class': 'sky-setting-segments sky-settings-subnav', 'legend-class': '$reset sr-only', ignore: true, value: options.defaultValue, options: options.segments.map((item) => ({ label: item.label, value: item.value }))
  }, {
    $cmp: 'SkyBlogSettingsFeedback'
  }];
}
export function wrapSegmentSection(options: {
  segmentsId: string;
  segmentValue: string;
  sectionLabel: string;
  children: FormKitNode[];
  extraReveal?: string;
  fallbackStep?: string;
  fallbackFocus?: string;
}): FormKitNode {
  const reveal = [
    `${options.segmentsId}:${options.segmentValue}`,
    options.extraReveal || ''
  ].filter(Boolean).join(' ');
  const attrs: Record<string, unknown> = {
    hidden: `$: $get(${options.segmentsId}).value !== '${options.segmentValue}'`,
    'data-sky-settings-reveal': reveal, 'data-sky-settings-section': options.sectionLabel
  };
  if (options.fallbackStep) {
    attrs['data-sky-settings-fallback'] = options.fallbackStep;
  }
  if (options.fallbackFocus) {
    attrs['data-sky-settings-fallback-focus'] = options.fallbackFocus;
  }
  return { $el: 'div', attrs, children: options.children };
}
