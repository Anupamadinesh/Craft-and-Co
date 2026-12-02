const express = require("express");
const mongoose = require("mongoose");

const Product = require("../models/Product");
const Order = require("../models/Order");
const Seller = require("../models/Seller");
const Category = require("../models/Category");
const Payout = require("../models/Payout");

const {
  adjustSellerStock
} = require("../services/inventoryService");

const {
  protect,
  allowRoles
} = require("../middleware/authMiddleware");

const {
  ORDER_STATUSES,
  getOrderStatus,
  canFulfillOrder,
  getPaymentBlockReason,
  canSellerConfirm,
  canUpdateItemStatus,
  hasRequiredConfirmations,
  getSellerActions,
  getItemDisplayStatus
} = require("../services/orderWorkflow");

const {
  PLATFORM_COMMISSION_RATE,
  calculatePayout,
  getEligibleSellerItems
} = require("../services/payouts");

const {
  applyCancellationPricing,
  getFinalPayableAmount
} = require("../services/orderPricing");

const {
  listReturnRequests,
  returnCollection,
  serializeReturnRequest
} = require("../services/returnRequests");

const router = express.Router();

router.use(protect, allowRoles("seller"));

// ==========================================
// COMMON HELPERS
// ==========================================

function roundMoney(value) {
  return Math.round(
    (Number(value) + Number.EPSILON) * 100
  ) / 100;
}

function workflowError(message, status = 409) {
  return Object.assign(new Error(message), {
    status
  });
}

function getSellerItems(order, sellerId) {
  return (order.items || []).filter(
    item => String(item.sellerId) === String(sellerId)
  );
}

function getActiveItems(items) {
  return items.filter(
    item => item.status !== "cancelled"
  );
}

function validDate(value) {
  return (
    value instanceof Date &&
    Number.isFinite(value.getTime())
  );
}

function serializePayoutItems(items) {
  return items.map(item => ({
    productId: String(item.productId),
    name: item.name,
    img: item.img || "",
    variantId: item.variantId || "",
    sku: item.sku || "",
    variantAttributes: item.variantAttributes || {},
    quantity: item.quantity,
    subtotal: item.subtotal,
    gst: item.gst || 0,
    status: item.status || "pending"
  }));
}

function getRecordedAmounts(payout) {
  return {
    grossAmount: payout.grossAmount,
    taxAmount: payout.taxAmount,
    commissionRate: payout.commissionRate,
    commissionBase: payout.commissionBase,
    commissionAmount: payout.commissionAmount,
    payableAmount: payout.payableAmount
  };
}

// ==========================================
// COD COLLECTION HELPERS
// ==========================================

function hasSellerCollectionConfirmation(item) {
  const confirmedAt = item.codCollectionConfirmedAt;

  return (
    item.status === "delivered" &&
    hasRequiredConfirmations(item) &&
    validDate(confirmedAt) &&
    validDate(item.deliveredAt) &&
    confirmedAt.getTime() >=
      item.deliveredAt.getTime() &&
    confirmedAt.getTime() <= Date.now()
  );
}

function allSellerCollectionsConfirmed(order) {
  const activeItems = getActiveItems(
    order.items || []
  );

  return (
    activeItems.length > 0 &&
    activeItems.every(
      hasSellerCollectionConfirmation
    )
  );
}

// ==========================================
// COMPLETE COD PAYMENT
// ==========================================

function completeCodPayment(order, now) {
  if (
    order.paymentMethod !== "cod" ||
    order.paymentStatus !== "pending"
  ) {
    return false;
  }

  if (!allSellerCollectionsConfirmed(order)) {
    return false;
  }

  const finalAmount = getFinalPayableAmount(order);

  if (
    !Number.isFinite(finalAmount) ||
    finalAmount < 0
  ) {
    throw workflowError(
      "Unable to calculate final COD payable amount."
    );
  }

  const activeItems = getActiveItems(
    order.items || []
  );

  const latestCollection = Math.max(
    ...activeItems.map(item =>
      item.codCollectionConfirmedAt.getTime()
    )
  );

  order.paymentCollectedAt =
    new Date(latestCollection);

  order.paymentCollectedAmount =
    finalAmount;

  // This records seller-confirmed collection,
  // not independent admin verification.

  order.paymentVerifiedAt = now;

  order.paymentVerifiedBy = null;

  order.paymentReference = "";

  order.paymentVerificationNote =
    "COD collection confirmed by seller delivery.";

  order.paymentStatus = "paid";

  return true;
}

// ==========================================
// CUSTOMER PAYMENT VERIFICATION
// ==========================================

function isCustomerPaymentVerified(order) {
  if (order.paymentStatus !== "paid") {
    return false;
  }

  if (order.paymentMethod === "online") {
    return true;
  }

  if (order.paymentMethod !== "cod") {
    return false;
  }

  const activeItems = getActiveItems(
    order.items || []
  );

  if (
    !activeItems.length ||
    activeItems.some(
      item =>
        item.status !== "delivered" ||
        !hasRequiredConfirmations(item)
    )
  ) {
    return false;
  }

  let expectedAmount;

  try {
    expectedAmount = getFinalPayableAmount(order);
  } catch {
    return false;
  }

  const collectedAt = new Date(
    order.paymentCollectedAt
  ).getTime();

  const verifiedAt = new Date(
    order.paymentVerifiedAt
  ).getTime();

  const validPaymentRecord =
    Boolean(order.paymentCollectedAt) &&
    Boolean(order.paymentVerifiedAt) &&
    Number.isFinite(collectedAt) &&
    Number.isFinite(verifiedAt) &&
    collectedAt <= verifiedAt &&
    verifiedAt <= Date.now() &&
    Number.isFinite(order.paymentCollectedAmount) &&
    order.paymentCollectedAmount >= 0 &&
    Number.isFinite(expectedAmount) &&
    expectedAmount >= 0 &&
    Math.round(order.paymentCollectedAmount * 100) ===
      Math.round(expectedAmount * 100);

  if (!validPaymentRecord) {
    return false;
  }

  // New seller-confirmed COD records.

  const sellerConfirmed =
    allSellerCollectionsConfirmed(order) &&
    activeItems.every(
      item =>
        item.codCollectionConfirmedAt.getTime() <=
        collectedAt
    );

  if (sellerConfirmed) {
    return true;
  }

  // Preserve existing admin-verified records.

  return (
    Boolean(order.paymentVerifiedBy) &&
    Boolean(
      String(order.paymentReference || "").trim()
    )
  );
}

// ==========================================
// SELLER PAYOUTS
// ==========================================

router.get("/payouts", async (req, res) => {
  try {
    const sellerId = new mongoose.Types.ObjectId(
      req.user.id
    );

    const [orders, payouts] = await Promise.all([
      Order.find({
        "items.sellerId": sellerId
      })
        .sort({ createdAt: -1 })
        .lean(),

      Payout.find({
        sellerId,
        status: "paid"
      })
        .sort({ paidAt: -1 })
        .lean()
    ]);

    const payoutsByOrderId = new Map(
      payouts.map(payout => [
        String(payout.orderId),
        payout
      ])
    );

    const rows = [];

    const summary = {
      eligibleAmount: 0,
      paidAmount: 0,
      pendingAmount: 0,
      awaitingPaymentAmount: 0,
      awaitingDeliveryAmount: 0,
      blockedAmount: 0
    };

    for (const order of orders) {
      const orderId = String(order._id);

      const sellerItems = getSellerItems(
        order,
        sellerId
      );

      const activeItems = getActiveItems(
        sellerItems
      );

      const payout = payoutsByOrderId.get(orderId);

      // Preserve completed payout history.

      if (payout) {
        const amounts = getRecordedAmounts(payout);

        rows.push({
          orderId,
          orderNumber: payout.orderNumber,
          createdAt: order.createdAt,

          customerName:
            order.deliveryAddress?.name || "Customer",

          items: serializePayoutItems(activeItems),

          ...amounts,

          currency: payout.currency || "INR",

          paymentMethod:
            payout.customerPaymentMethod ||
            order.paymentMethod,

          paymentStatus:
            payout.customerPaymentStatus ||
            order.paymentStatus,

          status: "paid",
          eligible: false,
          blockReason: null,
          paidAt: payout.paidAt,

          settlementMethod:
            payout.settlementMethod || "",

          paymentReference:
            payout.paymentReference || ""
        });

        summary.paidAmount += amounts.payableAmount;
        summary.eligibleAmount += amounts.payableAmount;

        payoutsByOrderId.delete(orderId);

        continue;
      }

      // Fully cancelled seller items
      // are not eligible for payouts.

      if (!activeItems.length) {
        continue;
      }

      const amounts = calculatePayout(activeItems);

      const allDelivered = activeItems.every(
        item => item.status === "delivered"
      );

      const allConfirmed = activeItems.every(
        item => hasRequiredConfirmations(item)
      );

      const validPaymentMethod = [
        "cod",
        "online"
      ].includes(order.paymentMethod);

      const paymentVerified =
        isCustomerPaymentVerified(order);

      const eligibleItems =
        getEligibleSellerItems(order, sellerId);

      let status = "blocked";
      let blockReason = null;

      if (!validPaymentMethod) {
        blockReason =
          "No valid payment method recorded.";

      } else if (
        ["failed", "refunded"].includes(
          order.paymentStatus
        )
      ) {
        blockReason =
          "Customer payment failed or was refunded.";

      } else if (!allDelivered) {
        status = "awaiting_delivery";

        blockReason =
          "All seller items must be delivered.";

      } else if (!allConfirmed) {
        blockReason =
          "Required order confirmations are missing.";

      } else if (!paymentVerified) {
        status = "awaiting_payment";

        blockReason =
          order.paymentMethod === "cod"
            ? "Awaiting COD collection confirmation."
            : "Awaiting online payment verification.";

      } else if (!eligibleItems) {
        blockReason =
          "Order is not eligible for settlement.";

      } else {
        status = "pending";
      }

      rows.push({
        orderId,
        orderNumber: order.orderNumber,
        createdAt: order.createdAt,

        customerName:
          order.deliveryAddress?.name || "Customer",

        items: serializePayoutItems(activeItems),

        ...amounts,

        currency: order.currency || "INR",

        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        paymentVerified,

        status,
        eligible: status === "pending",
        blockReason,

        paidAt: null,
        settlementMethod: "",
        paymentReference: ""
      });

      if (status === "pending") {
        summary.pendingAmount += amounts.payableAmount;
        summary.eligibleAmount += amounts.payableAmount;

      } else if (status === "awaiting_payment") {
        summary.awaitingPaymentAmount +=
          amounts.payableAmount;

      } else if (status === "awaiting_delivery") {
        summary.awaitingDeliveryAmount +=
          amounts.payableAmount;

      } else {
        summary.blockedAmount +=
          amounts.payableAmount;
      }
    }

    // Preserve historical settlements even
    // if the original order is unavailable.

    for (const payout of payoutsByOrderId.values()) {
      const amounts = getRecordedAmounts(payout);

      rows.push({
        orderId: String(payout.orderId),
        orderNumber: payout.orderNumber,
        createdAt: payout.createdAt,
        customerName: "Customer",
        items: [],

        ...amounts,

        currency: payout.currency || "INR",

        paymentMethod:
          payout.customerPaymentMethod || "unknown",

        paymentStatus:
          payout.customerPaymentStatus || "unknown",

        status: "paid",
        eligible: false,
        blockReason: null,
        paidAt: payout.paidAt,

        settlementMethod:
          payout.settlementMethod || "",

        paymentReference:
          payout.paymentReference || ""
      });

      summary.paidAmount += amounts.payableAmount;
      summary.eligibleAmount += amounts.payableAmount;
    }

    rows.sort(
      (a, b) =>
        new Date(b.createdAt || 0) -
        new Date(a.createdAt || 0)
    );

    const roundedSummary = Object.fromEntries(
      Object.entries(summary).map(
        ([key, value]) => [key, roundMoney(value)]
      )
    );

    return res.json({
      commissionRate: PLATFORM_COMMISSION_RATE,
      currency: "INR",
      summary: roundedSummary,
      payouts: rows
    });

  } catch (error) {
    console.error("Get seller payouts error:", error);

    return res.status(500).json({
      message: "Unable to load seller payouts"
    });
  }
});

// ==========================================
// SELLER CATEGORIES
// ==========================================

router.get("/categories", async (req, res) => {
  try {
    const categories = await Category.find({
      active: true
    })
      .sort({ sortOrder: 1, name: 1 })
      .select("slug name")
      .lean();

    return res.json(
      categories.map(category => ({
        id: category.slug,
        name: category.name
      }))
    );

  } catch (error) {
    console.error(
      "Get seller categories error:",
      error
    );

    return res.status(500).json({
      message: "Unable to load categories"
    });
  }
});

// ==========================================
// SERIALIZE SELLER ORDER
// ==========================================

function serializeSellerOrder(order, sellerId) {
  const items = getSellerItems(order, sellerId);

  const activeItems = getActiveItems(items);

  const originalSubtotal = roundMoney(
    items.reduce(
      (sum, item) =>
        sum + Number(item.subtotal || 0),
      0
    )
  );

  const activeSubtotal = roundMoney(
    activeItems.reduce(
      (sum, item) =>
        sum + Number(item.subtotal || 0),
      0
    )
  );

  const cancelledSubtotal = roundMoney(
    originalSubtotal - activeSubtotal
  );

  const hasCancelledItems = items.some(
    item => item.status === "cancelled"
  );

  const codCollectionConfirmed =
    order.paymentMethod === "cod" &&
    activeItems.length > 0 &&
    activeItems.every(
      hasSellerCollectionConfirmation
    );

  return {
    _id: order._id,
    orderNumber: order.orderNumber,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,

    deliveryAddress: order.deliveryAddress,

    items: items.map(item => ({
      ...item,

      sellerConfirmation:
        item.sellerConfirmation || "pending",

      adminConfirmation:
        item.adminConfirmation || "pending",

      availableActions:
        getSellerActions(order, item).filter(
          action =>
            !(
              action === "cancelled" &&
              order.paymentStatus === "paid"
            )
        ),

      displayStatus:
        getItemDisplayStatus(item)
    })),

    // Seller-specific product totals.

    subtotal: originalSubtotal,
    total: originalSubtotal,
    activeSubtotal,
    cancelledSubtotal,

    adjustedTotal:
      hasCancelledItems ? activeSubtotal : null,

    cancelledAmount:
      hasCancelledItems ? cancelledSubtotal : null,

    pricingAdjustedAt:
      hasCancelledItems
        ? order.pricingAdjustedAt || null
        : null,

    orderStatus: getOrderStatus(items),

    overallOrderStatus: order.orderStatus,

    paymentEligible: canFulfillOrder(order),

    paymentBlockReason:
      getPaymentBlockReason(order),

    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,

    paymentVerified:
      isCustomerPaymentVerified(order),

    paymentVerifiedAt:
      order.paymentVerifiedAt || null,

    codCollectionConfirmed,

    currency: order.currency || "INR"
  };
}

// ==========================================
// GET ALL SELLER ORDERS
// ==========================================

router.get("/orders", async (req, res) => {
  try {
    const orders = await Order.find({
      "items.sellerId": req.user.id
    })
      .sort({ createdAt: -1 })
      .lean();

    return res.json(
      orders.map(order =>
        serializeSellerOrder(order, req.user.id)
      )
    );

  } catch (error) {
    console.error("Get seller orders error:", error);

    return res.status(500).json({
      message: "Unable to load seller orders"
    });
  }
});

// ==========================================
// GET SINGLE SELLER ORDER
// ==========================================

router.get("/orders/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: "Invalid order ID"
      });
    }

    const order = await Order.findOne({
      _id: req.params.id,
      "items.sellerId": req.user.id
    }).lean();

    if (!order) {
      return res.status(404).json({
        message: "Order not found"
      });
    }

    return res.json(
      serializeSellerOrder(order, req.user.id)
    );

  } catch (error) {
    console.error("Get seller order error:", error);

    return res.status(500).json({
      message: "Unable to load order"
    });
  }
});

// ==========================================
// SELLER CONFIRM ORDER
// ==========================================

router.patch("/orders/:id/confirm", (req, res) => {
  return updateSellerOrder(
    req,
    res,
    "seller_confirm"
  );
});

// ==========================================
// UPDATE SELLER ORDER STATUS
// ==========================================

router.patch("/orders/:id/status", (req, res) => {
  const { status } = req.body || {};

  if (
    status === "confirmed" ||
    status === "seller_confirm"
  ) {
    return updateSellerOrder(
      req,
      res,
      "seller_confirm"
    );
  }

  if (
    !ORDER_STATUSES.includes(status) ||
    status === "pending"
  ) {
    return res.status(400).json({
      message: "Invalid order status"
    });
  }

  return updateSellerOrder(req, res, status);
});

// ==========================================
// COMMON SELLER ORDER UPDATE SERVICE
// ==========================================

async function updateSellerOrder(req, res, action) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({
      message: "Invalid order ID"
    });
  }

  const reason = req.body?.cancellationReason ?? "";

  if (
    typeof reason !== "string" ||
    reason.length > 500
  ) {
    return res.status(400).json({
      message: "Invalid cancellation reason"
    });
  }

  let session;

  try {
    session = await mongoose.startSession();

    let response;

    await session.withTransaction(async () => {
      const order = await Order.findOne({
        _id: req.params.id,
        "items.sellerId": req.user.id
      }).session(session);

      if (!order) {
        throw workflowError("Order not found", 404);
      }

      const sellerItems = getSellerItems(
        order,
        req.user.id
      );

      const activeItems = getActiveItems(sellerItems);

      if (
        !activeItems.length &&
        action !== "cancelled"
      ) {
        throw workflowError(
          "This seller's items are cancelled."
        );
      }

      // COD pending is allowed.
      // Online payment must be paid.

      if (
        action !== "cancelled" &&
        !canFulfillOrder(order)
      ) {
        throw workflowError(
          getPaymentBlockReason(order) ||
          "Payment is not eligible for fulfillment."
        );
      }

      const now = new Date();

      // ====================================
      // SELLER CONFIRMATION
      // ====================================

      if (action === "seller_confirm") {
        const pendingItems = activeItems.filter(
          item =>
            item.sellerConfirmation !== "confirmed"
        );

        const invalidItem = pendingItems.find(
          item => !canSellerConfirm(order, item)
        );

        if (invalidItem) {
          throw workflowError(
            "Only pending items can be accepted by the seller."
          );
        }

        for (const item of pendingItems) {
          item.sellerConfirmation = "confirmed";
          item.sellerConfirmedAt = now;

          // Item remains pending until
          // admin approval.
        }

      } else {
        // ==================================
        // SHIPMENT AND CANCELLATION
        // ==================================

        const targetItems = activeItems.filter(
          item => item.status !== action
        );

        // Paid orders require refund workflow.

        if (
          action === "cancelled" &&
          targetItems.length &&
          order.paymentStatus === "paid"
        ) {
          throw workflowError(
            "Paid orders require admin refund review before cancellation."
          );
        }

        // Prevent cancellation after collection
        // has already been recorded.

        if (
          action === "cancelled" &&
          targetItems.length &&
          (
            order.paymentCollectedAt ||
            order.paymentCollectedAmount != null ||
            order.paymentVerifiedAt ||
            targetItems.some(
              item => item.codCollectionConfirmedAt
            )
          )
        ) {
          throw workflowError(
            "Payment collection has been recorded. Admin review is required."
          );
        }

        // ==================================
        // COD COLLECTION CONFIRMATION
        // ==================================

        if (
          action === "delivered" &&
          targetItems.length &&
          order.paymentMethod === "cod" &&
          order.paymentStatus === "pending"
        ) {
          if (
            req.body?.collectionConfirmed !== true
          ) {
            throw workflowError(
              "Confirm that the full COD amount due for your shipment has been collected.",
              400
            );
          }

          // Ensure final order pricing is valid
          // before recording delivery.

          getFinalPayableAmount(order);
        }

        // Validate all status transitions.

        for (const item of targetItems) {
          if (
            !canUpdateItemStatus(
              order,
              item,
              action
            )
          ) {
            if (
              action !== "cancelled" &&
              !hasRequiredConfirmations(item)
            ) {
              throw workflowError(
                "Seller and admin confirmation are required before shipment."
              );
            }

            throw workflowError(
              `Cannot change an item from ${item.status} to ${action}`
            );
          }

          if (
            action === "shipped" &&
            !String(item.trackingNumber || "").trim()
          ) {
            throw workflowError(
              "Save a tracking number before shipping."
            );
          }
        }

        // ==================================
        // APPLY ORDER STATUS CHANGES
        // ==================================

        for (const item of targetItems) {
          if (action === "cancelled") {
            // Restore reserved stock once.

            if (item.stockReserved) {
              await adjustSellerStock(
                req.user.id,
                item.productId,
                "add",
                item.quantity,
                {
                  session,

                  variantId:
                    item.variantId || undefined
                }
              );

              item.stockReserved = false;
            }

            item.cancelledAt = now;
            item.cancellationReason = reason.trim();
          }

          if (action === "packed") {
            item.packedAt = now;
          }

          if (action === "shipped") {
            item.shippedAt = now;
          }

          if (action === "delivered") {
            item.deliveredAt = now;

            if (
              order.paymentMethod === "cod" &&
              order.paymentStatus === "pending" &&
              req.body?.collectionConfirmed === true
            ) {
              item.codCollectionConfirmedAt = now;
            }
          }

          item.status = action;
        }

        // ==================================
        // CANCELLATION PRICING INTEGRATION
        // ==================================

        if (
          action === "cancelled" &&
          targetItems.length
        ) {
          applyCancellationPricing(order);
        }
      }

      // ======================================
      // RECALCULATE OVERALL ORDER STATUS
      // ======================================

      order.orderStatus = getOrderStatus(order.items);

      // ======================================
      // COMPLETE COD PAYMENT
      // ======================================

      // Multi-seller orders become paid only
      // when all remaining active items have
      // been delivered and collection confirmed.

      if (
        action === "delivered" ||
        action === "cancelled"
      ) {
        completeCodPayment(order, new Date());
      }

      // Stock restoration, cancellation pricing,
      // payment and status are saved together.

      await order.save({ session });

      response = serializeSellerOrder(
        order.toObject({
          flattenMaps: true
        }),
        req.user.id
      );
    });

    return res.json(response);

  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({
        message: error.message
      });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({
        message: error.message
      });
    }

    console.error(
      "Update seller order error:",
      error
    );

    return res.status(500).json({
      message: "Unable to update order status"
    });

  } finally {
    if (session) {
      await session.endSession();
    }
  }
}

// ==========================================
// UPDATE SHIPMENT TRACKING
// ==========================================

router.patch(
  "/orders/:id/tracking",
  async (req, res) => {
    const {
      trackingNumber,
      trackingUrl = ""
    } = req.body || {};

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: "Invalid order ID"
      });
    }

    if (
      typeof trackingNumber !== "string" ||
      typeof trackingUrl !== "string" ||
      trackingNumber.trim().length > 100 ||
      trackingUrl.trim().length > 2048
    ) {
      return res.status(400).json({
        message: "Invalid tracking details"
      });
    }

    const number = trackingNumber.trim();
    const url = trackingUrl.trim();

    if (!number) {
      return res.status(400).json({
        message: "Tracking number is required"
      });
    }

    if (url) {
      try {
        const parsed = new URL(url);

        if (
          parsed.protocol !== "https:" ||
          parsed.username ||
          parsed.password
        ) {
          throw new Error("Invalid URL");
        }

      } catch {
        return res.status(400).json({
          message: "Enter a valid HTTPS tracking URL"
        });
      }
    }

    let session;

    try {
      session = await mongoose.startSession();

      let response;

      await session.withTransaction(async () => {
        const order = await Order.findOne({
          _id: req.params.id,
          "items.sellerId": req.user.id
        }).session(session);

        if (!order) {
          throw workflowError("Order not found", 404);
        }

        if (!canFulfillOrder(order)) {
          throw workflowError(
            getPaymentBlockReason(order) ||
            "Payment is not eligible for fulfillment."
          );
        }

        const sellerItems = getSellerItems(
          order,
          req.user.id
        );

        const editableItems = sellerItems.filter(
          item =>
            ["packed", "shipped"].includes(
              item.status
            ) &&
            hasRequiredConfirmations(item)
        );

        if (!editableItems.length) {
          throw workflowError(
            "Tracking requires seller and admin approval and packed or shipped items."
          );
        }

        for (const item of editableItems) {
          item.trackingNumber = number;
          item.trackingUrl = url;
        }

        await order.save({ session });

        response = serializeSellerOrder(
          order.toObject({
            flattenMaps: true
          }),
          req.user.id
        );
      });

      return res.json(response);

    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({
          message: error.message
        });
      }

      console.error(
        "Update seller tracking error:",
        error
      );

      return res.status(500).json({
        message: "Unable to update tracking details"
      });

    } finally {
      if (session) {
        await session.endSession();
      }
    }
  }
);

// ==========================================
// SELLER SALES OVERVIEW
// ==========================================

router.get("/sales", async (req, res) => {
  try {
    const allowedRanges = new Set([7, 30, 90]);

    const requestedRange = Number(req.query.range);

    const range = allowedRanges.has(requestedRange)
      ? requestedRange
      : 30;

    const now = new Date();

    const startDate = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() - range + 1
      )
    );

    const sellerId = new mongoose.Types.ObjectId(
      req.user.id
    );

    const [result] = await Order.aggregate([
      {
        $match: {
          "items.sellerId": sellerId,

          createdAt: {
            $gte: startDate,
            $lte: now
          }
        }
      },

      {
        $project: {
          createdAt: 1,
          orderNumber: 1,

          deliveryAddress: {
            name: "$deliveryAddress.name"
          },

          items: {
            $filter: {
              input: "$items",
              as: "item",

              cond: {
                $and: [
                  {
                    $eq: [
                      "$$item.sellerId",
                      sellerId
                    ]
                  },
                  {
                    $ne: [
                      {
                        $ifNull: [
                          "$$item.status",
                          "pending"
                        ]
                      },
                      "cancelled"
                    ]
                  }
                ]
              }
            }
          }
        }
      },

      {
        $match: {
          "items.0": {
            $exists: true
          }
        }
      },

      {
        $facet: {
          // ================================
          // SALES SUMMARY
          // ================================

          summary: [
            {
              $unwind: "$items"
            },
            {
              $group: {
                _id: "$_id",

                orderValue: {
                  $sum: "$items.subtotal"
                },

                deliveredValue: {
                  $sum: {
                    $cond: [
                      {
                        $eq: [
                          "$items.status",
                          "delivered"
                        ]
                      },
                      "$items.subtotal",
                      0
                    ]
                  }
                },

                unitsOrdered: {
                  $sum: "$items.quantity"
                },

                active: {
                  $max: {
                    $cond: [
                      {
                        $in: [
                          {
                            $ifNull: [
                              "$items.status",
                              "pending"
                            ]
                          },
                          ["delivered", "cancelled"]
                        ]
                      },
                      0,
                      1
                    ]
                  }
                }
              }
            },
            {
              $group: {
                _id: null,

                orderCount: {
                  $sum: 1
                },

                activeOrders: {
                  $sum: "$active"
                },

                unitsOrdered: {
                  $sum: "$unitsOrdered"
                },

                orderValue: {
                  $sum: "$orderValue"
                },

                deliveredValue: {
                  $sum: "$deliveredValue"
                }
              }
            },
            {
              $project: {
                _id: 0
              }
            }
          ],

          // ================================
          // SALES TIMELINE
          // ================================

          timeline: [
            {
              $unwind: "$items"
            },
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: "%Y-%m-%d",
                    date: "$createdAt",
                    timezone: "UTC"
                  }
                },

                orderValue: {
                  $sum: "$items.subtotal"
                },

                deliveredValue: {
                  $sum: {
                    $cond: [
                      {
                        $eq: [
                          "$items.status",
                          "delivered"
                        ]
                      },
                      "$items.subtotal",
                      0
                    ]
                  }
                },

                orderIds: {
                  $addToSet: "$_id"
                }
              }
            },
            {
              $project: {
                _id: 0,
                date: "$_id",
                orderValue: 1,
                deliveredValue: 1,

                orderCount: {
                  $size: "$orderIds"
                }
              }
            },
            {
              $sort: {
                date: 1
              }
            }
          ],

          // ================================
          // TOP SELLING PRODUCTS
          // ================================

          topProducts: [
            {
              $unwind: "$items"
            },
            {
              $group: {
                _id: "$items.productId",

                name: {
                  $first: "$items.name"
                },

                unitsOrdered: {
                  $sum: "$items.quantity"
                },

                orderValue: {
                  $sum: "$items.subtotal"
                }
              }
            },
            {
              $sort: {
                orderValue: -1
              }
            },
            {
              $limit: 5
            },
            {
              $project: {
                _id: 0,

                productId: {
                  $toString: "$_id"
                },

                name: 1,
                unitsOrdered: 1,
                orderValue: 1
              }
            }
          ],

          // ================================
          // RECENT ORDERS
          // ================================

          recentOrders: [
            {
              $unwind: "$items"
            },
            {
              $group: {
                _id: "$_id",

                orderNumber: {
                  $first: "$orderNumber"
                },

                createdAt: {
                  $first: "$createdAt"
                },

                customerName: {
                  $first: "$deliveryAddress.name"
                },

                orderValue: {
                  $sum: "$items.subtotal"
                },

                items: {
                  $push: {
                    productId: "$items.productId",
                    name: "$items.name",
                    quantity: "$items.quantity",

                    status: {
                      $ifNull: [
                        "$items.status",
                        "pending"
                      ]
                    }
                  }
                }
              }
            },
            {
              $sort: {
                createdAt: -1
              }
            },
            {
              $limit: 10
            },
            {
              $project: {
                _id: {
                  $toString: "$_id"
                },

                orderNumber: 1,
                createdAt: 1,
                customerName: 1,
                orderValue: 1,
                items: 1
              }
            }
          ]
        }
      }
    ]);

    return res.json({
      range,

      summary: result?.summary?.[0] || {
        orderCount: 0,
        activeOrders: 0,
        unitsOrdered: 0,
        orderValue: 0,
        deliveredValue: 0
      },

      timeline: result?.timeline || [],

      topProducts: result?.topProducts || [],

      recentOrders: result?.recentOrders || []
    });

  } catch (error) {
    console.error("Get seller sales error:", error);

    return res.status(500).json({
      message: "Unable to load sales overview"
    });
  }
});

// ==========================================
// SELLER DASHBOARD STATISTICS
// ==========================================

router.get("/stats", async (req, res) => {
  try {
    const [
      products,
      active,
      lowStock,
      outOfStock,
      recentProducts
    ] = await Promise.all([
      Product.countDocuments({
        sellerId: req.user.id
      }),

      Product.countDocuments({
        sellerId: req.user.id,
        status: "approved",
        active: true
      }),

      Product.countDocuments({
        sellerId: req.user.id,

        stock: {
          $gt: 0,
          $lt: 5
        }
      }),

      Product.countDocuments({
        sellerId: req.user.id,
        stock: 0
      }),

      Product.find({
        sellerId: req.user.id
      })
        .sort({ createdAt: -1 })
        .limit(5)
        .select(
          "name price stock status active createdAt"
        )
        .lean()
    ]);

    return res.json({
      products,
      active,
      lowStock,
      outOfStock,
      recentProducts
    });

  } catch (error) {
    console.error("Get seller stats error:", error);

    return res.status(500).json({
      message: "Unable to load dashboard"
    });
  }
});

// ==========================================
// GET SELLER PROFILE
// ==========================================

router.get("/profile", async (req, res) => {
  try {
    const seller = await Seller.findById(
      req.user.id
    ).select(
      "ownerName shopName mobile email gstin state shipPrefixes codPrefixes days status"
    );

    if (!seller) {
      return res.status(404).json({
        message: "Seller not found"
      });
    }

    return res.json(seller);

  } catch (error) {
    console.error("Get seller profile error:", error);

    return res.status(500).json({
      message: "Unable to load seller profile"
    });
  }
});

// ==========================================
// UPDATE SELLER PROFILE
// ==========================================

router.put("/profile", async (req, res) => {
  try {
    const fields = [
      "ownerName",
      "shopName",
      "email",
      "gstin",
      "state",
      "shipPrefixes",
      "codPrefixes",
      "days"
    ];

    const updates = {};

    const body = req.body || {};

    for (const field of fields) {
      if (body[field] !== undefined) {
        if (typeof body[field] !== "string") {
          return res.status(400).json({
            message: `${field} must be a string`
          });
        }

        updates[field] = body[field].trim();
      }
    }

    if (updates.email) {
      updates.email = updates.email.toLowerCase();
    }

    const seller = await Seller.findByIdAndUpdate(
      req.user.id,

      {
        $set: updates
      },

      {
        new: true,
        runValidators: true
      }
    ).select(
      "ownerName shopName mobile email gstin state shipPrefixes codPrefixes days status"
    );

    if (!seller) {
      return res.status(404).json({
        message: "Seller not found"
      });
    }

    return res.json(seller);

  } catch (error) {
    console.error(
      "Update seller profile error:",
      error
    );

    return res.status(500).json({
      message: "Unable to save seller profile"
    });
  }
});

// ==========================================
// EXPORT ROUTER
// ==========================================

router.get("/returns", async (req, res) => {
  try {
    const filter = {
      sellerId: new mongoose.Types.ObjectId(req.user.id)
    };

    if (typeof req.query.status === "string" && req.query.status !== "all") {
      filter.status = req.query.status;
    }

    if (["return", "replacement"].includes(req.query.requestType)) {
      filter.requestType = req.query.requestType;
    }

    const returns = await listReturnRequests(filter);
    return res.json({ returns, total: returns.length });
  } catch (error) {
    console.error("Get seller returns error:", error);
    return res.status(500).json({ message: "Unable to load return requests" });
  }
});

router.patch("/returns/:returnId/review", async (req, res) => {
  try {
    const { returnId } = req.params;
    const { decision, note = "" } = req.body || {};

    if (!mongoose.isValidObjectId(returnId)) {
      return res.status(400).json({ message: "Invalid return request ID" });
    }

    if (!["accepted", "rejected"].includes(decision)) {
      return res.status(400).json({ message: "Choose accept or reject" });
    }

    if (typeof note !== "string" || note.trim().length > 500) {
      return res.status(400).json({ message: "Note must be 500 characters or fewer" });
    }

    const now = new Date();
    const nextStatus = decision === "accepted" ? "seller_reviewed" : "rejected";
    const update = {
      $set: {
        sellerDecision: decision,
        sellerNote: note.trim(),
        sellerReviewedAt: now,
        status: nextStatus,
        active: decision === "accepted",
        updatedAt: now
      },
      $push: {
        history: {
          status: nextStatus,
          message: note.trim() || (decision === "accepted" ? "Seller accepted the request" : "Seller rejected the request"),
          updatedBy: new mongoose.Types.ObjectId(req.user.id),
          role: "seller",
          createdAt: now
        }
      },
      $inc: { __v: 1 }
    };

    const result = await returnCollection().updateOne(
      {
        _id: new mongoose.Types.ObjectId(returnId),
        sellerId: new mongoose.Types.ObjectId(req.user.id),
        status: "requested",
        sellerDecision: "pending"
      },
      update
    );

    if (!result.matchedCount) {
      return res.status(404).json({ message: "Pending return request not found for this seller" });
    }

    const updated = await returnCollection().findOne({
      _id: new mongoose.Types.ObjectId(returnId),
      sellerId: new mongoose.Types.ObjectId(req.user.id)
    });

    return res.json({ returnRequest: serializeReturnRequest(updated) });
  } catch (error) {
    console.error("Review seller return error:", error);
    return res.status(500).json({ message: "Unable to update return request" });
  }
});

router.patch("/returns/:returnId/progress", async (req, res) => {
  const sellerId = new mongoose.Types.ObjectId(req.user.id);

  try {
    const { returnId } = req.params;
    const { action } = req.body || {};

    if (!mongoose.isValidObjectId(returnId)) {
      return res.status(400).json({ message: "Invalid return request ID" });
    }

    const id = new mongoose.Types.ObjectId(returnId);
    const collection = returnCollection();
    const request = await collection.findOne({ _id: id, sellerId });

    if (!request) {
      return res.status(404).json({ message: "Return request not found" });
    }

    const now = new Date();
    let fields;
    let nextStatus;
    let message;
    let reserveReplacementStock = false;

    if (action === "inspect_return") {
      const { productCondition, note = "" } = req.body || {};
      if (!["return", "replacement"].includes(request.requestType) || request.status !== "approved") {
        return res.status(409).json({ message: "Only an approved request can be received and inspected" });
      }
      if (!["resellable", "damaged", "unusable"].includes(productCondition)) {
        return res.status(400).json({ message: "Choose the returned item's condition" });
      }
      if (typeof note !== "string" || note.trim().length > 500) {
        return res.status(400).json({ message: "Inspection note must be 500 characters or fewer" });
      }
      nextStatus = "inspected";
      message = note.trim() || `Returned item inspected: ${productCondition}`;
      fields = {
        status: nextStatus,
        receivedAt: now,
        inspectedAt: now,
        inspectionStatus: productCondition === "resellable" ? "passed" : "failed",
        productCondition,
        inspectionNote: note.trim(),
        updatedAt: now
      };
    } else if (action === "dispatch_replacement") {
      const { trackingNumber, trackingUrl = "", estimatedDeliveryAt } = req.body || {};
      if (request.requestType !== "replacement" || request.status !== "inspected" || request.inspectionStatus !== "passed") {
        return res.status(409).json({ message: "Only an approved replacement that passed inspection can be shipped" });
      }
      if (typeof trackingNumber !== "string" || !trackingNumber.trim() || trackingNumber.trim().length > 100) {
        return res.status(400).json({ message: "Enter a valid replacement tracking number" });
      }
      if (typeof trackingUrl !== "string" || trackingUrl.length > 2048) {
        return res.status(400).json({ message: "Invalid tracking link" });
      }
      if (trackingUrl.trim()) {
        try {
          const url = new URL(trackingUrl.trim());
          if (url.protocol !== "https:" || url.username || url.password) throw new Error();
        } catch {
          return res.status(400).json({ message: "Tracking link must be a valid HTTPS URL" });
        }
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(estimatedDeliveryAt || "")) {
        return res.status(400).json({ message: "Enter an estimated delivery date" });
      }
      const estimatedDate = new Date(`${estimatedDeliveryAt}T23:59:59.999Z`);
      if (!Number.isFinite(estimatedDate.getTime()) || estimatedDate.toISOString().slice(0, 10) !== estimatedDeliveryAt || estimatedDeliveryAt < now.toISOString().slice(0, 10)) {
        return res.status(400).json({ message: "Estimated delivery date cannot be in the past" });
      }
      nextStatus = "replacement_shipped";
      message = `Replacement shipped. Estimated delivery: ${estimatedDeliveryAt}`;
      fields = {
        status: nextStatus,
        replacementStockReserved: true,
        replacementTrackingNumber: trackingNumber.trim(),
        replacementTrackingUrl: trackingUrl.trim(),
        replacementShippedAt: now,
        replacementEstimatedDeliveryAt: estimatedDate,
        updatedAt: now
      };
      reserveReplacementStock = true;
    } else if (action === "deliver_replacement") {
      const { deliveredAt } = req.body || {};
      if (request.requestType !== "replacement" || request.status !== "replacement_shipped") {
        return res.status(409).json({ message: "Only a shipped replacement can be marked delivered" });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveredAt || "")) {
        return res.status(400).json({ message: "Enter the replacement delivery date" });
      }
      const today = now.toISOString().slice(0, 10);
      const deliveredDate = deliveredAt === today
        ? now
        : new Date(`${deliveredAt}T23:59:59.999Z`);
      if (!Number.isFinite(deliveredDate.getTime()) || deliveredDate.toISOString().slice(0, 10) !== deliveredAt || deliveredAt > today || deliveredDate < new Date(request.replacementShippedAt)) {
        return res.status(400).json({ message: "Delivery date must be between the ship date and today" });
      }
      nextStatus = "replacement_delivered";
      message = `Replacement delivered on ${deliveredAt}`;
      fields = {
        status: nextStatus,
        replacementDeliveredAt: deliveredDate,
        updatedAt: now
      };
    } else {
      return res.status(400).json({ message: "Unknown return progress action" });
    }

    if (reserveReplacementStock) {
      await adjustSellerStock(
        sellerId,
        request.productId,
        "remove",
        request.quantity,
        { variantId: request.variantId || "" }
      );
    }

    let updatedResult;
    try {
      updatedResult = await collection.updateOne(
        {
          _id: id,
          sellerId,
          status: request.status,
          __v: request.__v || 0
        },
        {
          $set: fields,
          $push: {
            history: {
              status: nextStatus,
              message,
              updatedBy: sellerId,
              role: "seller",
              createdAt: now
            }
          },
          $inc: { __v: 1 }
        }
      );
    } catch (error) {
      if (reserveReplacementStock) {
        await adjustSellerStock(sellerId, request.productId, "add", request.quantity, { variantId: request.variantId || "" }).catch(() => {});
      }
      throw error;
    }

    if (!updatedResult.matchedCount) {
      if (reserveReplacementStock) {
        await adjustSellerStock(sellerId, request.productId, "add", request.quantity, { variantId: request.variantId || "" });
      }
      return res.status(409).json({ message: "This request changed. Refresh and try again." });
    }

    const updated = await collection.findOne({ _id: id, sellerId });
    return res.json({ returnRequest: serializeReturnRequest(updated) });
  } catch (error) {
    console.error("Update seller return progress error:", error);
    return res.status(error.status || 500).json({ message: error.message || "Unable to update return progress" });
  }
});

module.exports = router;
