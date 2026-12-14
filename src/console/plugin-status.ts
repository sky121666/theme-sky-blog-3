import { defineComponent, h, onBeforeUnmount, ref, watch } from 'vue';

// Match the front-end plugin IDs. The shop is a Halo feature, not a plugin.
const names = new Map<string, string[]>([
  ['moments', ['PluginMoments']],
  ['photos', ['PluginPhotos']],
  ['links', ['PluginLinks']],
  ['docsme', ['plugin-docsme']],
  ['douban', ['plugin-douban']],
  ['bangumis', ['plugin-bilibili-bangumi']],
  ['steam', ['steam', 'halo-plugin-steam', 'PluginSteam', 'plugin-steam']],
  ['equipments', ['equipment']]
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

export const SkyBlogPluginStatus = defineComponent({
  name: 'SkyBlogPluginStatus',
  props: { selected: String, active: Boolean },
  setup(props) {
    const hints = ref<Record<string, string>>({});
    const controller = new AbortController();
    let started = false;
    watch(() => props.active && names.has(props.selected || ''), async (active) => {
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
      const hint = props.selected ? hints.value[props.selected] : '在「管理入口」中选择要显示的应用。';
      return props.active && hint ? h('p', { class: 'sky-settings-note', role: 'status' }, hint) : null;
    };
  }
});
