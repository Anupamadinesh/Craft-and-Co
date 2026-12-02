import mongoose from "mongoose";

const connection = mongoose.createConnection();
let connectionAttempt;
let developmentFallbackWarned = false;

const productSchema = new mongoose.Schema(
  {
    name: String,
    description: String,
    cat: String,
    mat: String,
    age: String,
    price: Number,
    mrp: Number,
    gst: Number,
    stock: Number,
    lead: Number,
    rating: Number,
    img: String,
    images: mongoose.Schema.Types.Mixed,
    pos: String,
    contain: Boolean,
    sellerId: mongoose.Schema.Types.ObjectId,
    sellerName: String,
    status: String,
    active: Boolean,
    hasVariants: Boolean,
    variantOptions: mongoose.Schema.Types.Mixed,
    variants: mongoose.Schema.Types.Mixed,
  },
  { strict: false, collection: "products" }
);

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

const categorySchema = new mongoose.Schema(
  {
    slug: String,
    name: String,
    image: String,
    active: Boolean,
    sortOrder: Number
  },
  { strict: false, collection: "categories" }
);

export class CatalogServiceError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.name = "CatalogServiceError";
    this.status = status;
  }
}

export function isSellerCatalogConnected() {
  return connection.readyState === 1;
}

export async function connectSellerCatalog() {
  let uri = process.env.SELLER_MONGODB_URI;

  if (!uri) {
    if (process.env.NODE_ENV === "production") {
      throw new CatalogServiceError(
        "SELLER_MONGODB_URI is required in production"
      );
    }

    uri = process.env.MONGO_URI || process.env.MONGODB_URI;

    if (!uri) {
      throw new CatalogServiceError(
        "Seller catalog database is not configured"
      );
    }

    if (!developmentFallbackWarned) {
      console.warn(
        "SELLER_MONGODB_URI is unset; using the shared development database connection"
      );
      developmentFallbackWarned = true;
    }
  }

  if (connection.readyState === 1) {
    return connection;
  }

  if (!connectionAttempt) {
    connectionAttempt = connection
      .openUri(uri, { serverSelectionTimeoutMS: 8000 })
      .finally(() => {
        connectionAttempt = null;
      });
  }

  try {
    await connectionAttempt;
    return connection;
  } catch {
    throw new CatalogServiceError(
      "Seller catalog database is unavailable"
    );
  }
}

export async function getSellerCatalogModels() {
  await connectSellerCatalog();

  const Product = connection.models.SellerCatalogProduct ||
    connection.model("SellerCatalogProduct", productSchema, "products");
  const Seller = connection.models.SellerCatalogSeller ||
    connection.model("SellerCatalogSeller", sellerSchema, "sellers");
  const Category = connection.models.SellerCatalogCategory ||
    connection.model("SellerCatalogCategory", categorySchema, "categories");

  return { Product, Seller, Category };
}

export async function verifySellerCatalogItems(items) {
  try {
    const { Product, Seller } = await getSellerCatalogModels();
    const productIds = items.map(({ productId }) => productId.toLowerCase());
    const products = await Product.find({
      _id: { $in: productIds },
      status: "approved",
      active: true
    })
      .select(
        "name price gst stock lead img images sellerId sellerName status active"
      )
      .lean();

    if (products.length !== productIds.length) {
      throw new CatalogServiceError(
        "Some products are no longer available",
        409
      );
    }

    const sellerIds = [...new Set(
      products.map((product) => String(product.sellerId))
    )];
    const sellers = await Seller.find({
      _id: { $in: sellerIds },
      status: "approved"
    })
      .select("shopName state shipPrefixes codPrefixes days")
      .lean();

    const productsById = new Map(
      products.map((product) => [String(product._id), product])
    );
    const sellersById = new Map(
      sellers.map((seller) => [String(seller._id), seller])
    );

    return items.map(({ productId, quantity }) => {
      const product = productsById.get(productId.toLowerCase());
      const seller = product && sellersById.get(String(product.sellerId));

      if (!product || !seller) {
        throw new CatalogServiceError(
          "Some products are no longer available",
          409
        );
      }

      if (!Number.isSafeInteger(quantity) || quantity < 1) {
        throw new CatalogServiceError("Invalid product quantity", 400);
      }

      if (!Number.isFinite(Number(product.stock)) ||
          Number(product.stock) < quantity) {
        throw new CatalogServiceError(
          `Insufficient stock for ${product.name}`,
          409
        );
      }

      return {
        productId: String(product._id),
        sellerId: String(product.sellerId),
        sellerName: seller.shopName || product.sellerName || "Seller",
        name: product.name,
        img: product.img,
        price: Number(product.price),
        gst: Number(product.gst) || 0,
        stock: Number(product.stock),
        lead: Number(product.lead) || 0,
        quantity,
        sellerState: seller.state || "",
        shipPrefixes: seller.shipPrefixes || "",
        codPrefixes: seller.codPrefixes || "",
        days: seller.days || ""
      };
    });
  } catch (error) {
    if (error instanceof CatalogServiceError) {
      throw error;
    }

    throw new CatalogServiceError(
      "Unable to access seller product catalog"
    );
  }
}
