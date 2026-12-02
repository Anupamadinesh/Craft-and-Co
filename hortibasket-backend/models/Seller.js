import mongoose from "mongoose";

const sellerSchema = new mongoose.Schema(
  {
    shopName: String,
    state: String,
    shipPrefixes: String,
    codPrefixes: String,
    days: String,
    status: String
  },
  { strict: false, collection: "sellers" }
);

export default mongoose.model("CatalogSeller", sellerSchema, "sellers");
