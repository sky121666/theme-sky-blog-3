import type { FormKitNode } from './types.ts';
export { defineField, STANDARD_IMAGE_ACCEPTS, TIME_FORMAT_OPTIONS, WALLPAPER_IMAGE_ACCEPTS } from './fields.ts';
const CONSOLE_SEGMENTS_INLINE_CSS = [
  'form:has(.sky-setting-segments) { --sky-ui-surface:#fff; --sky-ui-track:#f1f3f7; --sky-ui-border:#dce1e9; --sky-ui-text:#202631; --sky-ui-muted:#556175; --sky-ui-accent:#075fc9; --sky-ui-selected:#e4efff; --sky-ui-shadow:0 1px 4px #15294c24; --sky-ui-ring:#3788ff55; --sky-ui-warning:#8a4600; --sky-ui-wash:#fff5dd; }',
  ":is(.dark, [data-theme='dark']) form:has(.sky-setting-segments) { --sky-ui-surface:#30333b; --sky-ui-track:#22252c; --sky-ui-border:#484e59; --sky-ui-text:#f0f3fa; --sky-ui-muted:#bac3d2; --sky-ui-accent:#8fc2ff; --sky-ui-selected:#203f65; --sky-ui-shadow:0 2px 5px #0005; --sky-ui-ring:#75baff70; --sky-ui-warning:#ffce82; --sky-ui-wash:#463521; }",
  '.sky-setting-segments > .formkit-fieldset { min-width: 0; max-width: none; padding: 0; border: 0; }', '.sky-setting-segments .formkit-legend { padding: 0; }',
  '.sky-setting-segments .formkit-options { display: flex; flex-wrap: wrap; gap: 3px; color: var(--sky-ui-muted); margin: 8px 0 12px; padding: 3px; border: 1px solid var(--sky-ui-border); border-radius: 9px; background: var(--sky-ui-track); width: fit-content; max-width: 100%; }',
  '.sky-setting-segments .formkit-wrapper { position: relative; display: flex; align-items: center; min-height: 32px; margin: 0; padding: 4px 12px; border: 0; border-radius: 7px; cursor: pointer; transition: background .16s, color .16s, box-shadow .16s; }',
  '.sky-setting-segments .formkit-input { position: absolute; width: 1px; height: 1px; margin: 0; clip-path: inset(50%); }', '.sky-setting-segments .formkit-wrapper:hover { background: var(--sky-ui-selected); }',
  '.sky-setting-segments .formkit-wrapper:has(input:checked) { background: var(--sky-ui-surface); color: var(--sky-ui-accent); box-shadow: var(--sky-ui-shadow); font-weight: 500; }',
  '.sky-setting-segments .formkit-wrapper:has(input:focus-visible) { outline: 2px solid var(--sky-ui-accent); outline-offset: 1px; }',
  '.sky-settings-note { max-width: 36rem; margin: 0; padding: 6px 0 10px; color: var(--sky-ui-muted); font-size: 13px; line-height: 1.55; }',
  '.sky-settings-details { max-width: 36rem; margin: 14px 0; padding: 0 14px; overflow: hidden; background: var(--sky-ui-surface); color: var(--sky-ui-text); border: 1px solid var(--sky-ui-border); border-radius: 13px; }',
  '.sky-settings-details[open] { padding: 0 14px 12px; }',
  '.sky-settings-details > summary { display: flex; align-items: center; justify-content: space-between; min-height: 38px; padding: 10px 16px; margin: 0 -14px; border: 0; border-radius: 0; background: transparent; cursor: pointer; font-size: 13px; font-weight: 500; list-style: none; transition: background-color .16s ease, color .16s ease; }',
  '.sky-settings-details > summary:hover { background: var(--sky-ui-track); }',
  '.sky-settings-details[open] > summary { margin: 0 -14px 12px; border-bottom: 1px solid var(--sky-ui-border); }',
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
  if (options.fallbackFocus) {
    attrs['data-sky-settings-fallback-focus'] = options.fallbackFocus;
  }
  return { $el: 'div', attrs, children: options.children };
}
