<script>
import i18n from "../../../i18n";
let { paymentResponse } = $props();
let paymentQrcode = $derived(paymentResponse.payload?.payload?.paymentQrcode);
</script>

{#if paymentQrcode}
  <div class="shop-qrcode-container">
    <div class="shop-qrcode-wrapper">
      <img loading="eager" decoding="async"
        src={paymentQrcode.qrcodeImageUrl}
        alt={$i18n.t('common.receivingQrCodeAlt')}
        class="shop-qrcode-image"
      />
    </div>
    <div class="shop-qrcode-info">
      <p class="shop-qrcode-tip">{paymentQrcode.instructions}</p>
    </div>
  </div>
{/if}
