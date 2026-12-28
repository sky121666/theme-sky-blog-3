<script>
import { toastItems, dismissToast } from "../utils/toast.js";
let { richColors = true, position = "top-center" } = $props();
</script>

{#if $toastItems.length > 0}
  <div
    class={["shop-toaster", `shop-toaster--${position}`, richColors && "shop-toaster--rich"]}
    role="region"
    aria-live="polite"
    aria-atomic="false"
  >
    {#each $toastItems as item (item.id)}
      <div class={["shop-toast", `shop-toast--${item.type}`]}>
        <span class="shop-toast__message">{item.message}</span>
        <button
          type="button"
          class="shop-toast__close"
          aria-label="Close"
          onclick={() => dismissToast(item.id)}
        >
          ×
        </button>
      </div>
    {/each}
  </div>
{/if}

<style>
  .shop-toaster {
    position: fixed;
    top: 16px;
    left: 50%;
    z-index: 9999;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: min(92vw, 420px);
    transform: translateX(-50%);
    pointer-events: none;
  }

  .shop-toast {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    padding: 10px 14px;
    border: 1px solid var(--shop-border, rgba(28, 28, 30, 0.12));
    border-radius: var(--shop-border-radius, 10px);
    background: var(--shop-bg, #ffffff);
    color: var(--shop-text, #222226);
    font-size: 13px;
    line-height: 1.45;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
    pointer-events: auto;
  }

  .shop-toaster--rich .shop-toast--success {
    border-color: color-mix(in srgb, var(--shop-success, #24694e) 40%, transparent);
    color: var(--shop-success, #24694e);
  }

  .shop-toaster--rich .shop-toast--error {
    border-color: color-mix(in srgb, var(--shop-error, #b42328) 40%, transparent);
    color: var(--shop-error, #b42328);
  }

  .shop-toaster--rich .shop-toast--warning {
    border-color: color-mix(in srgb, var(--shop-warning, #875818) 40%, transparent);
    color: var(--shop-warning, #875818);
  }

  .shop-toaster--rich .shop-toast--info {
    border-color: color-mix(in srgb, var(--shop-accent, #2e5fbd) 40%, transparent);
    color: var(--shop-accent, #2e5fbd);
  }

  .shop-toast__message {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .shop-toast__close {
    flex: 0 0 auto;
    border: 0;
    padding: 0 4px;
    background: transparent;
    color: inherit;
    font-size: 16px;
    line-height: 1;
    opacity: 0.7;
    cursor: pointer;
  }

  .shop-toast__close:hover {
    opacity: 1;
  }
</style>
