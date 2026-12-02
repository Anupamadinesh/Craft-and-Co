import mongoose from "mongoose";

export const RETURN_WINDOW_DAYS = 7;

export const RETURN_REASONS = [
  "damaged",
  "defective",
  "wrong_product",
  "not_as_described",
  "missing_parts",
  "other"
];

export const RETURN_STATUSES = [
  "requested",
  "seller_reviewed",
  "approved",
  "rejected",
  "pickup_scheduled",
  "picked_up",
  "received",
  "inspected",
  "refund_initiated",
  "refunded",
  "replacement_processing",
  "replacement_shipped",
  "replacement_delivered",
  "cancelled"
];

const TERMINAL_STATUSES = [
  "rejected",
  "refunded",
  "replacement_delivered",
  "cancelled"
];

const APPROVED_STATUSES = [
  "approved",
  "pickup_scheduled",
  "picked_up",
  "received",
  "inspected",
  "refund_initiated",
  "refunded",
  "replacement_processing",
  "replacement_shipped",
  "replacement_delivered"
];

function validMoney(value) {
  return (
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

function validDate(value) {
  return (
    value instanceof Date &&
    Number.isFinite(value.getTime())
  );
}

function moneyField(defaultValue = 0) {
  return {
    type: Number,
    default: defaultValue,
    min: 0,
    validate: validMoney
  };
}

function dateField() {
  return {
    type: Date,
    default: null
  };
}

function textField(maxlength = 500) {
  return {
    type: String,
    trim: true,
    maxlength,
    default: ""
  };
}

const historySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: RETURN_STATUSES,
      required: true
    },

    message: textField(),

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },

    role: {
      type: String,
      enum: ["customer", "seller", "admin"],
      required: true
    },

    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const returnRequestSchema = new mongoose.Schema(
  {
    // ======================================
    // RETURN REFERENCE
    // ======================================

    returnNumber: {
      type: String,
      required: true,
      unique: true,
      immutable: true
    },

    // ======================================
    // ORDER REFERENCES
    // ======================================

    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      immutable: true
    },

    orderNumber: {
      type: String,
      required: true,
      immutable: true
    },

    orderItemId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true
    },

    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      immutable: true
    },

    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true
    },

    // ======================================
    // PRODUCT SNAPSHOT
    // ======================================

    productId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true
    },

    productName: {
      type: String,
      required: true,
      immutable: true
    },

    sellerName: {
      type: String,
      default: "",
      immutable: true
    },

    img: {
      type: String,
      default: "",
      immutable: true
    },

    variantId: {
      type: String,
      default: "",
      immutable: true
    },

    sku: {
      type: String,
      default: "",
      immutable: true
    },

    variantAttributes: {
      type: Map,
      of: String,
      default: {}
    },

    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
      immutable: true
    },

    // ======================================
    // RETURN ELIGIBILITY
    // ======================================

    deliveredAt: {
      type: Date,
      required: true,
      immutable: true
    },

    returnEligibleUntil: {
      type: Date,
      required: true,
      immutable: true
    },

    // ======================================
    // CUSTOMER REQUEST
    // ======================================

    requestType: {
      type: String,
      enum: ["return", "replacement"],
      required: true,
      immutable: true
    },

    reason: {
      type: String,
      enum: RETURN_REASONS,
      required: true
    },

    description: textField(1000),

    images: {
      type: [String],
      default: [],

      validate: {
        validator: images =>
          images.length <= 5,

        message: "Maximum 5 images allowed"
      }
    },

    status: {
      type: String,
      enum: RETURN_STATUSES,
      default: "requested"
    },

    active: {
      type: Boolean,
      default: true
    },

    // ======================================
    // SELLER REVIEW
    // ======================================

    sellerDecision: {
      type: String,
      enum: ["pending", "accepted", "rejected"],
      default: "pending"
    },

    sellerNote: textField(),

    sellerReviewedAt: dateField(),

    // ======================================
    // ADMIN REVIEW
    // ======================================

    adminDecision: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending"
    },

    adminNote: textField(),

    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    },

    adminReviewedAt: dateField(),

    // ======================================
    // PICKUP INFORMATION
    // ======================================

    pickupAddress: {
      name: {
        type: String,
        required: true,
        trim: true
      },

      phone: {
        type: String,
        required: true,
        match: /^[6-9]\d{9}$/
      },

      address: {
        type: String,
        required: true,
        trim: true
      },

      pincode: {
        type: String,
        required: true,
        match: /^[1-9]\d{5}$/
      }
    },

    pickupScheduledAt: dateField(),

    returnTrackingNumber: textField(100),

    returnTrackingUrl: textField(2048),

    pickedUpAt: dateField(),

    receivedAt: dateField(),

    // ======================================
    // INSPECTION
    // ======================================

    inspectionStatus: {
      type: String,
      enum: ["pending", "passed", "failed"],
      default: "pending"
    },

    inspectionNote: textField(),

    inspectedAt: dateField(),

    productCondition: {
      type: String,
      enum: [
        "pending",
        "resellable",
        "damaged",
        "unusable"
      ],
      default: "pending"
    },

    stockRestored: {
      type: Boolean,
      default: false
    },

    // ======================================
    // REFUND DETAILS
    // ======================================

    currency: {
      type: String,
      enum: ["INR"],
      default: "INR"
    },

    paymentMethod: {
      type: String,
      enum: ["cod", "online"],
      required: true,
      immutable: true
    },

    maxRefundAmount: {
      type: Number,
      required: true,
      min: 0,
      validate: validMoney,
      immutable: true
    },

    refundAmount: moneyField(),

    refundStatus: {
      type: String,
      enum: [
        "not_started",
        "pending",
        "processing",
        "completed",
        "failed"
      ],
      default: "not_started"
    },

    refundMethod: {
      type: String,
      enum: [
        "",
        "upi",
        "bank_transfer",
        "original_payment_method",
        "other"
      ],
      default: ""
    },

    refundReference: textField(100),

    refundNote: textField(),

    refundInitiatedAt: dateField(),

    refundedAt: dateField(),

    refundedBy: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    },

    // ======================================
    // REPLACEMENT DETAILS
    // ======================================

    replacementStockReserved: {
      type: Boolean,
      default: false
    },

    replacementTrackingNumber: textField(100),

    replacementTrackingUrl: textField(2048),

    replacementShippedAt: dateField(),

    replacementEstimatedDeliveryAt: dateField(),

    replacementDeliveredAt: dateField(),

    // ======================================
    // CANCELLATION
    // ======================================

    cancelledAt: dateField(),

    cancellationReason: textField(),

    // ======================================
    // SELLER SETTLEMENT
    // ======================================

    settlementStatus: {
      type: String,
      enum: [
        "not_required",
        "pending",
        "adjusted"
      ],
      default: "pending"
    },

    // ======================================
    // STATUS HISTORY
    // ======================================

    history: {
      type: [historySchema],
      default: []
    }
  },

  {
    timestamps: true,
    collection: "returnrequests",
    optimisticConcurrency: true
  }
);

// ==========================================
// VALIDATION
// ==========================================

returnRequestSchema.pre(
  "validate",
  function () {
    const now = Date.now();

    this.active =
      !TERMINAL_STATUSES.includes(this.status);

    if (
      !validDate(this.deliveredAt) ||
      this.deliveredAt.getTime() > now
    ) {
      this.invalidate(
        "deliveredAt",
        "Invalid delivery date"
      );
    }

    if (
      !validDate(this.returnEligibleUntil) ||
      (
        validDate(this.deliveredAt) &&
        this.returnEligibleUntil.getTime() <
          this.deliveredAt.getTime()
      )
    ) {
      this.invalidate(
        "returnEligibleUntil",
        "Invalid return period"
      );
    }

    if (
      this.isNew &&
      validDate(this.returnEligibleUntil) &&
      this.returnEligibleUntil.getTime() < now
    ) {
      this.invalidate(
        "returnEligibleUntil",
        "Return period has expired"
      );
    }

    if (
      Math.round(this.refundAmount * 100) >
      Math.round(this.maxRefundAmount * 100)
    ) {
      this.invalidate(
        "refundAmount",
        "Refund exceeds eligible amount"
      );
    }

    if (
      APPROVED_STATUSES.includes(this.status) &&
      (
        this.adminDecision !== "approved" ||
        !this.reviewedBy ||
        !validDate(this.adminReviewedAt)
      )
    ) {
      this.invalidate(
        "adminDecision",
        "Admin approval is required"
      );
    }

    if (
      this.stockRestored &&
      (
        !validDate(this.receivedAt) ||
        !validDate(this.inspectedAt) ||
        this.inspectionStatus !== "passed" ||
        this.productCondition !== "resellable"
      )
    ) {
      this.invalidate(
        "stockRestored",
        "Returned item is not eligible for restocking"
      );
    }

    const refundStarted = [
      "refund_initiated",
      "refunded"
    ].includes(this.status);

    if (refundStarted) {
      if (this.requestType !== "return") {
        this.invalidate(
          "requestType",
          "Refund requires a return request"
        );
      }

      if (
        !validDate(this.receivedAt) ||
        !validDate(this.inspectedAt) ||
        this.inspectionStatus !== "passed"
      ) {
        this.invalidate(
          "inspectionStatus",
          "Return receipt and inspection are required"
        );
      }

      if (
        !validMoney(this.refundAmount) ||
        this.refundAmount <= 0
      ) {
        this.invalidate(
          "refundAmount",
          "Invalid refund amount"
        );
      }

      if (!validDate(this.refundInitiatedAt)) {
        this.invalidate(
          "refundInitiatedAt",
          "Refund initiation date is required"
        );
      }
    }

    if (
      this.status === "refunded" ||
      this.refundStatus === "completed"
    ) {
      if (
        this.status !== "refunded" ||
        this.refundStatus !== "completed"
      ) {
        this.invalidate(
          "refundStatus",
          "Refund status mismatch"
        );
      }

      if (
        !this.refundMethod ||
        !this.refundReference ||
        !validDate(this.refundedAt) ||
        !this.refundedBy
      ) {
        this.invalidate(
          "refundReference",
          "Actual refund details are required"
        );
      }

      if (
        validDate(this.refundedAt) &&
        (
          this.refundedAt.getTime() > now ||
          (
            validDate(this.refundInitiatedAt) &&
            this.refundedAt.getTime() <
              this.refundInitiatedAt.getTime()
          )
        )
      ) {
        this.invalidate(
          "refundedAt",
          "Invalid refund completion date"
        );
      }
    }

    const replacementStarted = [
      "replacement_processing",
      "replacement_shipped",
      "replacement_delivered"
    ].includes(this.status);

    if (replacementStarted) {
      if (this.requestType !== "replacement") {
        this.invalidate(
          "requestType",
          "Replacement request is required"
        );
      }

      if (
        !validDate(this.receivedAt) ||
        !validDate(this.inspectedAt) ||
        this.inspectionStatus !== "passed"
      ) {
        this.invalidate(
          "inspectionStatus",
          "Return inspection is required"
        );
      }

      if (!this.replacementStockReserved) {
        this.invalidate(
          "replacementStockReserved",
          "Replacement stock must be reserved"
        );
      }
    }

    if (
      [
        "replacement_shipped",
        "replacement_delivered"
      ].includes(this.status) &&
      (
        !this.replacementTrackingNumber ||
        !validDate(this.replacementShippedAt)
      )
    ) {
      this.invalidate(
        "replacementTrackingNumber",
        "Replacement shipment details are required"
      );
    }

    if (
      [
        "replacement_shipped",
        "replacement_delivered"
      ].includes(this.status) &&
      (
        !validDate(this.replacementEstimatedDeliveryAt) ||
        !validDate(this.replacementShippedAt) ||
        this.replacementEstimatedDeliveryAt.getTime() <
          this.replacementShippedAt.getTime()
      )
    ) {
      this.invalidate(
        "replacementEstimatedDeliveryAt",
        "A valid estimated delivery date is required"
      );
    }

    if (
      this.status === "replacement_delivered" &&
      (
        !validDate(this.replacementDeliveredAt) ||
        !validDate(this.replacementShippedAt) ||
        this.replacementDeliveredAt.getTime() <
          this.replacementShippedAt.getTime()
      )
    ) {
      this.invalidate(
        "replacementDeliveredAt",
        "Invalid replacement delivery date"
      );
    }

    if (
      this.status === "cancelled" &&
      !validDate(this.cancelledAt)
    ) {
      this.invalidate(
        "cancelledAt",
        "Cancellation date is required"
      );
    }
  }
);

// ==========================================
// INDEXES
// ==========================================

returnRequestSchema.index({
  customerId: 1,
  createdAt: -1
});

returnRequestSchema.index({
  sellerId: 1,
  status: 1,
  createdAt: -1
});

returnRequestSchema.index({
  status: 1,
  createdAt: -1
});

// One request per original order item.
// Prevents concurrent duplicate requests
// and repeated refunds of the same item.

returnRequestSchema.index(
  {
    orderId: 1,
    orderItemId: 1
  },
  {
    unique: true
  }
);

export default mongoose.models.ReturnRequest ||
  mongoose.model(
    "ReturnRequest",
    returnRequestSchema,
    "returnrequests"
  );
