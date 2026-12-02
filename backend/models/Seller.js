const mongoose = require("mongoose");

const sellerSchema = new mongoose.Schema(
  {
    ownerName: {
      type: String,
      required: true
    },
    shopName: {
      type: String,
      required: true
    },
    mobile: {
      type: String,
      required: true,
      unique: true
    },
    email: {
      type: String,
      lowercase: true,
      trim: true
    },
    gstin: {
      type: String,
      trim: true,
      default: ""
    },
    state: {
      type: String,
      trim: true,
      default: ""
    },
    shipPrefixes: {
      type: String,
      default: ""
    },
    codPrefixes: {
      type: String,
      default: ""
    },
    days: {
      type: String,
      default: ""
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending"
    },
    otpHash: String,
    otpExpiresAt: Date,
    otpAttempts: {
      type: Number,
      default: 0
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("Seller", sellerSchema, "sellers");