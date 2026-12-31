<script>
import QRCode from "qrcode";
import i18n from "../../../i18n";
let { paymentResponse } = $props();
let responseType = $derived(paymentResponse.payload?.responseType);
let wechatPay = $derived(paymentResponse.payload?.payload?.wechatPay);
let codeUrl = $derived(typeof wechatPay?.nativePay?.codeUrl === "string" ? wechatPay.nativePay.codeUrl.trim() : "");

function safeHttpUrl(raw) {
  if (typeof raw !== "string") return "";
  const value = raw.trim();
  if (!value) return "";
  try {
    const url = new URL(value, typeof window !== "undefined" ? window.location.origin : "https://example.invalid");
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

let safeH5Url = $derived(safeHttpUrl(wechatPay?.h5?.h5Url));
</script>

{#if wechatPay}
  {#if responseType === 'QRCODE_URL' && codeUrl}
    <div class="shop-qrcode-container">
      <div class="shop-qrcode-wrapper">
        {#await QRCode.toDataURL(codeUrl) then qrcodeUrl}
          <img loading="eager" decoding="async" src={qrcodeUrl} alt={$i18n.t('common.qrCodeAlt')} class="shop-qrcode-image" />
        {:catch}
          <div>{$i18n.t('paymentMethods.wechatUnavailable')}</div>
        {/await}
      </div>
      <div class="shop-qrcode-info">
        <p class="shop-qrcode-tip">
          {$i18n.t('paymentMethods.scanToPay', {
            provider: $i18n.t('common.providers.wechat'),
          })}
        </p>
        <div class="shop-qrcode-status">
          <div class="shop-loading-spinner"></div>
          <span>{$i18n.t('common.paymentWaiting')}</span>
        </div>
      </div>
    </div>
  {:else if responseType === 'REDIRECT_URL' && safeH5Url}
    <div class="shop-redirect-container">
      <a href={safeH5Url} target="_self" class="shop-redirect-link">
        {$i18n.t('paymentMethods.redirectToProvider', { provider: $i18n.t('common.providers.wechat') })}
      </a>
      <p class="shop-redirect-tip">{$i18n.t('paymentMethods.wechatH5RedirectTip')}</p>
    </div>
  {:else}
    <div>{$i18n.t('paymentMethods.wechatUnavailable')}</div>
  {/if}
{:else}
  <div>{$i18n.t('paymentMethods.wechatUnavailable')}</div>
{/if}
