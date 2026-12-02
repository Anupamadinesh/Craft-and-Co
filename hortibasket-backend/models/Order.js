import mongoose from "mongoose";

// ==========================================
// VALIDATION HELPERS
// ==========================================

function isValidMoney(value) {
  return Number.isFinite(value) && value >= 0;
}

function validDate(value) {
  return (
    value instanceof Date &&
    Number.isFinite(value.getTime())
  );
}

function toPaise(value) {
  return Math.round(Number(value) * 100);
}

// ==========================================
// ORDER ITEM SCHEMA
// ==========================================

const orderItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },

    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },

    sellerName: {
      type: String,
      required: true
    },

    name: {
      type: String,
      required: true
    },

    // PRODUCT VARIANT SNAPSHOT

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
      default: {}
    },

    img: {
      type: String,
      default: ""
    },

    price: {
      type: Number,
      required: true,
      min: 0,
      validate: isValidMoney
    },

    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isInteger
    },

    gst: {
      type: Number,
      default: 0,
      min: 0,
      validate: isValidMoney
    },

    subtotal: {
      type: Number,
      required: true,
      min: 0,
      validate: isValidMoney
    },

    // SELLER CONFIRMATION

    sellerConfirmation: {
      type: String,
      enum: ["pending", "confirmed", "rejected"],
      default: "pending"
    },

    sellerConfirmedAt: {
      type: Date,
      default: null
    },

    // ADMIN CONFIRMATION

    adminConfirmation: {
      type: String,
      enum: ["pending", "confirmed", "rejected"],
      default: "pending"
    },

    adminConfirmedAt: {
      type: Date,
      default: null
    },

    // FULFILLMENT STATUS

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

    // STOCK MANAGEMENT

    stockReserved: {
      type: Boolean,
      default: false
    },

    // SHIPMENT TRACKING

    trackingNumber: {
      type: String,
      default: ""
    },

    trackingUrl: {
      type: String,
      default: ""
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

    // SELLER COD COLLECTION CONFIRMATION

    codCollectionConfirmedAt: {
      type: Date,
      default: null
    },

    // CANCELLATION DETAILS

    cancelledAt: {
      type: Date,
      default: null
    },

    cancellationReason: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500
    }
  },

  { _id: true }
);

// ==========================================
// MAIN ORDER SCHEMA
// ==========================================

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true
    },

    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      index: true
    },

    items: {
      type: [orderItemSchema],
      required: true,

      validate: {
        validator: (items) =>
          Array.isArray(items) &&
          items.length > 0,

        message:
          "Order must contain at least one product"
      }
    },

    // DELIVERY ADDRESS

    deliveryAddress: {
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

    // ORIGINAL ORDER PRICING

    subtotal: {
      type: Number,
      required: true,
      min: 0,
      validate: isValidMoney
    },

    gst: {
      type: Number,
      default: 0,
      min: 0,
      validate: isValidMoney
    },

    shipping: {
      type: Number,
      required: true,
      min: 0,
      validate: isValidMoney
    },

    total: {
      type: Number,
      required: true,
      min: 0,
      validate: isValidMoney
    },

    currency: {
      type: String,
      enum: ["INR"],
      default: "INR"
    },

    // CANCELLATION AMOUNT ADJUSTMENT

    cancelledAmount: {
      type: Number,
      default: null,
      min: 0,

      validate: {
        validator: (value) =>
          value === null || isValidMoney(value),

        message: "Invalid cancelled amount"
      }
    },

    adjustedTotal: {
      type: Number,
      default: null,
      min: 0,

      validate: {
        validator: (value) =>
          value === null || isValidMoney(value),

        message: "Invalid adjusted total"
      }
    },

    pricingAdjustedAt: {
      type: Date,
      default: null
    },

    // PAYMENT DETAILS

    paymentMethod: {
      type: String,
      enum: ["online", "cod", "unpaid"],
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

    // PAYMENT COLLECTION

    paymentCollectedAt: {
      type: Date,
      default: null
    },

    paymentCollectedAmount: {
      type: Number,
      default: null,
      min: 0,

      validate: {
        validator: (value) =>
          value === null || isValidMoney(value),

        message: "Invalid collected amount"
      }
    },

    paymentReference: {
      type: String,
      default: "",
      trim: true,
      maxlength: 100
    },

    // EXISTING PAYMENT VERIFICATION RECORDS

    paymentVerifiedAt: {
      type: Date,
      default: null
    },

    paymentVerifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null
    },

    paymentVerificationNote: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500
    },

    // OVERALL ORDER STATUS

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
// PAYMENT AND PRICING VALIDATION
// ==========================================

orderSchema.pre("validate", function () {
  const now = Date.now();

  // ========================================
  // VALIDATE ADJUSTED ORDER TOTAL
  // ========================================

  if (
    this.adjustedTotal !== null &&
    this.adjustedTotal !== undefined &&
    isValidMoney(this.total) &&
    toPaise(this.adjustedTotal) >
      toPaise(this.total)
  ) {
    this.invalidate(
      "adjustedTotal",
      "Adjusted total cannot exceed original total"
    );
  }

  if (
    this.cancelledAmount !== null &&
    this.cancelledAmount !== undefined &&
    this.adjustedTotal !== null &&
    this.adjustedTotal !== undefined &&
    isValidMoney(this.total)
  ) {
    if (
      toPaise(this.cancelledAmount) +
        toPaise(this.adjustedTotal) !==
      toPaise(this.total)
    ) {
      this.invalidate(
        "adjustedTotal",
        "Cancellation adjustment does not match order total"
      );
    }
  }

  // ========================================
  // VALIDATE PAYMENT DATES
  // ========================================

  if (
    this.paymentCollectedAt &&
    this.paymentCollectedAt.getTime() > now
  ) {
    this.invalidate(
      "paymentCollectedAt",
      "Payment collection date cannot be in the future"
    );
  }

  if (
    this.paymentVerifiedAt &&
    this.paymentVerifiedAt.getTime() > now
  ) {
    this.invalidate(
      "paymentVerifiedAt",
      "Payment verification date cannot be in the future"
    );
  }

  if (
    this.paymentCollectedAt &&
    this.paymentVerifiedAt &&
    this.paymentVerifiedAt.getTime() <
      this.paymentCollectedAt.getTime()
  ) {
    this.invalidate(
      "paymentVerifiedAt",
      "Verification cannot precede payment collection"
    );
  }

  // ========================================
  // DETECT PAYMENT CHANGES
  // ========================================

  const paymentChanged =
    this.isNew ||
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
      this.isModified(field)
    );

  // ========================================
  // COD PAYMENT VALIDATION
  // ========================================

  if (
    this.paymentMethod !== "cod" ||
    this.paymentStatus !== "paid" ||
    !paymentChanged
  ) {
    return;
  }

  const items = this.items || [];

  const activeItems = items.filter(
    item => item.status !== "cancelled"
  );

  const hasCancelledItems = items.some(
    item => item.status === "cancelled"
  );

  // All active items must be delivered.

  const allDelivered =
    activeItems.length > 0 &&
    activeItems.every(
      item =>
        item.status === "delivered" &&
        item.sellerConfirmation === "confirmed" &&
        item.adminConfirmation === "confirmed"
    );

  if (!allDelivered) {
    this.invalidate(
      "paymentStatus",
      "All active items must be approved and delivered"
    );
  }

  // ========================================
  // VALIDATE CANCELLATION PRICING
  // ========================================

  if (
    hasCancelledItems &&
    (
      !isValidMoney(this.adjustedTotal) ||
      !isValidMoney(this.cancelledAmount) ||
      !this.pricingAdjustedAt
    )
  ) {
    this.invalidate(
      "adjustedTotal",
      "Cancelled items must be reconciled before payment collection"
    );
  }

  // ========================================
  // VALIDATE COLLECTED AMOUNT
  // ========================================

  const expectedAmount =
    this.adjustedTotal ?? this.total;

  if (
    !isValidMoney(this.paymentCollectedAmount) ||
    !isValidMoney(expectedAmount) ||
    toPaise(this.paymentCollectedAmount) !==
      toPaise(expectedAmount)
  ) {
    this.invalidate(
      "paymentCollectedAmount",
      "Collected amount must match the final payable amount"
    );
  }

  if (!validDate(this.paymentCollectedAt)) {
    this.invalidate(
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
        validDate(this.paymentCollectedAt) &&
        confirmedAt.getTime() <=
          this.paymentCollectedAt.getTime()
      );
    });

  // ========================================
  // LEGACY ADMIN PAYMENT VERIFICATION
  // ========================================

  // New seller-confirmed COD orders do not
  // require manual admin payment verification.
  //
  // Existing admin-verified payment records
  // remain supported.

  if (!sellerCollectionConfirmed) {
    if (!this.paymentReference?.trim()) {
      this.invalidate(
        "paymentReference",
        "Payment collection reference is required"
      );
    }

    if (!this.paymentVerifiedAt) {
      this.invalidate(
        "paymentVerifiedAt",
        "Payment verification date is required"
      );
    }

    if (!this.paymentVerifiedBy) {
      this.invalidate(
        "paymentVerifiedBy",
        "Verifying admin is required"
      );
    }
  }
});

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
  paymentVerifiedAt: -1
});

// ==========================================
// EXPORT MODEL
// ==========================================

export default mongoose.model(
  "Order",
  orderSchema,
  "orders"
);