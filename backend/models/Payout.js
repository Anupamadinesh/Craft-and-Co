const mongoose = require("mongoose");

// ==========================================
// MONEY VALIDATION
// ==========================================

function isValidMoney(value) {
  return Number.isFinite(value) && value >= 0;
}

// ==========================================
// PAYOUT SCHEMA
// ==========================================

const payoutSchema = new mongoose.Schema(
  {
    // ======================================
    // ORDER AND SELLER REFERENCES
    // ======================================

    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      immutable: true
    },

    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Seller",
      required: true,
      immutable: true
    },

    orderNumber: {
      type: String,
      required: true,
      trim: true,
      immutable: true
    },

    // ======================================
    // FINANCIAL DETAILS
    // ======================================

    grossAmount: {
      type: Number,
      required: true,
      min: 0,
      validate: isValidMoney,
      immutable: true
    },

    taxAmount: {
      type: Number,
      required: true,
      min: 0,
      validate: isValidMoney,
      immutable: true
    },

    commissionRate: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
      validate: isValidMoney,
      immutable: true
    },

    commissionBase: {
      type: Number,
      required: true,
      min: 0,
      validate: isValidMoney,
      immutable: true
    },

    commissionAmount: {
      type: Number,
      required: true,
      min: 0,
      validate: isValidMoney,
      immutable: true
    },

    payableAmount: {
      type: Number,
      required: true,
      min: 0,
      validate: isValidMoney,
      immutable: true
    },

    currency: {
      type: String,
      enum: ["INR"],
      default: "INR",
      required: true,
      immutable: true
    },

    // ======================================
    // CUSTOMER PAYMENT SNAPSHOT
    // ======================================

    customerPaymentMethod: {
      type: String,
      enum: ["online", "cod"],
      immutable: true
    },

    customerPaymentStatus: {
      type: String,
      enum: ["paid"],
      immutable: true
    },

    customerPaymentVerifiedAt: {
      type: Date,
      default: null,
      immutable: true
    },

    // ======================================
    // SELLER SETTLEMENT DETAILS
    // ======================================

    status: {
      type: String,
      enum: ["paid"],
      default: "paid",
      required: true,
      immutable: true
    },

    paidAt: {
      type: Date,
      required: true,
      immutable: true
    },

    settlementMethod: {
      type: String,
      enum: [
        "bank_transfer",
        "upi",
        "other"
      ],
      immutable: true
    },

    paymentReference: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
      immutable: true
    },

    // ======================================
    // ADMIN AUDIT DETAILS
    // ======================================

    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
      immutable: true
    },

    settlementNote: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
      immutable: true
    }
  },

  {
    timestamps: true,
    collection: "payouts"
  }
);

// ==========================================
// FINANCIAL CONSISTENCY VALIDATION
// ==========================================

payoutSchema.pre("validate", function () {
  const amounts = [
    this.grossAmount,
    this.taxAmount,
    this.commissionRate,
    this.commissionBase,
    this.commissionAmount,
    this.payableAmount
  ];

  if (!amounts.every(isValidMoney)) {
    return;
  }

  const toPaise = (value) =>
    Math.round(Number(value) * 100);

  const gross = toPaise(this.grossAmount);

  const tax = toPaise(this.taxAmount);

  const base = toPaise(this.commissionBase);

  const commission = toPaise(
    this.commissionAmount
  );

  const payable = toPaise(
    this.payableAmount
  );

  // GST cannot exceed gross amount.

  if (tax > gross) {
    this.invalidate(
      "taxAmount",
      "Tax amount cannot exceed gross amount"
    );
  }

  // Commission base must exclude GST.

  if (base !== gross - tax) {
    this.invalidate(
      "commissionBase",
      "Invalid commission base"
    );
  }

  // Validate commission calculation.

  const expectedCommission = Math.round(
    base * this.commissionRate / 100
  );

  if (commission !== expectedCommission) {
    this.invalidate(
      "commissionAmount",
      "Invalid commission amount"
    );
  }

  // Seller payable amount must match
  // gross amount minus commission.

  if (payable !== gross - commission) {
    this.invalidate(
      "payableAmount",
      "Invalid seller payable amount"
    );
  }

  // Settlement date cannot be in the future.

  if (
    this.paidAt &&
    this.paidAt.getTime() > Date.now()
  ) {
    this.invalidate(
      "paidAt",
      "Settlement date cannot be in the future"
    );
  }

  // Customer payment must be verified
  // before seller settlement.

  if (
    this.customerPaymentVerifiedAt &&
    this.paidAt &&
    this.customerPaymentVerifiedAt.getTime() >
      this.paidAt.getTime()
  ) {
    this.invalidate(
      "customerPaymentVerifiedAt",
      "Customer payment must be verified before settlement"
    );
  }
});

// ==========================================
// DATABASE INDEXES
// ==========================================

// Prevent duplicate settlement for the
// same seller and order.

payoutSchema.index(
  {
    sellerId: 1,
    orderId: 1
  },
  {
    unique: true
  }
);

// Seller payout history.

payoutSchema.index({
  sellerId: 1,
  paidAt: -1
});

// Admin payout history.

payoutSchema.index({
  paidAt: -1
});

// Order-based payout lookup.

payoutSchema.index({
  orderId: 1
});

// Payment reference lookup.

payoutSchema.index({
  paymentReference: 1
});

// ==========================================
// EXPORT MODEL
// ==========================================

module.exports = mongoose.model(
  "Payout",
  payoutSchema
);