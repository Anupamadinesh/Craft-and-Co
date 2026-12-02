import mongoose from "mongoose";

// The shape of one product document in MongoDB.
const productSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    cat: { type: String, required: true, index: true },
    mat: String,
    age: String,
    price: { type: Number, required: true, min: 0 }, // GST included
    mrp: { type: Number, required: true, min: 0 },
    seller: { type: String, required: true },
    gst: { type: Number, required: true }, // percent
    lead: { type: Number, default: 0 },
    rating: { type: Number, default: 0 },
    img: String,
    images: { type: [String], default: undefined },
    hasVariants: { type: Boolean, default: false },
    variantOptions: { type: mongoose.Schema.Types.Mixed, default: undefined },
    variants: { type: mongoose.Schema.Types.Mixed, default: undefined },
    pos: String,
    contain: Boolean,
  },
  { timestamps: true }
);

export default mongoose.model("Product", productSchema);
