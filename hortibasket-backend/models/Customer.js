
import mongoose from "mongoose";

const customerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    mobile: {
      type: String,
      required: true
    },
    password: {
      type: String,
      required: true
    },
    cart: {
      type: Map,
      of: Number,
      default: () => new Map()
    },
    wishlist: {
      type: [String],
      default: []
    }
  },
  { timestamps: true }
);

export default mongoose.model("Customer", customerSchema, "customers");
