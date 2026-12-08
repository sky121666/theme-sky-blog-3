<script>
import i18n from "../../../i18n";
let { paymentResponse } = $props();
let responseType = $derived(paymentResponse.payload?.responseType);
let stripe = $derived(paymentResponse.payload?.payload?.stripe);

function safeHttpUrl(raw) {
  if (typeof raw !== 'string') return '';
  const value = raw.trim();
  if (!value) return '';
  try {
    const url = new URL(value, typeof window !== 'undefined' ? window.location.origin : 'https://example.invalid');
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

let safeCheckoutUrl = $derived(safeHttpUrl(stripe?.checkoutUrl));
</script>

{#if stripe}
  {#if responseType === 'REDIRECT_URL' && safeCheckoutUrl}
    <div class="shop-redirect-container">
      <a href={safeCheckoutUrl} target="_blank" rel="noopener noreferrer" class="shop-redirect-link">
        {$i18n.t('paymentMethods.redirectToProvider', {
          provider: $i18n.t('common.providers.stripe'),
        })}
      </a>
      <p class="shop-redirect-tip">{$i18n.t('common.redirectTip')}</p>
    </div>
  {:else}
    <div>{$i18n.t('paymentMethods.stripeUnavailable')}</div>
  {/if}
{:else}
  <div>{$i18n.t('paymentMethods.stripeUnavailable')}</div>
{/if}
