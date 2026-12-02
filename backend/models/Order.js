const mongoose = require("mongoose");

const { Schema } = mongoose;

const nonNegativeNumber = {
  type: Number,
  required: true,
  min: 0,
  validate: {
    validator: Number.isFinite,
    message: "Amount must be a finite number"
  }
};

const optionalAmount = {
  type: Number,
  default: null,
  min: 0,
  validate: {
    validator: value =>
      value == null || Number.isFinite(value),
    message: "Invalid amount"
  }
};

// ==========================================
// ORDER ITEM SCHEMA
// ==========================================

const orderItemSchema = new Schema({
  productId: {
    type: Schema.Types.ObjectId,
    required: true
  },

  sellerId: {
    type: Schema.Types.ObjectId,
    ref: "Seller",
    required: true
  },

  sellerName: {
    type: String,
    required: true,
    trim: true
  },

  name: {
    type: String,
    required: true,
    trim: true
  },

  variantId: {
    type: String,
    default: ""
  },

  sku: {
    type: String,
    default: ""
  },

  variantAttributes: {
    type: Map,
    of: String,
    default: () => ({})
  },

  img: {
    type: String,
    default: ""
  },

  price: {
    ...nonNegativeNumber
  },

  quantity: {
    type: Number,
    required: true,
    min: 1,
    validate: {
      validator: Number.isInteger,
      message: "Quantity must be an integer"
    }
  },

  gst: {
    type: Number,
    default: 0,
    min: 0,
    validate: Number.isFinite
  },

  subtotal: {
    ...nonNegativeNumber
  },

  // ========================================
  // SELLER CONFIRMATION
  // ========================================

  sellerConfirmation: {
    type: String,
    enum: [
      "pending",
      "confirmed",
      "rejected"
    ],
    default: "pending"
  },

  sellerConfirmedAt: {
    type: Date,
    default: null
  },

  // ========================================
  // ADMIN CONFIRMATION
  // ========================================

  adminConfirmation: {
    type: String,
    enum: [
      "pending",
      "confirmed",
      "rejected"
    ],
    default: "pending"
  },

  adminConfirmedAt: {
    type: Date,
    default: null
  },

  // ========================================
  // ITEM STATUS
  // ========================================

  status: {
    type: String,
    enum: [
      "pending",
      "confirmed",
      "packed",
      "shipped",
      "delivered",
      "cancelled"
    ],
    default: "pending"
  },

  stockReserved: {
    type: Boolean,
    default: false
  },

  // ========================================
  // SHIPMENT TRACKING
  // ========================================

  trackingNumber: {
    type: String,
    trim: true,
    default: "",
    maxlength: 100
  },

  trackingUrl: {
    type: String,
    trim: true,
    default: "",
    maxlength: 2048
  },

  packedAt: {
    type: Date,
    default: null
  },

  shippedAt: {
    type: Date,
    default: null
  },

  deliveredAt: {
    type: Date,
    default: null
  },

  // ========================================
  // SELLER COD COLLECTION CONFIRMATION
  // ========================================

  codCollectionConfirmedAt: {
    type: Date,
    default: null
  },

  // ========================================
  // CANCELLATION
  // ========================================

  cancelledAt: {
    type: Date,
    default: null
  },

  cancellationReason: {
    type: String,
    trim: true,
    default: "",
    maxlength: 500
  }
});

// ==========================================
// DELIVERY ADDRESS SCHEMA
// ==========================================

const deliveryAddressSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },

    phone: {
      type: String,
      required: true,
      trim: true,
      match: /^[0-9]{10}$/
    },

    address: {
      type: String,
      required: true,
      trim: true
    },

    pincode: {
      type: String,
      required: true,
      trim: true,
      match: /^[0-9]{6}$/
    }
  },
  {
    _id: false
  }
);

// ==========================================
// MAIN ORDER SCHEMA
// ==========================================

const orderSchema = new Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },

    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      required: true
    },

    items: {
      type: [orderItemSchema],
      required: true,

      validate: {
        validator: items =>
          Array.isArray(items) &&
          items.length > 0,

        message: "Order must contain items"
      }
    },

    deliveryAddress: {
      type: deliveryAddressSchema,
      required: true
    },

    // ======================================
    // ORIGINAL ORDER PRICING
    // ======================================

    subtotal: {
      ...nonNegativeNumber
    },

    gst: {
      type: Number,
      default: 0,
      min: 0,
      validate: Number.isFinite
    },

    shipping: {
      ...nonNegativeNumber
    },

    total: {
      ...nonNegativeNumber
    },

    currency: {
      type: String,
      default: "INR",
      trim: true
    },

    // ======================================
    // CANCELLATION PRICE ADJUSTMENT
    // ======================================

    cancelledAmount: {
      ...optionalAmount
    },

    adjustedTotal: {
      ...optionalAmount
    },

    pricingAdjustedAt: {
      type: Date,
      default: null
    },

    // ======================================
    // PAYMENT METHOD
    // ======================================

    paymentMethod: {
      type: String,
      enum: [
        "online",
        "cod",
        "unpaid"
      ],
      required: true
    },

    paymentStatus: {
      type: String,
      enum: [
        "pending",
        "paid",
        "failed",
        "refunded"
      ],
      default: "pending"
    },

    // ======================================
    // COD PAYMENT COLLECTION
    // ======================================

    paymentCollectedAt: {
      type: Date,
      default: null
    },

    paymentCollectedAmount: {
      ...optionalAmount
    },

    paymentReference: {
      type: String,
      trim: true,
      default: "",
      maxlength: 100
    },

    // ======================================
    // EXISTING PAYMENT VERIFICATION RECORDS
    // ======================================

    paymentVerifiedAt: {
      type: Date,
      default: null
    },

    paymentVerifiedBy: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
      default: null
    },

    paymentVerificationNote: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500
    },

    // ======================================
    // OVERALL ORDER STATUS
    // ======================================

    orderStatus: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "processing",
        "shipped",
        "delivered",
        "cancelled"
      ],
      default: "pending"
    }
  },
  {
    timestamps: true,
    collection: "orders"
  }
);

// ==========================================
// DATABASE INDEXES
// ==========================================

orderSchema.index({
  customerId: 1,
  createdAt: -1
});

orderSchema.index({
  "items.sellerId": 1
});

orderSchema.index({
  paymentMethod: 1,
  paymentStatus: 1,
  orderStatus: 1
});

orderSchema.index({
  paymentVerifiedAt: 1
});

// ==========================================
// VALIDATION HELPERS
// ==========================================

function toPaise(value) {
  return Math.round(value * 100);
}

function validAmount(value) {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0
  );
}

function validDate(value) {
  return (
    value instanceof Date &&
    Number.isFinite(value.getTime())
  );
}

// ==========================================
// ORDER VALIDATION
// ==========================================

orderSchema.pre("validate", function () {
  const order = this;

  // ========================================
  // VALIDATE REVISED PRICING
  // ========================================

  if (
    order.adjustedTotal != null &&
    order.adjustedTotal > order.total
  ) {
    order.invalidate(
      "adjustedTotal",
      "Adjusted total cannot exceed original total"
    );
  }

  if (
    order.adjustedTotal != null &&
    order.cancelledAmount != null
  ) {
    const original = toPaise(order.total);

    const adjusted = toPaise(
      order.adjustedTotal
    );

    const cancelled = toPaise(
      order.cancelledAmount
    );

    if (adjusted + cancelled !== original) {
      order.invalidate(
        "adjustedTotal",
        "Cancellation pricing does not match original total"
      );
    }
  }

  // ========================================
  // VALIDATE PAYMENT DATES
  // ========================================

  const now = Date.now();

  if (
    order.paymentCollectedAt &&
    order.paymentCollectedAt.getTime() > now
  ) {
    order.invalidate(
      "paymentCollectedAt",
      "Collection date cannot be in the future"
    );
  }

  if (
    order.paymentVerifiedAt &&
    order.paymentVerifiedAt.getTime() > now
  ) {
    order.invalidate(
      "paymentVerifiedAt",
      "Verification date cannot be in the future"
    );
  }

  if (
    order.paymentCollectedAt &&
    order.paymentVerifiedAt &&
    order.paymentVerifiedAt <
      order.paymentCollectedAt
  ) {
    order.invalidate(
      "paymentVerifiedAt",
      "Verification cannot precede collection"
    );
  }

  // ========================================
  // DETECT PAYMENT CHANGES
  // ========================================

  const paymentChanged =
    order.isNew ||
    [
      "paymentMethod",
      "paymentStatus",
      "paymentCollectedAmount",
      "paymentCollectedAt",
      "paymentVerifiedAt",
      "paymentVerifiedBy",
      "paymentReference",
      "adjustedTotal",
      "cancelledAmount",
      "pricingAdjustedAt",
      "items"
    ].some(field =>
      order.isModified(field)
    );

  // Existing historical records are not
  // automatically marked as paid.

  if (
    order.paymentMethod !== "cod" ||
    order.paymentStatus !== "paid" ||
    !paymentChanged
  ) {
    return;
  }

  const items = Array.isArray(order.items)
    ? order.items
    : [];

  const activeItems = items.filter(
    item => item.status !== "cancelled"
  );

  const hasCancelledItems = items.some(
    item => item.status === "cancelled"
  );

  // ========================================
  // ALL ACTIVE ITEMS MUST BE DELIVERED
  // ========================================

  const allDelivered =
    activeItems.length > 0 &&
    activeItems.every(
      item =>
        item.status === "delivered" &&
        item.sellerConfirmation === "confirmed" &&
        item.adminConfirmation === "confirmed"
    );

  if (!allDelivered) {
    order.invalidate(
      "paymentStatus",
      "All active items must be confirmed and delivered"
    );
  }

  // ========================================
  // VALIDATE CANCELLATION PRICING
  // ========================================

  if (
    hasCancelledItems &&
    (
      !validAmount(order.adjustedTotal) ||
      !validAmount(order.cancelledAmount) ||
      !order.pricingAdjustedAt
    )
  ) {
    order.invalidate(
      "adjustedTotal",
      "Cancellation pricing must be recorded"
    );
  }

  // ========================================
  // VALIDATE COLLECTED AMOUNT
  // ========================================

  const payableAmount =
    order.adjustedTotal ?? order.total;

  if (
    !validAmount(payableAmount) ||
    !validAmount(order.paymentCollectedAmount) ||
    toPaise(order.paymentCollectedAmount) !==
      toPaise(payableAmount)
  ) {
    order.invalidate(
      "paymentCollectedAmount",
      "Collected amount must match final payable amount"
    );
  }

  if (!validDate(order.paymentCollectedAt)) {
    order.invalidate(
      "paymentCollectedAt",
      "Payment collection date is required"
    );
  }

  // ========================================
  // SELLER COD COLLECTION CONFIRMATION
  // ========================================

  const sellerCollectionConfirmed =
    activeItems.length > 0 &&
    activeItems.every(item => {
      const confirmedAt =
        item.codCollectionConfirmedAt;

      return (
        item.status === "delivered" &&
        validDate(confirmedAt) &&
        confirmedAt.getTime() <= now &&
        validDate(item.deliveredAt) &&
        confirmedAt.getTime() >=
          item.deliveredAt.getTime() &&
        validDate(order.paymentCollectedAt) &&
        confirmedAt.getTime() <=
          order.paymentCollectedAt.getTime()
      );
    });

  // ========================================
  // LEGACY ADMIN PAYMENT VERIFICATION
  // ========================================

  // New seller-confirmed COD orders do not
  // require separate admin verification.
  //
  // Existing admin-verified payment records
  // remain supported.

  if (!sellerCollectionConfirmed) {
    if (
      !String(
        order.paymentReference || ""
      ).trim()
    ) {
      order.invalidate(
        "paymentReference",
        "Payment reference is required"
      );
    }

    if (!order.paymentVerifiedAt) {
      order.invalidate(
        "paymentVerifiedAt",
        "Payment verification date is required"
      );
    }

    if (!order.paymentVerifiedBy) {
      order.invalidate(
        "paymentVerifiedBy",
        "Verifying admin is required"
      );
    }
  }
});

// ==========================================
// EXPORT MONGOOSE MODEL
// ==========================================

module.exports =
  mongoose.models.Order ||
  mongoose.model(
    "Order",
    orderSchema,
    "orders"
  );