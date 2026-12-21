function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function layoutConflict() {
  return Object.assign(new Error('服务端桌面布局或图标设置已更新，当前编辑内容已保留。请刷新页面后重新编辑再保存。'), { code: 'layout-conflict' });
}

/** Check the server value read under the config mutation lock, before any PUT. */
export function assertDesktopLayoutBaseline(config, expectedLayoutJson, { settingsChanged = false } = {}) {
  if (settingsChanged) throw layoutConflict();
  const container = isRecord(config?.spec?.value) ? config.spec.value
    : isRecord(config?.data) ? config.data : config;
  let widgetsGroup = container?.widgets;
  if (typeof widgetsGroup === 'string' && widgetsGroup) {
    try { widgetsGroup = JSON.parse(widgetsGroup); } catch (_error) { throw layoutConflict(); }
  }
  if (widgetsGroup != null && widgetsGroup !== '' && !isRecord(widgetsGroup)) throw layoutConflict();
  let current = widgetsGroup?.layout_json;
  if (current === undefined || current === null || current === '') {
    // Keep one read-only fallback for v1.0.0 desktop layouts saved under default_layout.layout_json.
    let legacyGroup = container?.default_layout;
    if (typeof legacyGroup === 'string' && legacyGroup) {
      try { legacyGroup = JSON.parse(legacyGroup); } catch (_error) { throw layoutConflict(); }
    }
    if (legacyGroup != null && legacyGroup !== '' && !isRecord(legacyGroup)) throw layoutConflict();
    current = legacyGroup?.layout_json ?? '';
  }
  const expected = expectedLayoutJson ?? '';
  if (typeof current !== 'string' || typeof expected !== 'string' || current !== expected) throw layoutConflict();
}
