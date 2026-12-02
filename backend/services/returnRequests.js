const mongoose = require("mongoose");

const RETURN_FIELDS = [
  "returnNumber", "orderId", "orderNumber", "orderItemId",
  "sellerId", "productId", "productName", "sellerName", "img",
  "variantId", "sku", "variantAttributes", "quantity", "deliveredAt",
  "returnEligibleUntil", "requestType", "reason", "description", "images",
  "status", "active", "sellerDecision", "sellerNote", "sellerReviewedAt",
  "adminDecision", "adminNote", "reviewedBy", "adminReviewedAt",
  "pickupAddress", "pickupScheduledAt", "returnTrackingNumber",
  "returnTrackingUrl", "pickedUpAt", "receivedAt", "inspectionStatus",
  "inspectionNote", "inspectedAt", "productCondition", "stockRestored",
  "currency", "paymentMethod", "maxRefundAmount", "refundAmount",
  "refundStatus", "refundMethod", "refundReference", "refundNote",
  "refundInitiatedAt", "refundedAt", "replacementStockReserved",
  "replacementTrackingNumber", "replacementTrackingUrl",
  "replacementShippedAt", "replacementEstimatedDeliveryAt",
  "replacementDeliveredAt", "createdAt", "updatedAt",
  "history"
];

function serializeReturnRequest(document) {
  if (!document) return null;

  const result = {};
  for (const field of RETURN_FIELDS) {
    if (document[field] !== undefined) result[field] = document[field];
  }

  result._id = String(document._id);
  result.orderId = String(document.orderId);
  result.orderItemId = String(document.orderItemId);
  result.sellerId = String(document.sellerId);
  result.productId = String(document.productId);
  result.reviewedBy = document.reviewedBy
    ? String(document.reviewedBy)
    : null;

  return result;
}

function returnCollection() {
  return mongoose.connection.collection("returnrequests");
}

async function listReturnRequests(filter, limit = 200) {
  const documents = await returnCollection()
    .find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .toArray();

  return documents.map(serializeReturnRequest);
}

module.exports = {
  listReturnRequests,
  returnCollection,
  serializeReturnRequest
};
