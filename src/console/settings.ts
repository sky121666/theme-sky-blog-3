import { getNode, stopWatch, watchRegistry } from '@formkit/core';
import { defineComponent, h, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { collectInvalidFields, locateInvalidField, type FormKitLikeNode, type InvalidFieldDescriptor } from './settings-dom.ts';
import { mountSettingsArrays } from './settings-arrays.ts';
import { mountVisualSettingsPolish, type VisualFormKitNode } from './settings-visual.ts';
import { SkyBlogPluginStatus } from './plugin-status.ts';
import './settings.css';
const VALIDATION_EVENTS = ['message-added.deep', 'message-removed.deep', 'message-updated.deep', 'childRemoved.deep', 'settled:blocking'];
function syncPluginSubtabVisibility(form: HTMLFormElement): (() => void) | undefined {
  if (form.getAttribute('id') !== 'plugins')
    return undefined;
  let disposed = false;
  let detachCommit: (() => void) | undefined;
  const afterChange = () => void nextTick(applyFilter);
  const bindEnabled = () => {
    detachCommit?.();
    const node = getNode('sky_enabled_plugin_tabs');
    const receipt = node?.on('commit', afterChange);
    detachCommit = node && receipt ? () => node.off(receipt) : undefined;
    afterChange();
  };
  const applyFilter = () => {
    if (disposed)
      return;
    const enabledNode = getNode('sky_enabled_plugin_tabs');
    const subtabNode = getNode('sky_plugin_section');
    if (!enabledNode || !subtabNode)
      return;
    const enabledList = Array.isArray(enabledNode.value) ? (enabledNode.value as string[]) : null;
    if (!enabledList)
      return;
    const enabledSet = new Set(enabledList);
    form.querySelectorAll<HTMLInputElement>('[data-sky-plugin-switcher] input[type="radio"]').forEach((radio) => {
      const wrapper = radio.closest<HTMLElement>('.formkit-option, .formkit-wrapper, label');
      if (wrapper)
        wrapper.hidden = !enabledSet.has(radio.value);
    });
    const selected = String(subtabNode.value || '');
    if (!enabledSet.has(selected) && (selected || enabledList.length)) {
      void subtabNode.input(enabledList[0] || '', false);
    }
  };
  const observer = new MutationObserver(applyFilter);
  observer.observe(form, { childList: true, subtree: true, attributes: true, attributeFilter: ['checked'] });
  const registry = watchRegistry('sky_enabled_plugin_tabs', bindEnabled);
  bindEnabled();
  return () => {
    disposed = true;
    observer.disconnect();
    stopWatch(registry);
    detachCommit?.();
  };
}
export const SkyBlogSettingsFeedback = defineComponent({
  name: 'SkyBlogSettingsFeedback', setup() {
    const anchor = ref<HTMLElement | null>(null);
    const fields = ref<InvalidFieldDescriptor[]>([]);
    const notice = ref('');
    let form: HTMLFormElement | null = null;
    let dispose: (() => void) | undefined;
    let mounted = false;
    onMounted(() => {
      form = anchor.value?.closest('form') || null;
      const id = form?.getAttribute('id');
      if (!form || !id)
        return;
      mounted = true;
      let root: FormKitLikeNode | undefined;
      let receipts: string[] = [];
      let queued = false;
      const refresh = () => {
        if (queued)
          return;
        queued = true;
        void nextTick(() => {
          queued = false;
          if (!mounted || !form)
            return;
          fields.value = root ? collectInvalidFields(form, root) : [];
          if (!fields.value.length)
            notice.value = '';
        });
      };
      function bindRoot(node: any) {
        if (root?.off) {
          receipts.forEach((receipt) => root?.off?.(receipt));
        }
        root = node as FormKitLikeNode | undefined;
        receipts = root?.on ? VALIDATION_EVENTS.map((ev) => root!.on!(ev, refresh)) : [];
        refresh();
      }
      const registry = watchRegistry(id, (event: any) => bindRoot(event.payload));
      bindRoot(getNode(id));
      let disposeArrays: (() => void) | undefined;
      let disposePluginFilter: (() => void) | undefined;
      let disposeVisual: (() => void) | undefined;
      void nextTick(() => {
        if (!mounted || !form)
          return;
        disposeArrays = mountSettingsArrays(form);
        disposePluginFilter = syncPluginSubtabVisibility(form);
        disposeVisual = mountVisualSettingsPolish(
          form,
          (nodeId) => getNode(nodeId) as unknown as VisualFormKitNode | undefined,
        );
      });
      dispose = () => {
        stopWatch(registry);
        bindRoot(undefined);
        disposeArrays?.();
        disposePluginFilter?.();
        disposeVisual?.();
      };
    });
    onBeforeUnmount(() => { mounted = false; dispose?.(); });
    async function handleLocate(field: InvalidFieldDescriptor) {
      if (!mounted || !form)
        return;
      notice.value = '';
      const outcome = await locateInvalidField(field, form, (nodeId) => getNode(nodeId) as unknown as FormKitLikeNode | undefined, () => nextTick());
      if (mounted && outcome.notice) {
        notice.value = outcome.notice;
      }
    }
    return () => h('div', { ref: anchor, role: 'status', 'data-sky-settings-feedback': '', class: { 'sky-settings-errors': fields.value.length > 0 } }, fields.value.length > 0
      ? [h('p', { class: 'sky-settings-errors-heading' }, '修正以下设置后即可保存'), h('ul', fields.value.map((field) => h('li', { key: field.id }, [h('button', { type: 'button', onClick: () => void handleLocate(field) }, [field.section, field.messages.join(' ')].filter(Boolean).join(' · '))]))), notice.value ? h('p', { class: 'sky-settings-errors-notice' }, notice.value) : null]
      : []);
  }
});
export default { components: { SkyBlogSettingsFeedback, SkyBlogPluginStatus } };
