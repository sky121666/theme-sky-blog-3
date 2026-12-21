<script>
import { getThumbnailUrl } from "../../utils/thumbnail";
import { formatPrice } from "../../utils/price";
import Decimal from "decimal.js";
import SubscriptionLineMeta from "./SubscriptionLineMeta.svelte";
import { productPermalink } from "../../utils/purchase.js";
let { item } = $props();
let specValueText = $derived(
  item.productVariantSnapshot?.specValues?.map((specValue) => specValue.name + ": " + specValue.value).join(" / ")
);
let total = $derived.by(() => {
  const price = new Decimal(item.unitPrice || 0);
  const quantity = new Decimal(item.quantity || 1);
  return price.times(quantity).toNumber();
});
const permalink = $derived(productPermalink(item));
</script>

<div class="shop-order-item">
  {#if item.itemImageUrl}
    <img loading="lazy" decoding="async"
      src={getThumbnailUrl(item.itemImageUrl, 'M')}
      alt={item.itemTitle}
      class="shop-order-item__image"
    />
  {/if}
  <div class="shop-order-item__info">
    {#if permalink}
      <a href={permalink} target="_blank" rel="noopener noreferrer" class="shop-order-item__name">{item.itemTitle}</a>
    {:else}
      <span class="shop-order-item__name">{item.itemTitle}</span>
    {/if}
    <SubscriptionLineMeta
      productId={item.productId}
      variantId={item.productVariantId}
      snapshot={item.subscriptionMetadata}
      enabled={!!item.subscriptionMetadata}
    />
    {#if specValueText}
      <span class="shop-order-item__variant">{specValueText}</span>
    {/if}
    <span class="shop-order-item__quantity">x {item.quantity || 1}</span>
  </div>
  <span class="shop-order-item__price">
    {formatPrice(total)}
  </span>
</div>
