// ==========================================
// ORDER PRICING SERVICE
// ==========================================

const FREE_SHIPPING_THRESHOLD = 999;
const SHIPPING_PER_SELLER = 79;

// ==========================================
// MONEY HELPERS
// ==========================================

function pricingError(message) {
  return Object.assign(
    new Error(message),
    { status: 409 }
  );
}

function toPaise(value) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    throw pricingError("Invalid monetary amount");
  }

  const paise = Math.round(
    (value + Number.EPSILON) * 100
  );

  if (!Number.isSafeInteger(paise)) {
    throw pricingError("Monetary amount is too large");
  }

  return paise;
}

function fromPaise(value) {
  return value / 100;
}

// ==========================================
// ACTIVE ORDER ITEMS
// ==========================================

function getActiveItems(order) {
  return (order.items || []).filter(
    (item) => item.status !== "cancelled"
  );
}

// ==========================================
// CANCELLED ORDER ITEMS
// ==========================================

function getCancelledItems(order) {
  return (order.items || []).filter(
    (item) => item.status === "cancelled"
  );
}

// ==========================================
// CALCULATE ITEM TOTALS
// ==========================================

function calculateItemTotals(items) {
  let gross = 0;
  let gst = 0;

  const sellerIds = new Set();

  for (const item of items) {
    const itemGross = toPaise(item.subtotal);
    const itemGst = toPaise(item.gst ?? 0);

    if (itemGst > itemGross) {
      throw pricingError(
        "Item GST cannot exceed item subtotal"
      );
    }

    if (!item.sellerId) {
      throw pricingError(
        "Order item seller is missing"
      );
    }

    gross += itemGross;
    gst += itemGst;

    sellerIds.add(
      String(item.sellerId)
    );
  }

  return {
    gross,
    gst,
    subtotal: gross - gst,
    sellerCount: sellerIds.size
  };
}

// ==========================================
// CALCULATE SHIPPING
// ==========================================

function calculateShipping(
  grossAmount,
  sellerCount
) {
  if (
    !Number.isInteger(sellerCount) ||
    sellerCount < 0
  ) {
    throw pricingError(
      "Invalid seller count"
    );
  }

  if (sellerCount === 0) {
    return 0;
  }

  if (
    toPaise(grossAmount) >=
    toPaise(FREE_SHIPPING_THRESHOLD)
  ) {
    return 0;
  }

  return SHIPPING_PER_SELLER * sellerCount;
}

// ==========================================
// CALCULATE ADJUSTED ORDER PRICING
// ==========================================

function calculateAdjustedPricing(order) {
  if (
    !order ||
    !Array.isArray(order.items) ||
    !order.items.length
  ) {
    throw pricingError(
      "Invalid order items"
    );
  }

  const activeItems = getActiveItems(order);

  const cancelledItems =
    getCancelledItems(order);

  const originalTotal = toPaise(order.total);

  const originalShipping =
    toPaise(order.shipping);

  const originalSubtotal =
    toPaise(order.subtotal);

  const originalGst =
    toPaise(order.gst ?? 0);

  const originalItems =
    calculateItemTotals(order.items);

  // Validate original checkout snapshot.

  if (
    originalItems.gross + originalShipping !==
      originalTotal ||
    originalItems.gst !== originalGst ||
    originalItems.subtotal !== originalSubtotal
  ) {
    throw pricingError(
      "Original order pricing requires reconciliation"
    );
  }

  const active = calculateItemTotals(
    activeItems
  );

  const cancelled = calculateItemTotals(
    cancelledItems
  );

  let adjustedShipping = 0;

  if (activeItems.length) {
    if (!cancelledItems.length) {
      adjustedShipping = originalShipping;
    } else {
      const recalculatedShipping = toPaise(
        calculateShipping(
          fromPaise(active.gross),
          active.sellerCount
        )
      );

      // Never increase the original shipping
      // charge because an item was cancelled.

      adjustedShipping = Math.min(
        originalShipping,
        recalculatedShipping
      );
    }
  }

  const adjustedTotal =
    active.gross + adjustedShipping;

  if (adjustedTotal > originalTotal) {
    throw pricingError(
      "Adjusted total cannot exceed original total"
    );
  }

  const cancelledAmount =
    originalTotal - adjustedTotal;

  return {
    currency: order.currency || "INR",

    originalSubtotal:
      fromPaise(originalSubtotal),

    originalGst:
      fromPaise(originalGst),

    originalShipping:
      fromPaise(originalShipping),

    originalTotal:
      fromPaise(originalTotal),

    activeSubtotal:
      fromPaise(active.subtotal),

    activeGst:
      fromPaise(active.gst),

    activeGross:
      fromPaise(active.gross),

    adjustedShipping:
      fromPaise(adjustedShipping),

    adjustedTotal:
      fromPaise(adjustedTotal),

    cancelledProductAmount:
      fromPaise(cancelled.gross),

    cancelledGst:
      fromPaise(cancelled.gst),

    shippingReduction:
      fromPaise(
        originalShipping - adjustedShipping
      ),

    cancelledAmount:
      fromPaise(cancelledAmount),

    activeItemCount:
      activeItems.length,

    cancelledItemCount:
      cancelledItems.length,

    activeSellerCount:
      active.sellerCount,

    fullyCancelled:
      activeItems.length === 0,

    hasCancelledItems:
      cancelledItems.length > 0
  };
}

// ==========================================
// APPLY CANCELLATION PRICING
// ==========================================

function applyCancellationPricing(order) {
  if (order.paymentStatus === "paid") {
    throw pricingError(
      "Paid orders require a separate refund workflow"
    );
  }

  const pricing = calculateAdjustedPricing(
    order
  );

  if (!pricing.hasCancelledItems) {
    return pricing;
  }

  order.cancelledAmount =
    pricing.cancelledAmount;

  order.adjustedTotal =
    pricing.adjustedTotal;

  order.pricingAdjustedAt =
    new Date();

  return pricing;
}

// ==========================================
// GET FINAL PAYABLE AMOUNT
// ==========================================

function getFinalPayableAmount(order) {
  const pricing = calculateAdjustedPricing(
    order
  );

  if (!pricing.hasCancelledItems) {
    return pricing.originalTotal;
  }

  if (
    order.adjustedTotal == null ||
    order.cancelledAmount == null ||
    !order.pricingAdjustedAt
  ) {
    throw pricingError(
      "Cancellation pricing has not been reconciled"
    );
  }

  if (
    toPaise(order.adjustedTotal) !==
      toPaise(pricing.adjustedTotal) ||

    toPaise(order.cancelledAmount) !==
      toPaise(pricing.cancelledAmount)
  ) {
    throw pricingError(
      "Saved cancellation pricing is inconsistent"
    );
  }

  return pricing.adjustedTotal;
}

// ==========================================
// EXPORT SERVICE
// ==========================================

module.exports = {
  FREE_SHIPPING_THRESHOLD,
  SHIPPING_PER_SELLER,
  toPaise,
  fromPaise,
  getActiveItems,
  getCancelledItems,
  calculateItemTotals,
  calculateShipping,
  calculateAdjustedPricing,
  applyCancellationPricing,
  getFinalPayableAmount
};