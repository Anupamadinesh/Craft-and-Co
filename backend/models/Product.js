const mongoose = require("mongoose");
const crypto = require("crypto");

const variantOptionValueSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 80 },
    value: { type: String, required: true, trim: true, maxlength: 80 },
    color: { type: String, default: "" }
  },
  { _id: false }
);

const variantOptionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 50 },
    values: {
      type: [variantOptionValueSchema],
      validate: {
        validator: (values) => values.length > 0,
        message: "A variation type must contain at least one value"
      }
    }
  },
  { _id: false }
);

const productVariantSchema = new mongoose.Schema(
  {
    variantId: {
      type: String,
      required: true,
      default: () => crypto.randomUUID(),
      trim: true,
      index: true
    },
    sku: { type: String, required: true, trim: true, uppercase: true, maxlength: 100 },
    attributes: { type: Map, of: String, required: true },
    price: { type: Number, required: true, min: 0 },
    mrp: { type: Number, required: true, min: 0 },
    stock: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Variant stock must be a non-negative safe integer"
      }
    },
    images: {
      type: [String],
      default: [],
      validate: {
        validator: (images) => images.length <= 8,
        message: "A variant can contain at most 8 images"
      }
    },
    active: { type: Boolean, default: true }
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },

    description: {
      type: String,
      required: true
    },

    cat: {
      type: String,
      required: true,
      trim: true,
      index: true
    },

    mat: {
      type: String,
      default: ""
    },

    age: {
      type: String,
      default: "All"
    },

    price: {
      type: Number,
      required: true,
      min: 0
    },
    sku: {
      type: String,
      default: "",
      trim: true,
      uppercase: true,
      maxlength: 100
    },

    mrp: {
      type: Number,
      required: true,
      min: 0
    },

    gst: {
      type: Number,
      required: true,
      min: 0
    },
    stock: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Stock must be a non-negative safe integer"
      }
    },
    hasVariants: { type: Boolean, default: false },
    variantOptions: { type: [variantOptionSchema], default: [] },
    variants: { type: [productVariantSchema], default: [] },
    catalogSkus: {
      type: [String],
      default: undefined,
      select: false
    },

    lead: {
      type: Number,
      default: 0
    },

    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5
    },

    // Local uploaded image path
    img: {
      type: String,
      default: ""
    },

    pos: {
      type: String,
      default: "50% 50%"
    },

    contain: {
      type: Boolean,
      default: false
    },
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Seller",
      required: true,
      index: true
    },

    sellerName: {
      type: String,
      required: true
    },

    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true
    },
    rejectionReason: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500
    },

    active: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);

productSchema.index({ status: 1, active: 1, cat: 1 });
productSchema.index({ "variants.variantId": 1 });
productSchema.index({ "variants.sku": 1 });
productSchema.index(
  { sellerId: 1, catalogSkus: 1 },
  { unique: true, partialFilterExpression: { catalogSkus: { $exists: true } } }
);

productSchema.pre("validate", function deriveVariantFields() {
  if (!this.hasVariants) {
    this.variantOptions = [];
    this.variants = [];
    const simpleSku = String(this.sku || "").trim().toUpperCase();
    this.sku = simpleSku;
    this.catalogSkus = simpleSku ? [simpleSku] : undefined;
    return;
  }

  if (!Array.isArray(this.variants) || this.variants.length === 0) {
    this.invalidate("variants", "A variable product must contain at least one variant");
    return;
  }

  const optionNames = new Set();
  for (const option of this.variantOptions || []) {
    const name = String(option.name || "").trim().toLowerCase();
    if (!name) {
      this.invalidate("variantOptions", "Variation type names are required");
      return;
    }
    if (optionNames.has(name)) {
      this.invalidate("variantOptions", "Variation type names must be unique");
      return;
    }
    optionNames.add(name);
  }

  const skus = new Set();
  const combinations = new Set();
  for (const variant of this.variants) {
    const sku = String(variant.sku || "").trim().toUpperCase();
    if (!sku) {
      this.invalidate("variants", "Every variant requires a SKU");
      return;
    }
    if (skus.has(sku)) {
      this.invalidate("variants", "Variant SKUs must be unique");
      return;
    }
    skus.add(sku);
    variant.sku = sku;

    if (!Number.isFinite(variant.mrp) || !Number.isFinite(variant.price) ||
        variant.mrp < variant.price) {
      this.invalidate("variants", "Variant MRP cannot be less than selling price");
      return;
    }

    const attributes = variant.attributes instanceof Map
      ? variant.attributes
      : new Map(Object.entries(variant.attributes || {}));
    variant.attributes = attributes;

    const attributeEntries = [...attributes.entries()]
      .map(([name, value]) => [String(name).trim().toLowerCase(), String(value).trim()])
      .sort(([leftName], [rightName]) => leftName.localeCompare(rightName));
    if (attributeEntries.length === 0 ||
        attributeEntries.some(([, value]) => !value)) {
      this.invalidate("variants", "Every variant requires attributes");
      return;
    }
    const combination = JSON.stringify(attributeEntries);
    if (combinations.has(combination)) {
      this.invalidate("variants", "Duplicate variant attribute combinations are not allowed");
      return;
    }
    combinations.add(combination);

    if (!variant.variantId) variant.variantId = crypto.randomUUID();
  }

  this.sku = "";
  this.catalogSkus = [...skus];
  const activeVariants = this.variants.filter((variant) => variant.active !== false);
  this.stock = activeVariants.reduce((total, variant) => total + (variant.stock || 0), 0);
  const activePrices = activeVariants.map((variant) => variant.price);
  if (activePrices.length > 0) {
    this.price = Math.min(...activePrices);
    this.mrp = Math.min(...this.variants.map((variant) => variant.mrp));
  }
});

module.exports = mongoose.model("Product", productSchema, "products");