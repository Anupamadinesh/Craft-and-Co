function validAmount(value) {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0
  );
}

export function getOrderPricing(order) {
  const items = Array.isArray(order.items)
    ? order.items
    : [];

  const hasCancelledItems = items.some(
    item => item.status === "cancelled"
  );

  const allCancelled =
    items.length > 0 &&
    items.every(item => item.status === "cancelled");

  const originalTotal = validAmount(order.total)
    ? order.total
    : null;

  const validAdjustment =
    originalTotal !== null &&
    validAmount(order.adjustedTotal) &&
    validAmount(order.cancelledAmount) &&
    order.adjustedTotal <= originalTotal &&
    Boolean(order.pricingAdjustedAt) &&
    Math.round(order.adjustedTotal * 100) +
      Math.round(order.cancelledAmount * 100) ===
      Math.round(originalTotal * 100) &&
    (!allCancelled || order.adjustedTotal === 0);

  const finalTotal = hasCancelledItems
    ? validAdjustment
      ? order.adjustedTotal
      : null
    : originalTotal;

  return {
    originalTotal,
    finalTotal,
    hasCancelledItems,
    allCancelled,

    cancelledAmount:
      hasCancelledItems && validAdjustment
        ? order.cancelledAmount
        : null,

    adjustmentPending:
      hasCancelledItems && !validAdjustment
  };
}

export function getPaymentInformation(order) {
  const pricing = getOrderPricing(order);

  const activeItems = (order.items || []).filter(
    item => item.status !== "cancelled"
  );

  const allDelivered =
    activeItems.length > 0 &&
    activeItems.every(
      item => item.status === "delivered"
    );

  const hasDeliveredItems = activeItems.some(
    item => item.status === "delivered"
  );

  const collectedAmount =
    validAmount(order.paymentCollectedAmount)
      ? order.paymentCollectedAmount
      : null;

  const verified =
    order.paymentStatus === "paid" &&
    (
      order.paymentMethod === "online" ||
      (
        order.paymentMethod === "cod" &&
        Boolean(order.paymentVerifiedAt) &&
        Boolean(order.paymentCollectedAt) &&
        collectedAmount !== null &&
        pricing.finalTotal !== null &&
        Math.round(collectedAmount * 100) ===
          Math.round(pricing.finalTotal * 100)
      )
    );

  let label = "Payment unavailable";
  let message = "";

  if (order.paymentStatus === "refunded") {
    label = "Refunded";
    message = "Payment has been refunded.";

  } else if (order.paymentStatus === "failed") {
    label = "Payment failed";
    message = "Please contact support.";

  } else if (verified) {
    label = "Paid";
    message = "Your payment has been verified.";

  } else if (order.paymentStatus === "paid") {
    label = "Payment recorded";
    message = "Payment verification details are unavailable.";

  } else if (pricing.allCancelled) {
    label = "Not collected";
    message = "This order has been cancelled.";

  } else if (order.paymentMethod === "cod") {
    if (pricing.adjustmentPending) {
      label = "Amount under review";
      message = "The revised payment amount is awaiting confirmation.";

    } else if (allDelivered) {
      label = "Verification pending";
      message = "Delivery is complete. Payment verification is pending.";

    } else if (hasDeliveredItems) {
      label = "Collection pending";
      message = "Some products have been delivered. Payment records may still be updated.";

    } else {
      label = "Pay on delivery";
      message = "Pay the applicable amount when your products are delivered.";
    }

  } else if (order.paymentMethod === "online") {
    label = "Verification pending";
    message = "Online payment verification is pending.";

  } else {
    label = "Payment not selected";
    message = "Please contact support.";
  }

  return {
    label,
    message,
    verified,
    collectedAmount,
    collectedAt: order.paymentCollectedAt || null,
    verifiedAt: order.paymentVerifiedAt || null,
    ...pricing
  };
}