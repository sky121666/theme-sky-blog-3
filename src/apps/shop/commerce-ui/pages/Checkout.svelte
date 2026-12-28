<svelte:options
  customElement={{
    tag: 'shop-page-checkout',
    shadow: 'none',
    props: {
      contextId: { reflect: true, type: 'String', attribute: 'contextid' },
      csrfToken: { reflect: true, type: 'String', attribute: 'csrftoken' },
      authenticated: { reflect: true, type: 'String', attribute: 'authenticated' },
    },
  }}
/>

<script>
import { createCommerceScope } from "../lifecycle.js";
import { createQuery, createMutation, QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
import http from "../utils/http.js";
import { formatPrice } from "../utils/price";
import { fade } from "svelte/transition";
import CheckoutOrderItem from "./components/CheckoutOrderItem.svelte";
import AddressForm from "./components/AddressForm.svelte";
import Toaster from "../components/Toaster.svelte";
import { toast } from "../utils/toast.js";
import { get } from "svelte/store";
import i18n from "../i18n";
import { createTransactionApi, readHttpErrorBody } from "../utils/transactions.js";
import { resolveCheckoutAddressId } from "../utils/checkout-address.js";
let { contextId, csrfToken, authenticated } = $props();
const isAuthenticated = $derived(authenticated === "true");
const transactionApi = $derived(createTransactionApi({ authenticated, contextId, csrfToken }));
const queryClient = new QueryClient();
setQueryClientContext(queryClient);
const lifecycle = createCommerceScope(queryClient);
const contextQuery = createQuery(
  () => ({
    queryKey: ["shop:checkout:context", contextId],
    queryFn: async ({ signal }) => {
      return await transactionApi.context(signal);
    }
  }),
  () => queryClient
);
const addressQuery = createQuery(
  () => ({
    queryKey: ["shop:user:addresses"],
    queryFn: async ({ signal }) => {
      return await http.get("/apis/uc.api.ecommerce.halo.run/v1alpha1/user-addresses", { signal }).json();
    },
    enabled: isAuthenticated
  }),
  () => queryClient
);
let selectedAddressId = $state(void 0);
let addressSelectionContext = $state(void 0);
let addressSelectionInitialized = $state(false);
let discountCodeInput = $state("");
let discountCodeInitialized = $state(false);
$effect(() => {
  const data = contextQuery.data;
  const code = data?.calculateResult?.discountCode;
  if (!contextQuery.isFetching && data?.calculateResult && !discountCodeInitialized) {
    discountCodeInitialized = true;
    if (code) {
      discountCodeInput = code;
    }
  }
});
const myCouponsQuery = createQuery(
  () => ({
    queryKey: ["shop:coupons:mine"],
    queryFn: async ({ signal }) => {
      return await http.get("/shop/coupons/mine", { signal }).json();
    },
    enabled: isAuthenticated,
    staleTime: 3e4
  }),
  () => queryClient
);
const availableCoupons = $derived(
  (myCouponsQuery.data ?? []).filter((c) => c.status === "AVAILABLE")
);
let selectedCouponIds = $state([]);
let couponSelectionInitialized = $state(false);
let couponError = $state("");
const selectedHasNonCombinableCoupon = $derived(
  selectedCouponIds.some((sid) => {
    const coupon = availableCoupons.find((c) => c.id === sid);
    return coupon?.combineWithCoupons === false;
  })
);
$effect(() => {
  if (couponSelectionInitialized || contextQuery.isFetching) return;
  const data = contextQuery.data;
  if (data?.calculateResult) {
    selectedCouponIds = data.calculateResult.appliedCoupons?.map((c) => c.customerCouponId) ?? [];
    couponSelectionInitialized = true;
  }
});
function toggleCoupon(id) {
  if (checkoutBusy) return;
  couponError = "";
  const coupon = availableCoupons.find((c) => c.id === id);
  if (selectedCouponIds.includes(id)) {
    selectedCouponIds = selectedCouponIds.filter((i) => i !== id);
    return;
  }
  if (coupon?.combineWithCoupons === false) {
    if (selectedCouponIds.length > 0) {
      toast.info(get(i18n).t("checkout.couponSelectionReplaced"));
    }
    selectedCouponIds = [id];
    if (coupon?.combineWithOrderDiscount === false && hasDiscount) {
      couponError = get(i18n).t("checkout.couponDiscountCombinableError");
    }
    return;
  }
  if (selectedHasNonCombinableCoupon) {
    toast.info(get(i18n).t("checkout.couponSelectionReplaced"));
    selectedCouponIds = [id];
    if (coupon?.combineWithOrderDiscount === false && hasDiscount) {
      couponError = get(i18n).t("checkout.couponDiscountCombinableError");
    }
    return;
  }
  if (coupon?.combineWithOrderDiscount === false && hasDiscount) {
    couponError = get(i18n).t("checkout.couponDiscountCombinableError");
  }
  selectedCouponIds = [...selectedCouponIds, id];
}
function couponWillReplaceSelection(coupon) {
  return !selectedCouponIds.includes(coupon.id) && selectedCouponIds.length > 0 && (coupon.combineWithCoupons === false || selectedHasNonCombinableCoupon);
}
async function refreshCheckoutSummary() {
  const queryKey = ["shop:checkout:context", contextId];
  // The write has already succeeded. The query owns read errors and its GET-only
  // retry; never propagate a failed refresh to the mutation's rejection handler.
  await queryClient.invalidateQueries({ queryKey });
  return lifecycle.isActive() && queryClient.getQueryState(queryKey)?.status === "success";
}
const applyCouponsMutation = createMutation(
  () => ({
    mutationFn: async (ids) => {
      const body = { customerCouponIds: ids };
      return await http.put(`/apis/uc.api.ecommerce.halo.run/v1alpha1/checkout/${contextId}/coupons`, {
        signal: lifecycle.signal,
        json: body,
        headers: { "X-XSRF-TOKEN": csrfToken }
      }).json();
    },
    onSuccess: async (data, ids) => {
      if (!lifecycle.isActive()) return;
      const rejected = data.calculateResult?.rejectedCoupons ?? [];
      selectedCouponIds = [...ids];
      couponError = rejected.length > 0 ? get(i18n).t("checkout.couponPartialApply") : "";
      queryClient.setQueryData(["shop:checkout:context", contextId], data);
      if (!await refreshCheckoutSummary()) return;
      if (rejected.length > 0) {
        toast.warning(get(i18n).t("checkout.couponPartialApply"));
      } else {
        toast.success(get(i18n).t("checkout.couponApplySuccess"));
      }
    },
    onError: async (error) => {
      if (!lifecycle.isActive()) return;
      try {
        const body = await readHttpErrorBody(error);
        if (!lifecycle.isActive()) return;
        couponError = body?.detail || get(i18n).t("checkout.couponApplyError");
      } catch {
        if (!lifecycle.isActive()) return;
        couponError = get(i18n).t("checkout.couponApplyError");
      }
      if (!lifecycle.isActive()) return;
      toast.error(couponError);
    }
  }),
  () => queryClient
);
function applyCoupons() {
  if (isAuthenticated) void runCheckoutMutation(applyCouponsMutation, [...selectedCouponIds]);
}
const applyDiscountMutation = createMutation(
  () => ({
    mutationFn: async (code) => {
      return await http.post(`/shop/checkout/${contextId}/discount`, {
        signal: lifecycle.signal,
        json: { code },
        headers: { "X-XSRF-TOKEN": csrfToken }
      }).json();
    },
    onSuccess: async () => {
      if (!lifecycle.isActive()) return;
      discountCodeInput = "";
      if (await refreshCheckoutSummary()) toast.success(get(i18n).t("checkout.discountApplySuccess"));
    },
    onError: () => {
      if (!lifecycle.isActive()) return;
      toast.error(get(i18n).t("checkout.discountApplyError"));
    }
  }),
  () => queryClient
);
const removeDiscountMutation = createMutation(
  () => ({
    mutationFn: async () => {
      return await http.delete(`/shop/checkout/${contextId}/discount`, {
        signal: lifecycle.signal,
        headers: { "X-XSRF-TOKEN": csrfToken }
      }).json();
    },
    onSuccess: async () => {
      if (!lifecycle.isActive()) return;
      discountCodeInput = "";
      if (await refreshCheckoutSummary()) toast.success(get(i18n).t("checkout.discountRemoveSuccess"));
    },
    onError: () => {
      if (!lifecycle.isActive()) return;
      toast.error(get(i18n).t("checkout.discountRemoveError"));
    }
  }),
  () => queryClient
);
let checkoutActionPending = $state(false);
let checkoutSubmitting = $state(false);
let shippingPending = $state(false);
let shippingFailed = $state(false);
let shippingController;
let shippingSequence = 0;
let lastShippingPayload;
function cancelShipping() {
  shippingSequence++;
  shippingController?.abort();
  shippingController = undefined;
  if (shippingPending || shippingFailed) checkoutActionPending = false;
  shippingPending = shippingFailed = false;
}
lifecycle.signal.addEventListener("abort", cancelShipping, { once: true });
async function recalculateShipping(payload) {
  if (!lifecycle.isActive()) return;
  const sequence = ++shippingSequence;
  shippingController?.abort();
  shippingController = new AbortController();
  lastShippingPayload = payload;
  shippingPending = true;
  shippingFailed = false;
  // Serialize promotions and submission while still allowing another address choice.
  checkoutActionPending = true;
  try {
    const data = await transactionApi.recalculateShipping(payload, shippingController.signal);
    if (sequence !== shippingSequence || !lifecycle.isActive()) return;
    if (!data?.calculateResult) throw new Error("Missing shipping calculation");
    queryClient.setQueryData(["shop:checkout:context", contextId], data);
  } catch {
    if (sequence === shippingSequence) shippingFailed = true;
  } finally {
    if (sequence === shippingSequence) {
      shippingPending = false;
      checkoutActionPending = shippingFailed;
    }
  }
}
const checkoutBusy = $derived(
  checkoutActionPending || checkoutSubmitting || contextQuery.isFetching || !contextQuery.isSuccess
  || applyDiscountMutation.isPending || removeDiscountMutation.isPending || applyCouponsMutation.isPending
  || (isAuthenticated && myCouponsQuery.isFetching)
  || (isAuthenticated && contextQuery.data?.isShippingRequired
    && (addressQuery.isFetching || !addressQuery.isSuccess || !addressSelectionInitialized))
);
const addressDisabled = $derived(checkoutBusy && !shippingPending && !shippingFailed);
async function runCheckoutMutation(mutation, value) {
  if (checkoutBusy) return;
  checkoutActionPending = true;
  try {
    await mutation.mutateAsync(value);
  } catch {
    // Mutation callbacks preserve and report the failed input or refresh state.
  } finally {
    if (lifecycle.isActive()) checkoutActionPending = false;
  }
}
function handleCheckoutSubmit(event) {
  if (event.defaultPrevented || checkoutBusy) {
    event.preventDefault();
    return;
  }
  checkoutSubmitting = true;
  event.currentTarget.addEventListener('shop:submission-settled', () => {
    if (lifecycle.isActive()) checkoutSubmitting = false;
  }, { once: true, signal: lifecycle.signal });
}
function applyDiscount() {
  const code = discountCodeInput.trim();
  if (!code) return;
  void runCheckoutMutation(applyDiscountMutation, code);
}
function handleDiscountCodeKeydown(event) {
  if (event.key !== "Enter") return;
  event.preventDefault();
  applyDiscount();
}
function removeDiscount() {
  void runCheckoutMutation(removeDiscountMutation, void 0);
}
const hasDiscount = $derived(
  (contextQuery.data?.calculateResult?.discountAmount ?? 0) > 0
);
const discountLabel = $derived.by(() => {
  const result = contextQuery.data?.calculateResult;
  if (!result?.discountName) return get(i18n).t("payments.discount");
  return result.discountCode ? `${result.discountName} (${result.discountCode})` : result.discountName;
});
const appliedCoupons = $derived(
  contextQuery.data?.calculateResult?.appliedCoupons ?? []
);
const rejectedCoupons = $derived(
  contextQuery.data?.calculateResult?.rejectedCoupons ?? []
);
const hasCoupons = $derived(appliedCoupons.length > 0);
const rejectedCouponMap = $derived(
  new Map(rejectedCoupons.map((rc) => [rc.customerCouponId, rc]))
);
const hasCouponChanges = $derived.by(() => {
  const appliedIds = new Set(appliedCoupons.map((c) => c.customerCouponId));
  const selectedSet = new Set(selectedCouponIds);
  return appliedIds.size !== selectedSet.size || [...appliedIds].some((id) => !selectedSet.has(id));
});
function couponLabel(c) {
  return c.couponName ?? get(i18n).t("checkout.coupons");
}
function couponDescription(coupon) {
  const parts = [];
  if (coupon.calculationType === "AMOUNT") {
    parts.push(
      get(i18n).t("checkout.couponAmountOff", {
        amount: formatPrice(coupon.discountValue ?? 0)
      })
    );
  } else if (coupon.calculationType === "PERCENTAGE") {
    const percentage = get(i18n).t("checkout.couponPercentageOff", {
      value: coupon.discountValue ?? 0
    });
    parts.push(
      coupon.maxDiscountAmount ? `${percentage} (${get(i18n).t("checkout.couponMaxDiscount", {
        amount: formatPrice(coupon.maxDiscountAmount)
      })})` : percentage
    );
  }
  if (coupon.minOrderAmount) {
    parts.push(
      get(i18n).t("checkout.couponMinOrder", {
        amount: formatPrice(coupon.minOrderAmount)
      })
    );
  }
  return parts.join(" \xB7 ");
}
function formatCouponDate(value, locale) {
  return new Intl.DateTimeFormat(locale || void 0, {
    year: "numeric",
    month: "short",
    day: "numeric"
  }).format(new Date(value));
}
function rejectedCouponReason(coupon) {
  return coupon.reasonMessage || coupon.reasonCode || get(i18n).t("checkout.couponRejectedFallback");
}
$effect(() => {
  if (addressSelectionContext !== contextId) {
    cancelShipping();
    addressSelectionContext = contextId;
    addressSelectionInitialized = false;
    selectedAddressId = void 0;
  }
  if (addressSelectionInitialized || !isAuthenticated || !contextQuery.isSuccess || !addressQuery.isSuccess) return;
  const context = contextQuery.data;
  if (context?.id !== contextId) return;
  selectedAddressId = resolveCheckoutAddressId(addressQuery.data ?? [], context.selectedAddressId);
  addressSelectionInitialized = true;
  if (context.isShippingRequired && selectedAddressId !== (context.selectedAddressId ?? '')) {
    void recalculateShipping(selectedAddressId ? { selectedAddressId } : {});
  }
});
</script>

<Toaster richColors position="top-center" />

<div class="shop-entry">
  <div class="shop-entry__header">
    <h1 class="shop-entry__title">{$i18n.t('checkout.title')}</h1>
  </div>

  {#if contextQuery.isLoading}
    <div class="shop-empty">{$i18n.t('common.loading')}</div>
  {:else if contextQuery.isError && !contextQuery.data}
    <div class="shop-empty">
      <p class="shop-empty__title">{$i18n.t('checkout.contextLoadFailed')}</p>
      <button type="button" class="shop-btn shop-btn-secondary" onclick={() => contextQuery.refetch()}>{$i18n.t('common.retry')}</button>
    </div>
  {:else if contextQuery.data}
  <form action={`/shop/checkout/${contextId}/submit`} method="POST" class="shop-checkout" onsubmit={handleCheckoutSubmit} aria-busy={checkoutBusy}>
    <input type="hidden" name="_csrf" value={csrfToken} />

    {#if isAuthenticated && contextQuery.data?.isShippingRequired}
      <input type="hidden" name="saveAsNewAddress" value={!selectedAddressId} />
      <input type="hidden" name="selectedAddressId" value={selectedAddressId ?? ''} />
    {/if}

    {#each contextQuery.data?.items ?? [] as item, index}
      <input type="hidden" name="items[{index}].productVariantId" value={item.productVariant?.id} />
      <input type="hidden" name="items[{index}].quantity" value={item.quantity} />
      <!-- TODO: 选择配送方式 -->
      <!-- <input type="hidden" name="items[{index}].selectedShippingRateId" value=0 /> -->
    {/each}

    <div class="shop-checkout__form">
      {#if !isAuthenticated}
        <div class="shop-card">
          <h2 class="shop-card__title">{$i18n.t('checkout.email')}</h2>
          <div class="shop-form-group">
            <label class="shop-label" for="guest-email">{$i18n.t('checkout.email')}</label>
            <input class="shop-input" id="guest-email" type="email" name="email" required autocomplete="email" />
          </div>
          <p class="shop-tip">{$i18n.t('checkout.emailHelp')}</p>
          <p class="shop-tip">{$i18n.t('checkout.guestLoginPrompt')}</p>
        </div>
      {/if}
      {#if contextQuery.data?.isShippingRequired}
        <div class="shop-card">
          <h2 class="shop-card__title">{$i18n.t('checkout.shippingAddress')}</h2>
          {#if isAuthenticated && addressQuery.isError}
            <p role="alert">{$i18n.t('checkout.addressLoadFailed')}</p>
            <button type="button" class="shop-btn shop-btn-secondary" onclick={() => addressQuery.refetch()}>{$i18n.t('common.retry')}</button>
          {/if}
          {#if isAuthenticated && addressQuery.isLoading}
            {$i18n.t('common.loading')}
          {:else if !isAuthenticated || addressQuery.data}
            <div class="shop-address-form" in:fade={{ duration: 200 }}>
              {#if isAuthenticated}
              <div class="shop-form-group">
                <label class="shop-label" for="address-selector">
                  {$i18n.t('checkout.selectShippingAddress')}
                </label>
                <select
                  class="shop-select"
                  id="address-selector"
                  bind:value={selectedAddressId}
                  onchange={(event) => {
                    const value = event.currentTarget.value;
                    void recalculateShipping(value ? { selectedAddressId: Number(value) } : {});
                  }}
                  disabled={addressDisabled}
                >
                  {#each addressQuery.data ?? [] as address (address.id)}
                    <option value={address.id}>
                      {[address.lastName, address.firstName].filter(Boolean).join(' ')}
                      {address.contactPhone}
                      {[address.province, address.city, address.district, address.streetAddress]
                        .filter(Boolean)
                        .join('')}{address.isDefault ? $i18n.t('common.defaultAddressSuffix') : ''}
                    </option>
                  {/each}
                  <option value="">{$i18n.t('checkout.fillNewAddress')}</option>
                </select>
              </div>
              {/if}
              {#if !isAuthenticated || !selectedAddressId}
                <AddressForm disabled={addressDisabled}
                  onProvinceChange={(provinceCode) => recalculateShipping(provinceCode ? { provinceCode } : {})} />
              {/if}
            </div>
          {/if}
        </div>
      {/if}

      <div class="shop-card shop-checkout-discount-card">
        <h2 class="shop-card__title">{$i18n.t('checkout.discountCode')}</h2>
        <div class="shop-checkout-discount-card__controls">
          <input
            class="shop-input"
            type="text"
            bind:value={discountCodeInput}
            placeholder={$i18n.t('checkout.discountCodePlaceholder')}
            aria-label={$i18n.t('checkout.discountCode')}
            name="discountCode"
            autocomplete="off"
            spellcheck="false"
            onkeydown={handleDiscountCodeKeydown}
            readonly={checkoutBusy}
          />
          <button
            type="button"
            class="shop-btn shop-btn-secondary"
            disabled={checkoutBusy || !discountCodeInput.trim()}
            onclick={applyDiscount}
          >
            {#if applyDiscountMutation.isPending}
              <span class="shop-loading-spinner"></span>
            {:else}
              {$i18n.t('checkout.apply')}
            {/if}
          </button>
          {#if hasDiscount}
            <button
              type="button"
              class="shop-btn shop-btn-secondary"
              disabled={checkoutBusy}
              onclick={removeDiscount}
            >
              {#if removeDiscountMutation.isPending}
                <span class="shop-loading-spinner"></span>
              {:else}
                {$i18n.t('checkout.remove')}
              {/if}
            </button>
          {/if}
        </div>
        <p class="shop-checkout-discount-card__tip">{$i18n.t('checkout.discountTip')}</p>
      </div>

      {#if isAuthenticated}
      <div class="shop-card shop-checkout-discount-card">
        <h2 class="shop-card__title">{$i18n.t('checkout.coupons')}</h2>
        {#if myCouponsQuery.isLoading}
          <p class="shop-checkout-discount-card__state">{$i18n.t('common.loading')}</p>
        {:else if myCouponsQuery.isError}
          <p class="shop-checkout-discount-card__error shop-checkout-discount-card__state">
            {$i18n.t('checkout.couponLoadError')}
          </p>
          <div class="shop-checkout-discount-card__actions">
            <button
              type="button"
              class="shop-btn shop-btn-secondary"
              onclick={() => myCouponsQuery.refetch()}
            >
              {$i18n.t('checkout.retryCoupons')}
            </button>
          </div>
        {:else if availableCoupons.length === 0}
          <p class="shop-checkout-discount-card__tip">
            {hasCoupons ? $i18n.t('checkout.couponsAppliedOnly') : $i18n.t('checkout.couponsEmpty')}
          </p>
        {:else}
          <div class="shop-coupon-list">
            {#each availableCoupons as coupon (coupon.id)}
              {const isNonCombinable = $derived(coupon.combineWithCoupons === false)}
              {const isNonCombinableWithDiscount = $derived(coupon.combineWithOrderDiscount === false)}
              {const couponRejection = $derived(rejectedCouponMap.get(coupon.id))}
              {const willReplaceSelection = $derived(couponWillReplaceSelection(coupon))}
              <label
                class={[
                  'shop-coupon-item',
                  selectedCouponIds.includes(coupon.id) && 'shop-coupon-item--selected',
                  isNonCombinable && 'shop-coupon-item--non-combinable',
                  !!couponRejection && 'shop-coupon-item--rejected',
                ]}
              >
                <input
                  type="checkbox"
                  class="shop-coupon-item__checkbox"
                  checked={selectedCouponIds.includes(coupon.id)}
                  onchange={() => toggleCoupon(coupon.id)}
                  disabled={checkoutBusy}
                />
                <div class="shop-coupon-item__info">
                  <span class="shop-coupon-item__name">
                    {coupon.couponName}
                    {#if isNonCombinable}
                      <span class="shop-coupon-item__tag shop-coupon-item__tag--warn">
                        {$i18n.t('checkout.couponNotCombinableLabel')}
                      </span>
                    {/if}
                    {#if isNonCombinableWithDiscount}
                      <span class="shop-coupon-item__tag shop-coupon-item__tag--warn">
                        {$i18n.t('checkout.couponNotCombinableWithDiscountLabel')}
                      </span>
                    {/if}
                  </span>
                  {#if couponDescription(coupon)}
                    <span class="shop-coupon-item__desc">{couponDescription(coupon)}</span>
                  {/if}
                  {#if coupon.expiresAt}
                    <span class="shop-coupon-item__expires">
                      {$i18n.t('checkout.couponExpiresAt', {
                        date: formatCouponDate(coupon.expiresAt, $i18n.language),
                      })}
                    </span>
                  {/if}
                  {#if willReplaceSelection}
                    <span class="shop-coupon-item__notice">
                      {$i18n.t('checkout.couponSelectionWillReplace')}
                    </span>
                  {/if}
                  {#if couponRejection}
                    <span class="shop-coupon-item__error">
                      {rejectedCouponReason(couponRejection)}
                    </span>
                  {/if}
                </div>
              </label>
            {/each}
          </div>
          {#if couponError}
            <p class="shop-checkout-discount-card__error">{couponError}</p>
          {/if}
          <div class="shop-checkout-discount-card__actions">
            <button
              type="button"
              class="shop-btn shop-btn-secondary"
              disabled={checkoutBusy || !hasCouponChanges}
              onclick={applyCoupons}
            >
              {#if applyCouponsMutation.isPending}
                <span class="shop-loading-spinner"></span>
              {:else}
                {$i18n.t('checkout.apply')}
              {/if}
            </button>
          </div>
        {/if}
      </div>

      {/if}
      <div class="shop-card">
        <h2 class="shop-card__title">{$i18n.t('checkout.notes')}</h2>
        <div>
          <div class="shop-form-group">
            <textarea class="shop-textarea" name="customerNotes" id="customer-notes" rows="3"
            ></textarea>
          </div>
        </div>
      </div>
    </div>

    <div class="shop-checkout__summary">
      <div class="shop-card">
        <h2 class="shop-card__title">{$i18n.t('checkout.orderItems')}</h2>
        <div class="shop-order-items">
          {#each contextQuery.data?.items ?? [] as item}
            <CheckoutOrderItem {item} />
          {/each}
        </div>
      </div>

      <div class="shop-card">
        <h2 class="shop-card__title">{$i18n.t('checkout.summaryTitle')}</h2>
        <div class="shop-order-summary">
          <div class="shop-order-summary__row">
            <span>{$i18n.t('checkout.subtotal')}</span>
            <span>{formatPrice(contextQuery.data?.calculateResult?.originalTotalAmount || 0)}</span>
          </div>
          <div class="shop-order-summary__row">
            <span>{$i18n.t('checkout.shipping')}</span>
            {#if shippingPending}
              <span role="status">运费计算中…</span>
            {:else if shippingFailed}
              <span role="alert">运费计算失败
                <button type="button" class="shop-btn shop-btn-secondary" onclick={() => recalculateShipping(lastShippingPayload)}>{$i18n.t('common.retry')}</button>
              </span>
            {:else}
              <span>{formatPrice(contextQuery.data?.calculateResult?.shippingFeeAmount || 0)}</span>
            {/if}
          </div>
          {#if !shippingPending && !shippingFailed}
            {#each contextQuery.data?.calculateResult?.shippingDetails ?? [] as detail}
              <div class="shop-order-summary__row">
                <span>{[detail.shippingProfileName, detail.shippingZoneName].filter(Boolean).join(" · ")}</span>
                <span>{formatPrice(detail.shippingFee ?? 0)}</span>
              </div>
            {/each}
          {/if}
          {#if hasDiscount}
            <div class="shop-order-summary__row shop-order-summary__row--discount">
              <span>{discountLabel}</span>
              <span
                >-{formatPrice(
                  contextQuery.data?.calculateResult?.discountAmount || 0
                )}</span
              >
            </div>
          {/if}
          {#each appliedCoupons as coupon (coupon.customerCouponId)}
            <div class="shop-order-summary__row shop-order-summary__row--discount">
              <span>{couponLabel(coupon)}</span>
              <span>-{formatPrice(coupon.discountAmount ?? 0)}</span>
            </div>
          {/each}
          <div class="shop-divider"></div>
          <div class="shop-order-summary__row shop-order-summary__row--total">
            <span>{$i18n.t('checkout.payableTotal')}</span>
            <span>{shippingPending || shippingFailed ? "—" : formatPrice(contextQuery.data?.calculateResult?.payableAmount || 0)}</span>
          </div>
        </div>
      </div>

      <div class="shop-checkout__actions">
        {#if contextQuery.isError}
          <p role="alert">{$i18n.t('checkout.contextLoadFailed')}</p>
          <button type="button" class="shop-btn shop-btn-secondary" onclick={() => contextQuery.refetch()}>{$i18n.t('common.retry')}</button>
        {:else if checkoutBusy && !shippingFailed}
          <p role="status" aria-live="polite">{checkoutSubmitting ? $i18n.t('checkout.submitting') : $i18n.t('checkout.waitForUpdates')}</p>
        {/if}
        <button type="submit" class="shop-btn shop-btn-primary shop-btn-lg" disabled={checkoutBusy}>
          {$i18n.t('checkout.goToPay')}
        </button>
        <a href="/shop/cart" class="shop-btn shop-btn-secondary shop-btn-lg">
          {$i18n.t('checkout.backToCart')}
        </a>
      </div>
    </div>
  </form>
  {/if}
</div>
