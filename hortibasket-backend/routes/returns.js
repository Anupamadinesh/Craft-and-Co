import { Router } from "express";
import crypto from "crypto";

import Order from "../models/Order.js";

import ReturnRequest, {
  RETURN_WINDOW_DAYS,
  RETURN_REASONS
} from "../models/ReturnRequest.js";

import {
  protectCustomer
} from "../middleware/authMiddleware.js";

const router = Router();

const ID_PATTERN = /^[a-f\d]{24}$/i;

const RETURN_WINDOW_MS =
  RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000;

// ==========================================
// AUTHENTICATION
// ==========================================

router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

router.use(protectCustomer);

// ==========================================
// HELPERS
// ==========================================

class ReturnError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
  }
}

function handleError(res, error) {
  if (error.code === 11000) {
    return res.status(409).json({
      message:
        "A return or replacement request already exists for this item"
    });
  }

  if (error instanceof ReturnError) {
    return res.status(error.status).json({
      message: error.message
    });
  }

  if (error.name === "ValidationError") {
    return res.status(400).json({
      message: error.message
    });
  }

  if (error.name === "VersionError") {
    return res.status(409).json({
      message:
        "The return request has changed. Please refresh and try again."
    });
  }

  console.error("Customer return error:", error);

  return res.status(500).json({
    message: "Unable to process return request"
  });
}

function validId(value) {
  return (
    typeof value === "string" &&
    ID_PATTERN.test(value)
  );
}

function validDate(value) {
  return (
    value instanceof Date &&
    Number.isFinite(value.getTime())
  );
}

function validMoney(value) {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    Number.isSafeInteger(
      Math.round(value * 100)
    ) &&
    Math.abs(
      value * 100 - Math.round(value * 100)
    ) < 0.000001
  );
}

function generateReturnNumber() {
  return (
    "RT" +
    Date.now().toString(36).toUpperCase() +
    crypto
      .randomBytes(6)
      .toString("hex")
      .toUpperCase()
  );
}

function getPagination(query) {
  return {
    page: Math.min(
      10000,
      Math.max(
        1,
        parseInt(query.page, 10) || 1
      )
    ),

    limit: Math.min(
      50,
      Math.max(
        1,
        parseInt(query.limit, 10) || 20
      )
    )
  };
}

function getReturnDeadline(item) {
  if (!validDate(item.deliveredAt)) {
    return null;
  }

  return new Date(
    item.deliveredAt.getTime() +
    RETURN_WINDOW_MS
  );
}

// ==========================================
// PAYMENT CHECK
// ==========================================

function hasConfirmedPayment(order) {
  if (order.paymentStatus !== "paid") {
    return false;
  }

  if (order.paymentMethod === "online") {
    // Online payment is not enabled in the
    // current checkout implementation.
    return false;
  }

  if (order.paymentMethod !== "cod") {
    return false;
  }

  const activeItems = (order.items || []).filter(
    item => item.status !== "cancelled"
  );

  if (
    !activeItems.length ||
    !activeItems.every(
      item =>
        item.status === "delivered" &&
        item.sellerConfirmation === "confirmed" &&
        item.adminConfirmation === "confirmed"
    )
  ) {
    return false;
  }

  if (
    !validDate(order.paymentCollectedAt) ||
    !validDate(order.paymentVerifiedAt)
  ) {
    return false;
  }

  const collectedAt =
    order.paymentCollectedAt.getTime();

  const verifiedAt =
    order.paymentVerifiedAt.getTime();

  if (
    collectedAt > verifiedAt ||
    verifiedAt > Date.now()
  ) {
    return false;
  }

  const hasCancelledItems =
    (order.items || []).some(
      item => item.status === "cancelled"
    );

  let payable = order.total;

  if (hasCancelledItems) {
    if (
      !validMoney(order.total) ||
      !validMoney(order.adjustedTotal) ||
      !validMoney(order.cancelledAmount) ||
      !validDate(order.pricingAdjustedAt)
    ) {
      return false;
    }

    if (
      Math.round(order.adjustedTotal * 100) +
      Math.round(order.cancelledAmount * 100) !==
      Math.round(order.total * 100)
    ) {
      return false;
    }

    payable = order.adjustedTotal;
  }

  if (
    !validMoney(payable) ||
    !validMoney(order.paymentCollectedAmount) ||
    Math.round(payable * 100) !==
      Math.round(
        order.paymentCollectedAmount * 100
      )
  ) {
    return false;
  }

  const sellerEvidence = activeItems.every(
    item =>
      validDate(item.deliveredAt) &&
      validDate(item.codCollectionConfirmedAt) &&
      item.codCollectionConfirmedAt.getTime() >=
        item.deliveredAt.getTime() &&
      item.codCollectionConfirmedAt.getTime() <=
        collectedAt
  );

  const legacyAdminEvidence =
    Boolean(order.paymentVerifiedBy) &&
    typeof order.paymentReference === "string" &&
    Boolean(order.paymentReference.trim());

  return sellerEvidence || legacyAdminEvidence;
}

// ==========================================
// REFUND CALCULATION
// ==========================================

function calculateMaxRefund(item) {
  // Original order item subtotal includes GST.
  // Shipping charges are not included.

  if (
    !validMoney(item.subtotal) ||
    !validMoney(item.price) ||
    !Number.isSafeInteger(item.quantity) ||
    item.quantity < 1
  ) {
    throw new ReturnError(
      "Product pricing requires review"
    );
  }

  const expectedPaise = Math.round(
    item.price * item.quantity * 100
  );

  const actualPaise = Math.round(
    item.subtotal * 100
  );

  if (
    !Number.isSafeInteger(expectedPaise) ||
    expectedPaise !== actualPaise
  ) {
    throw new ReturnError(
      "Product refund amount requires review"
    );
  }

  return actualPaise / 100;
}

// ==========================================
// RETURN ELIGIBILITY
// ==========================================

function getEligibility(
  order,
  item,
  existingRequest,
  paymentConfirmed
) {
  const deadline = getReturnDeadline(item);

  const result = {
    orderItemId: String(item._id),

    productId: String(item.productId),

    productName: item.name,

    quantity: item.quantity,

    eligible: false,

    returnEligibleUntil: deadline,

    maxRefundAmount: null,

    availableActions: [],

    reason: "",

    existingRequest: existingRequest
      ? {
          _id: existingRequest._id,

          returnNumber:
            existingRequest.returnNumber,

          requestType:
            existingRequest.requestType,

          sellerDecision:
            existingRequest.sellerDecision,

          sellerNote:
            existingRequest.sellerNote,

          adminDecision:
            existingRequest.adminDecision,

          adminNote:
            existingRequest.adminNote,

          status: existingRequest.status,

          refundStatus:
            existingRequest.refundStatus
        }
      : null
  };

  if (existingRequest) {
    result.reason =
      "A return or replacement request already exists";

    return result;
  }

  if (item.status !== "delivered") {
    result.reason =
      "Return is available only after delivery";

    return result;
  }

  if (
    !deadline ||
    item.deliveredAt.getTime() > Date.now()
  ) {
    result.reason =
      "Delivery date requires review";

    return result;
  }

  if (Date.now() > deadline.getTime()) {
    result.reason =
      "The 7-day return period has expired";

    return result;
  }

  if (!paymentConfirmed) {
    result.reason =
      "Payment confirmation is required";

    return result;
  }

  try {
    result.maxRefundAmount =
      calculateMaxRefund(item);

  } catch (error) {
    result.reason = error.message;
    return result;
  }

  if (result.maxRefundAmount <= 0) {
    result.reason =
      "Product refund amount requires review";

    return result;
  }

  result.eligible = true;

  result.availableActions = [
    "return",
    "replacement"
  ];

  return result;
}

// ==========================================
// CUSTOMER RETURN SERIALIZATION
// ==========================================

function serializeReturn(request) {
  return {
    _id: request._id,

    returnNumber: request.returnNumber,

    orderId: request.orderId,

    orderNumber: request.orderNumber,

    orderItemId: request.orderItemId,

    productId: request.productId,

    productName: request.productName,

    sellerName: request.sellerName,

    img: request.img,

    variantId: request.variantId,

    sku: request.sku,

    variantAttributes:
      request.variantAttributes || {},

    quantity: request.quantity,

    deliveredAt: request.deliveredAt,

    returnEligibleUntil:
      request.returnEligibleUntil,

    requestType: request.requestType,

    reason: request.reason,

    description: request.description,

    images: request.images || [],

    status: request.status,

    active: request.active,

    sellerDecision: request.sellerDecision,

    sellerNote: request.sellerNote,

    sellerReviewedAt:
      request.sellerReviewedAt,

    adminDecision: request.adminDecision,

    adminNote: request.adminNote,

    adminReviewedAt:
      request.adminReviewedAt,

    rejectionReason:
      request.status === "rejected"
        ? request.adminNote || request.sellerNote
        : "",

    pickupAddress: request.pickupAddress,

    pickupScheduledAt:
      request.pickupScheduledAt,

    returnTrackingNumber:
      request.returnTrackingNumber,

    returnTrackingUrl:
      request.returnTrackingUrl,

    pickedUpAt: request.pickedUpAt,

    receivedAt: request.receivedAt,

    inspectionStatus:
      request.inspectionStatus,

    inspectionNote:
      request.inspectionNote,

    inspectedAt: request.inspectedAt,

    currency: request.currency || "INR",

    paymentMethod: request.paymentMethod,

    maxRefundAmount:
      request.maxRefundAmount,

    refundAmount: request.refundAmount,

    refundStatus: request.refundStatus,

    refundMethod: request.refundMethod,

    refundReference: request.refundReference,

    refundInitiatedAt:
      request.refundInitiatedAt,

    refundedAt: request.refundedAt,

    replacementTrackingNumber:
      request.replacementTrackingNumber,

    replacementTrackingUrl:
      request.replacementTrackingUrl,

    replacementShippedAt:
      request.replacementShippedAt,

    replacementEstimatedDeliveryAt:
      request.replacementEstimatedDeliveryAt,

    replacementDeliveredAt:
      request.replacementDeliveredAt,

    cancelledAt: request.cancelledAt,

    cancellationReason:
      request.cancellationReason,

    canCancel:
      request.status === "requested" &&
      request.sellerDecision === "pending" &&
      request.adminDecision === "pending",

    history: (request.history || []).map(
      entry => ({
        status: entry.status,
        message: entry.message,
        role: entry.role,
        createdAt: entry.createdAt
      })
    ),

    createdAt: request.createdAt,

    updatedAt: request.updatedAt
  };
}

// ==========================================
// GET RETURN POLICY
// GET /api/returns/policy
// ==========================================

router.get("/policy", (req, res) => {
  return res.json({
    returnWindowDays: RETURN_WINDOW_DAYS,

    requestTypes: [
      "return",
      "replacement"
    ],

    reasons: RETURN_REASONS,

    refundIncludesShipping: false,

    partialQuantitySupported: false
  });
});

// ==========================================
// CHECK ORDER RETURN ELIGIBILITY
// GET /api/returns/eligibility/:orderId
// ==========================================

router.get(
  "/eligibility/:orderId",
  async (req, res) => {
    try {
      const { orderId } = req.params;

      if (!validId(orderId)) {
        throw new ReturnError(
          "Invalid order ID",
          400
        );
      }

      const order = await Order.findOne({
        _id: orderId,
        customerId: req.customer._id
      }).lean();

      if (!order) {
        throw new ReturnError(
          "Order not found",
          404
        );
      }

      const requests = await ReturnRequest.find({
        orderId: order._id,
        customerId: req.customer._id
      })
        .select(
          "orderItemId returnNumber " +
          "requestType status refundStatus " +
          "sellerDecision adminDecision sellerNote adminNote"
        )
        .lean();

      const requestMap = new Map(
        requests.map(request => [
          String(request.orderItemId),
          request
        ])
      );

      const paymentConfirmed =
        hasConfirmedPayment(order);

      const items = (order.items || []).map(
        item =>
          getEligibility(
            order,
            item,
            requestMap.get(String(item._id)),
            paymentConfirmed
          )
      );

      return res.json({
        orderId: order._id,

        orderNumber: order.orderNumber,

        returnWindowDays: RETURN_WINDOW_DAYS,

        items
      });

    } catch (error) {
      return handleError(res, error);
    }
  }
);

// ==========================================
// CREATE RETURN / REPLACEMENT REQUEST
// POST /api/returns
// ==========================================

router.post("/", async (req, res) => {
  try {
    const {
      orderId,
      orderItemId,
      requestType,
      reason,
      description = ""
    } = req.body || {};

    if (
      !validId(orderId) ||
      !validId(orderItemId)
    ) {
      throw new ReturnError(
        "Invalid order or product ID",
        400
      );
    }

    if (
      !["return", "replacement"]
        .includes(requestType)
    ) {
      throw new ReturnError(
        "Select return or replacement",
        400
      );
    }

    if (!RETURN_REASONS.includes(reason)) {
      throw new ReturnError(
        "Select a valid return reason",
        400
      );
    }

    if (
      typeof description !== "string" ||
      description.trim().length > 1000
    ) {
      throw new ReturnError(
        "Description must not exceed 1000 characters",
        400
      );
    }

    if (
      reason === "other" &&
      description.trim().length < 10
    ) {
      throw new ReturnError(
        "Please describe the issue",
        400
      );
    }

    // Customer must own the original order.

    const order = await Order.findOne({
      _id: orderId,
      customerId: req.customer._id
    }).lean();

    if (!order) {
      throw new ReturnError(
        "Order not found",
        404
      );
    }

    const item = (order.items || []).find(
      entry =>
        String(entry._id) ===
        String(orderItemId)
    );

    if (!item) {
      throw new ReturnError(
        "Product not found in this order",
        404
      );
    }

    // Ensure the database unique index is ready.
    // Do not accept requests without duplicate
    // protection.

    await ReturnRequest.init();

    const existingRequest =
      await ReturnRequest.findOne({
        orderId: order._id,
        orderItemId: item._id
      }).lean();

    const eligibility = getEligibility(
      order,
      item,
      existingRequest,
      hasConfirmedPayment(order)
    );

    if (!eligibility.eligible) {
      throw new ReturnError(
        eligibility.reason
      );
    }

    const address = order.deliveryAddress;

    if (
      !address ||
      typeof address.name !== "string" ||
      address.name.trim().length < 2 ||
      typeof address.phone !== "string" ||
      !/^[6-9]\d{9}$/.test(address.phone) ||
      typeof address.address !== "string" ||
      address.address.trim().length < 6 ||
      typeof address.pincode !== "string" ||
      !/^[1-9]\d{5}$/.test(address.pincode)
    ) {
      throw new ReturnError(
        "Original delivery address requires review"
      );
    }

    const now = new Date();

    const request = await ReturnRequest.create({
      returnNumber: generateReturnNumber(),

      orderId: order._id,

      orderNumber: order.orderNumber,

      orderItemId: item._id,

      customerId: req.customer._id,

      sellerId: item.sellerId,

      productId: item.productId,

      productName: item.name,

      sellerName: item.sellerName || "Seller",

      img: item.img || "",

      variantId: item.variantId || "",

      sku: item.sku || "",

      variantAttributes:
        item.variantAttributes || {},

      quantity: item.quantity,

      deliveredAt: item.deliveredAt,

      returnEligibleUntil:
        eligibility.returnEligibleUntil,

      requestType,

      reason,

      description: description.trim(),

      images: [],

      status: "requested",

      active: true,

      pickupAddress: {
        name: address.name,
        phone: address.phone,
        address: address.address,
        pincode: address.pincode
      },

      currency: order.currency || "INR",

      paymentMethod: order.paymentMethod,

      maxRefundAmount:
        eligibility.maxRefundAmount,

      refundAmount: 0,

      refundStatus: "not_started",

      settlementStatus: "pending",

      history: [
        {
          status: "requested",

          message:
            requestType === "return"
              ? "Customer requested a return"
              : "Customer requested a replacement",

          updatedBy: req.customer._id,

          role: "customer",

          createdAt: now
        }
      ]
    });

    return res.status(201).json({
      message:
        requestType === "return"
          ? "Return request submitted successfully"
          : "Replacement request submitted successfully",

      returnRequest: serializeReturn(
        request.toObject({
          flattenMaps: true
        })
      )
    });

  } catch (error) {
    return handleError(res, error);
  }
});

// ==========================================
// GET CUSTOMER RETURN HISTORY
// GET /api/returns
// ==========================================

router.get("/", async (req, res) => {
  try {
    const { page, limit } =
      getPagination(req.query);

    const filter = {
      customerId: req.customer._id
    };

    if (req.query.orderId !== undefined) {
      if (!validId(req.query.orderId)) {
        throw new ReturnError(
          "Invalid order ID",
          400
        );
      }

      filter.orderId = req.query.orderId;
    }

    const [requests, total] = await Promise.all([
      ReturnRequest.find(filter)
        .sort({
          createdAt: -1,
          _id: -1
        })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      ReturnRequest.countDocuments(filter)
    ]);

    return res.json({
      returns: requests.map(serializeReturn),

      total,

      page,

      pages: Math.max(
        1,
        Math.ceil(total / limit)
      )
    });

  } catch (error) {
    return handleError(res, error);
  }
});

// ==========================================
// GET INDIVIDUAL RETURN DETAILS
// GET /api/returns/:id
// ==========================================

router.get("/:id", async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      throw new ReturnError(
        "Invalid return ID",
        400
      );
    }

    const request = await ReturnRequest.findOne({
      _id: req.params.id,
      customerId: req.customer._id
    }).lean();

    if (!request) {
      throw new ReturnError(
        "Return request not found",
        404
      );
    }

    return res.json(
      serializeReturn(request)
    );

  } catch (error) {
    return handleError(res, error);
  }
});

// ==========================================
// CANCEL CUSTOMER RETURN REQUEST
// PATCH /api/returns/:id/cancel
// ==========================================

router.patch(
  "/:id/cancel",
  async (req, res) => {
    try {
      if (!validId(req.params.id)) {
        throw new ReturnError(
          "Invalid return ID",
          400
        );
      }

      const {
        cancellationReason =
          "Cancelled by customer"
      } = req.body || {};

      if (
        typeof cancellationReason !== "string" ||
        cancellationReason.trim().length > 500
      ) {
        throw new ReturnError(
          "Invalid cancellation reason",
          400
        );
      }

      const request = await ReturnRequest.findOne({
        _id: req.params.id,
        customerId: req.customer._id
      });

      if (!request) {
        throw new ReturnError(
          "Return request not found",
          404
        );
      }

      if (
        request.status !== "requested" ||
        request.sellerDecision !== "pending" ||
        request.adminDecision !== "pending"
      ) {
        throw new ReturnError(
          "This return request can no longer be cancelled"
        );
      }

      const now = new Date();

      request.status = "cancelled";

      request.active = false;

      request.cancelledAt = now;

      request.cancellationReason =
        cancellationReason.trim() ||
        "Cancelled by customer";

      request.settlementStatus =
        "not_required";

      request.history.push({
        status: "cancelled",

        message: request.cancellationReason,

        updatedBy: req.customer._id,

        role: "customer",

        createdAt: now
      });

      await request.save();

      return res.json({
        message:
          "Return request cancelled successfully",

        returnRequest: serializeReturn(
          request.toObject({
            flattenMaps: true
          })
        )
      });

    } catch (error) {
      return handleError(res, error);
    }
  }
);

export default router;
