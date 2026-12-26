import { defineComponent, h, onBeforeUnmount, ref, watch } from 'vue';

// Match the front-end plugin IDs. The shop is a Halo feature, not a plugin.
const names = new Map<string, string[]>([
  ['moments', ['PluginMoments']],
  ['photos', ['PluginPhotos']],
  ['links', ['PluginLinks']],
  ['docsme', ['plugin-docsme']],
  ['douban', ['plugin-douban']],
  ['bangumis', ['plugin-bilibili-bangumi']],
  ['steam', ['steam']],
  ['equipments', ['equipment']],
  ['music', ['plugin-ncm']],
  ['schedule', ['schedule-calendar']]
]);

interface Plugin {
  metadata?: { name?: string };
  spec?: { enabled?: boolean };
  status?: { phase?: string };
}

export function pluginStatusHints(list: { items?: Plugin[]; last?: boolean } | null) {
  const hints: Record<string, string> = {};
  const plugins = Array.isArray(list?.items) ? list.items : [];
  for (const [id, aliases] of names) {
    const matches = plugins.filter((item) => aliases.includes(item?.metadata?.name || ''));
    if (!matches.length)
      hints[id] = list?.last === true && Array.isArray(list.items) ? '插件未安装' : '无法确认插件状态';
    else if (matches.every((item) => item.spec?.enabled === false))
      hints[id] = '插件已停用';
    else if (!matches.some((item) => item.spec?.enabled !== false && item.status?.phase === 'STARTED'))
      hints[id] = matches.some((item) => item.spec?.enabled !== false && !item.status?.phase)
        ? '无法确认插件状态' : '插件尚未启动';
  }
  return hints;
}

export function renderPluginStatus(hint?: string) {
  if (!hint) return null;
  const tone = hint === '插件未安装' ? 'warning'
    : hint === '插件已停用' || hint === '插件尚未启动' ? 'muted' : 'neutral';
  return h('span', { class: 'sky-plugin-status', role: 'status', 'data-tone': tone }, hint);
}

export const SkyBlogPluginStatus = defineComponent({
  name: 'SkyBlogPluginStatus',
  props: { selected: String },
  setup(props) {
    const hints = ref<Record<string, string>>({});
    const controller = new AbortController();
    let started = false;
    watch(() => names.has(props.selected || ''), async (active) => {
      if (!active || started) return;
      started = true;
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const result = await fetch('/apis/api.console.halo.run/v1alpha1/plugins?size=0', {
          signal: controller.signal, cache: 'no-store'
        });
        hints.value = pluginStatusHints(result.ok ? await result.json() : null);
      } catch {
        hints.value = pluginStatusHints(null);
      } finally {
        clearTimeout(timeout);
      }
    }, { immediate: true });
    onBeforeUnmount(() => controller.abort());
    return () => {
      const hint = props.selected ? hints.value[props.selected] : '请在「显示管理」中选择应用。';
      return renderPluginStatus(hint);
    };
  }
});
