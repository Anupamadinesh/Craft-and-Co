
const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "packed",
  "shipped",
  "delivered",
  "cancelled"
];

// ==========================================
// CONFIRMATION STATUSES
// ==========================================

const CONFIRMATION_STATUSES = [
  "pending",
  "confirmed",
  "rejected"
];

// ==========================================
// ORDER STATUS TRANSITIONS
// ==========================================

const ORDER_TRANSITIONS = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["packed", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: []
};

// ==========================================
// PAYMENT ELIGIBILITY
// ==========================================

function canFulfillOrder(order) {
  if (!order) return false;

  if (order.paymentMethod === "online") {
    return order.paymentStatus === "paid";
  }

  if (order.paymentMethod === "cod") {
    return ["pending", "paid"].includes(
      order.paymentStatus
    );
  }

  return false;
}

// ==========================================
// PAYMENT BLOCK REASON
// ==========================================

function getPaymentBlockReason(order) {
  if (canFulfillOrder(order)) {
    return "";
  }

  if (
    !order?.paymentMethod ||
    order.paymentMethod === "unpaid"
  ) {
    return "No payment method is recorded. Fulfillment is blocked.";
  }

  if (order.paymentStatus === "refunded") {
    return "Payment has been refunded.";
  }

  if (order.paymentStatus === "failed") {
    return "Payment has failed.";
  }

  if (order.paymentMethod === "online") {
    return "Online payment has not been verified.";
  }

  return "Order is not eligible for fulfillment.";
}

// ==========================================
// SELLER CONFIRMATION
// ==========================================

function canSellerConfirm(order, item) {
  if (!order || !item) return false;

  return (
    canFulfillOrder(order) &&
    item.status === "pending" &&
    (item.sellerConfirmation || "pending") === "pending" &&
    (item.adminConfirmation || "pending") === "pending"
  );
}

// ==========================================
// ADMIN CONFIRMATION
// ==========================================

function canAdminConfirm(order, item) {
  if (!order || !item) return false;

  return (
    canFulfillOrder(order) &&
    item.status === "pending" &&
    item.sellerConfirmation === "confirmed" &&
    (item.adminConfirmation || "pending") === "pending"
  );
}

// ==========================================
// CHECK BOTH CONFIRMATIONS
// ==========================================

function hasRequiredConfirmations(item) {
  if (!item) return false;

  return (
    item.sellerConfirmation === "confirmed" &&
    item.adminConfirmation === "confirmed"
  );
}

// ==========================================
// CANCELLATION ELIGIBILITY
// ==========================================

function canCancelItem(item) {
  if (!item) return false;

  return [
    "pending",
    "confirmed",
    "packed"
  ].includes(item.status);
}

// ==========================================
// SELLER SHIPMENT STATUS UPDATE
// ==========================================

function canUpdateItemStatus(
  order,
  item,
  nextStatus
) {
  if (!order || !item) return false;

  if (!ORDER_STATUSES.includes(nextStatus)) {
    return false;
  }

  const currentStatus =
    item.status || "pending";

  if (nextStatus === "cancelled") {
    return canCancelItem(item);
  }

  // Seller cannot directly confirm fulfillment.
  // Admin confirmation must happen separately.
  if (
    nextStatus === "pending" ||
    nextStatus === "confirmed"
  ) {
    return false;
  }

  if (!canFulfillOrder(order)) {
    return false;
  }

  if (!hasRequiredConfirmations(item)) {
    return false;
  }

  const allowedTransitions =
    ORDER_TRANSITIONS[currentStatus] || [];

  return allowedTransitions.includes(
    nextStatus
  );
}

// ==========================================
// AVAILABLE SELLER ACTIONS
// ==========================================

function getSellerActions(order, item) {
  if (!order || !item) return [];

  const actions = [];

  if (canSellerConfirm(order, item)) {
    actions.push("seller_confirm");
  }

  const transitions =
    ORDER_TRANSITIONS[item.status || "pending"] || [];

  for (const status of transitions) {
    if (
      canUpdateItemStatus(
        order,
        item,
        status
      )
    ) {
      actions.push(status);
    }
  }

  return actions;
}

// ==========================================
// AVAILABLE ADMIN ACTIONS
// ==========================================

function getAdminActions(order, item) {
  if (!order || !item) return [];

  const actions = [];

  if (canAdminConfirm(order, item)) {
    actions.push("admin_confirm");
  }

  return actions;
}

// ==========================================
// CUSTOMER-FRIENDLY ITEM STATUS
// ==========================================

function getItemDisplayStatus(item) {
  if (!item) return "Order placed";

  switch (item.status) {
    case "cancelled":
      return "Cancelled";

    case "delivered":
      return "Delivered";

    case "shipped":
      return "Shipped";

    case "packed":
      return "Packed";

    case "confirmed":
      return "Order confirmed";
  }

  if (
    item.sellerConfirmation === "rejected" ||
    item.adminConfirmation === "rejected"
  ) {
    return "Order rejected";
  }

  if (hasRequiredConfirmations(item)) {
    return "Order confirmed";
  }

  if (item.sellerConfirmation === "confirmed") {
    return "Awaiting admin approval";
  }

  return "Awaiting seller confirmation";
}

// ==========================================
// OVERALL ORDER STATUS
// ==========================================

function getOrderStatus(items) {
  if (!Array.isArray(items) || !items.length) {
    return "pending";
  }

  const activeItems = items.filter(
    (item) => item.status !== "cancelled"
  );

  if (!activeItems.length) {
    return "cancelled";
  }

  const statuses = activeItems.map(
    (item) => item.status || "pending"
  );

  if (
    statuses.every(
      (status) => status === "delivered"
    )
  ) {
    return "delivered";
  }

  if (
    statuses.every(
      (status) =>
        status === "shipped" ||
        status === "delivered"
    )
  ) {
    return "shipped";
  }

  if (
    statuses.every(
      (status) => status === "confirmed"
    )
  ) {
    return "confirmed";
  }

  if (
    statuses.some(
      (status) =>
        [
          "confirmed",
          "packed",
          "shipped",
          "delivered"
        ].includes(status)
    )
  ) {
    return "processing";
  }

  return "pending";
}

// ==========================================
// EXPORT WORKFLOW FUNCTIONS
// ==========================================

module.exports = {
  ORDER_STATUSES,
  CONFIRMATION_STATUSES,
  ORDER_TRANSITIONS,
  getOrderStatus,
  canFulfillOrder,
  getPaymentBlockReason,
  canSellerConfirm,
  canAdminConfirm,
  hasRequiredConfirmations,
  canCancelItem,
  canUpdateItemStatus,
  getSellerActions,
  getAdminActions,
  getItemDisplayStatus
};
