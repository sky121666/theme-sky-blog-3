export type { ActiveWidgetSources, ConfigFieldDescriptor, ConfigGroupDefinition, CustomDesktopIconItem, FormKitNode, IconifyValue, OptionalIconValue, PluginTabId, ResolvedThemeConfig, ShopCategoryAppearanceItem, TopLevelGroupKey } from './types.ts';
export { clampRange, computeActiveWidgetSources, EMPTY_ACTIVE_WIDGET_SOURCES, sanitizeCssColor, sanitizeCssLength, sanitizeCssTokenValue, sanitizeHexColor, sanitizeSafeUrl } from './sanitize.ts';
export { ALL_CONFIG_FIELDS, DEFAULT_THEME_CONFIG, getNestedPath, mergeV1ConfigForSave, resolveThemeConfigWithLegacyFallback, setNestedPath, THEME_CONFIG_GROUPS, unwrapConfigMapContainer } from './migration.ts';
export { DEFAULT_DROPDOWN_DARK_BG, DEFAULT_DROPDOWN_LIGHT_BG } from './groups/desktop.ts';
export { ALL_PLUGIN_TABS, DEFAULT_ENABLED_PLUGIN_TABS } from './groups/plugins.ts';
import { THEME_CONFIG_GROUPS } from './migration.ts';
export const THEME_CONFIG_SCHEMA = Object.freeze({ apiVersion: 'v1alpha1', kind: 'Setting', metadata: Object.freeze({ name: 'theme-sky-blog-3-setting' }), groups: THEME_CONFIG_GROUPS });
export function buildSettingDocument(): Record<string, unknown> {
  return {
    apiVersion: 'v1alpha1', kind: 'Setting', metadata: { name: 'theme-sky-blog-3-setting' }, spec: {
      forms: THEME_CONFIG_GROUPS.map((group) => ({
        group: group.key,
        label: group.label, formSchema: group.buildFormSchema()
      }))
    }
  };
}
