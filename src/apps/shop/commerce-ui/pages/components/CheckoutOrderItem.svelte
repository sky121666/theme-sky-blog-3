<script>
import { fade } from "svelte/transition";
import { getThumbnailUrl } from "../../utils/thumbnail";
import { formatPrice } from "../../utils/price";
import Decimal from "decimal.js";
import SubscriptionLineMeta from "./SubscriptionLineMeta.svelte";
import { productPermalink } from "../../utils/purchase.js";
let { item } = $props();
let imageUrl = $derived(item.productVariant?.imageUrl || item.product?.coverImageUrl);
let specValueText = $derived(
  item.productVariant?.specValues?.map((specValue) => specValue.name + ": " + specValue.value).join(" / ")
);
let total = $derived.by(() => {
  const price = new Decimal(item.price || 0);
  const quantity = new Decimal(item.quantity || 1);
  return price.times(quantity).toNumber();
});
const permalink = $derived(productPermalink(item.product));
</script>

<div class="shop-order-item" in:fade={{ duration: 200 }}>
  {#if imageUrl}
    <img loading="lazy" decoding="async"
      src={getThumbnailUrl(imageUrl, 'M')}
      alt={item.product?.title}
      class="shop-order-item__image"
    />
  {/if}
  <div class="shop-order-item__info">
    {#if permalink}
      <a href={permalink} target="_blank" rel="noopener noreferrer" class="shop-order-item__name">{item.product?.title}</a>
    {:else}
      <span class="shop-order-item__name">{item.product?.title}</span>
    {/if}
    <SubscriptionLineMeta
      productId={item.product?.id}
      variantId={item.productVariant?.id}
      enabled={item.product?.productType === 'SUBSCRIPTION'}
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
