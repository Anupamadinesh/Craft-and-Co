
import mongoose from "mongoose";

const sellerProductSchema = new mongoose.Schema(
  {
    name: String,
    price: Number,
    gst: Number,
    stock: Number,

    img: {
      type: String,
      default: ""
    },

    sellerId: mongoose.Schema.Types.ObjectId,
    status: String,
    active: Boolean
  },
  {
    strict: false,
    timestamps: true,
    collection: "products"
  }
);

export default mongoose.model(
  "SellerProduct",
  sellerProductSchema,
  "products"
);
