<script>
import QRCode from "qrcode";
import { paymentRedirectTarget } from "../../../utils/transactions.js";
import i18n from "../../../i18n";
let { paymentResponse } = $props();
const redirectTarget = paymentRedirectTarget(typeof navigator === "undefined" ? "" : navigator.userAgent);
let responseType = $derived(paymentResponse.payload?.responseType);
let alipay = $derived(paymentResponse.payload?.payload?.alipay);
let qrCodeUrl = $derived(typeof alipay?.qrCode?.url === "string" ? alipay.qrCode.url.trim() : "");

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

let safeRedirectUrl = $derived(safeHttpUrl(alipay?.redirectUrl));
</script>

{#if alipay}
  {#if responseType === 'QRCODE_URL' && qrCodeUrl}
    <div class="shop-qrcode-container">
      <div class="shop-qrcode-wrapper">
        {#await QRCode.toDataURL(qrCodeUrl) then qrcodeUrl}
          <img loading="eager" decoding="async" src={qrcodeUrl} alt={$i18n.t('common.qrCodeAlt')} class="shop-qrcode-image" />
        {:catch}
          <div>{$i18n.t('paymentMethods.alipayUnavailable')}</div>
        {/await}
      </div>
      <div class="shop-qrcode-info">
        <p class="shop-qrcode-tip">
          {$i18n.t('paymentMethods.scanToPay', {
            provider: $i18n.t('common.providers.alipay'),
          })}
        </p>
        <div class="shop-qrcode-status">
          <div class="shop-loading-spinner"></div>
          <span>{$i18n.t('common.paymentWaiting')}</span>
        </div>
      </div>
    </div>
  {:else if responseType === 'FORM'}
    <div class="shop-qrcode-container">
      <div class="shop-qrcode-wrapper">
        <iframe
          title={$i18n.t('paymentMethods.alipayTitle')}
          srcdoc={alipay.pageRedirectionData}
          style="width: 200px; height: 205px;border: none;"
        ></iframe>
      </div>
      <div class="shop-qrcode-info">
        <p class="shop-qrcode-tip">
          {$i18n.t('paymentMethods.scanToPay', {
            provider: $i18n.t('common.providers.alipay'),
          })}
        </p>
        <div class="shop-qrcode-status">
          <div class="shop-loading-spinner"></div>
          <span>{$i18n.t('common.paymentWaiting')}</span>
        </div>
      </div>
    </div>
  {:else if responseType === 'REDIRECT_URL' && safeRedirectUrl}
    <div class="shop-redirect-container">
      <a href={safeRedirectUrl} target={redirectTarget} rel="noopener noreferrer" class="shop-redirect-link">
        {$i18n.t('paymentMethods.redirectToProvider', {
          provider: $i18n.t('common.providers.alipay'),
        })}
      </a>
      <p class="shop-redirect-tip">{$i18n.t('common.redirectTip')}</p>
    </div>
  {:else}
    <div>{$i18n.t('paymentMethods.alipayUnavailable')}</div>
  {/if}
{:else}
  <div>{$i18n.t('paymentMethods.alipayUnavailable')}</div>
{/if}
