// ==========================================
// PLATFORM COMMISSION CONFIGURATION
// ==========================================

const PLATFORM_COMMISSION_RATE = 8.5;

// ==========================================
// MONEY HELPERS
// ==========================================

function roundMoney(value) {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    throw new Error("Invalid monetary amount");
  }

  return Math.round(
    (amount + Number.EPSILON) * 100
  ) / 100;
}

function validateAmount(value, fieldName) {
  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    throw new Error(
      `Missing ${fieldName}`
    );
  }

  const amount = Number(value);

  if (
    !Number.isFinite(amount) ||
    amount < 0
  ) {
    throw new Error(
      `Invalid ${fieldName}`
    );
  }

  return roundMoney(amount);
}

// ==========================================
// PAYMENT ELIGIBILITY
// ==========================================

function isPaymentVerified(order) {
  if (!order) {
    return false;
  }

  const validPaymentMethod = [
    "online",
    "cod"
  ].includes(order.paymentMethod);

  return (
    validPaymentMethod &&
    order.paymentStatus === "paid"
  );
}

// ==========================================
// GET SELLER ORDER ITEMS
// ==========================================

function getSellerItems(order, sellerId) {
  if (
    !order ||
    !Array.isArray(order.items) ||
    !sellerId
  ) {
    return [];
  }

  return order.items.filter(
    (item) =>
      String(item.sellerId) ===
      String(sellerId)
  );
}

// ==========================================
// PAYOUT BLOCK REASON
// ==========================================

function getPayoutBlockReason(
  order,
  sellerId
) {
  if (!order) {
    return "Order not found.";
  }

  const sellerItems = getSellerItems(
    order,
    sellerId
  );

  if (!sellerItems.length) {
    return "No items belong to this seller.";
  }

  const activeItems = sellerItems.filter(
    (item) =>
      item.status !== "cancelled"
  );

  if (!activeItems.length) {
    return "All seller items are cancelled.";
  }

  // Seller and admin must confirm
  // before fulfillment.

  const confirmationMissing =
    activeItems.some(
      (item) =>
        item.sellerConfirmation !==
          "confirmed" ||
        item.adminConfirmation !==
          "confirmed"
    );

  if (confirmationMissing) {
    return "Required order confirmations are missing.";
  }

  // All active seller items must
  // be delivered.

  const deliveryPending =
    activeItems.some(
      (item) =>
        item.status !== "delivered"
    );

  if (deliveryPending) {
    return "Seller deliveries are not completed.";
  }

  // Payment method validation.

  if (
    !["online", "cod"].includes(
      order.paymentMethod
    )
  ) {
    return "No valid payment method is recorded.";
  }

  if (order.paymentStatus === "refunded") {
    return "Customer payment has been refunded.";
  }

  if (order.paymentStatus === "failed") {
    return "Customer payment has failed.";
  }

  // COD payment verification.

  if (
    order.paymentMethod === "cod" &&
    order.paymentStatus !== "paid"
  ) {
    return "COD payment collection is awaiting verification.";
  }

  // Online payment verification.

  if (
    order.paymentMethod === "online" &&
    order.paymentStatus !== "paid"
  ) {
    return "Online payment is awaiting verification.";
  }

  if (!isPaymentVerified(order)) {
    return "Customer payment is not verified.";
  }

  return null;
}

// ==========================================
// GET ELIGIBLE SELLER ITEMS
// ==========================================

function getEligibleSellerItems(
  order,
  sellerId
) {
  const blockReason =
    getPayoutBlockReason(
      order,
      sellerId
    );

  if (blockReason) {
    return null;
  }

  return getSellerItems(
    order,
    sellerId
  ).filter(
    (item) =>
      item.status !== "cancelled"
  );
}

// ==========================================
// CALCULATE SELLER PAYOUT
// ==========================================

function calculatePayout(items) {
  if (
    !Array.isArray(items) ||
    items.length === 0
  ) {
    throw new Error(
      "No items available for payout calculation"
    );
  }

  const payableItems = items.filter(
    (item) =>
      item.status !== "cancelled"
  );

  let grossAmount = 0;
  let taxAmount = 0;

  for (const item of payableItems) {
    const subtotal = validateAmount(
      item.subtotal,
      "item subtotal"
    );

    const gst = validateAmount(
      item.gst ?? 0,
      "item GST"
    );

    if (gst > subtotal) {
      throw new Error(
        "Item GST cannot exceed subtotal"
      );
    }

    grossAmount += subtotal;
    taxAmount += gst;
  }

  grossAmount = roundMoney(
    grossAmount
  );

  taxAmount = roundMoney(
    taxAmount
  );

  // Commission is calculated on the
  // product amount excluding GST.

  const commissionBase = roundMoney(
    Math.max(
      0,
      grossAmount - taxAmount
    )
  );

  const commissionAmount = roundMoney(
    commissionBase *
      PLATFORM_COMMISSION_RATE /
      100
  );

  const payableAmount = roundMoney(
    Math.max(
      0,
      grossAmount - commissionAmount
    )
  );

  return {
    grossAmount,
    taxAmount,

    commissionRate:
      PLATFORM_COMMISSION_RATE,

    commissionBase,
    commissionAmount,
    payableAmount
  };
}

// ==========================================
// SELLER PAYOUT SUMMARY
// ==========================================

function getSellerPayoutSummary(
  order,
  sellerId
) {
  const sellerItems = getSellerItems(
    order,
    sellerId
  );

  const activeItems = sellerItems.filter(
    (item) =>
      item.status !== "cancelled"
  );

  const blockReason =
    getPayoutBlockReason(
      order,
      sellerId
    );

  const amounts = activeItems.length
    ? calculatePayout(activeItems)
    : {
        grossAmount: 0,
        taxAmount: 0,
        commissionRate:
          PLATFORM_COMMISSION_RATE,
        commissionBase: 0,
        commissionAmount: 0,
        payableAmount: 0
      };

  return {
    sellerId: String(sellerId),

    paymentMethod:
      order?.paymentMethod || "unknown",

    paymentStatus:
      order?.paymentStatus || "pending",

    paymentVerified:
      isPaymentVerified(order),

    totalItems: sellerItems.length,

    activeItems: activeItems.length,

    deliveredItems: activeItems.filter(
      (item) =>
        item.status === "delivered"
    ).length,

    eligible: !blockReason,

    eligibilityStatus: blockReason
      ? "blocked"
      : "eligible",

    blockReason,

    ...amounts,

    availableForPayout: blockReason
      ? 0
      : amounts.payableAmount
  };
}

// ==========================================
// EXPORTS
// ==========================================

module.exports = {
  PLATFORM_COMMISSION_RATE,
  roundMoney,
  isPaymentVerified,
  getSellerItems,
  getPayoutBlockReason,
  getEligibleSellerItems,
  calculatePayout,
  getSellerPayoutSummary
};