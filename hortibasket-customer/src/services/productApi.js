const API_URL = (
  import.meta.env.VITE_CUSTOMER_API_URL ||
  "http://localhost:5000"
)
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");

const PLACEHOLDER_IMAGE =
  "/images/placeholder.jpg";

// ==========================================
// IMAGE PATH NORMALIZATION
// ==========================================

function catalogImageUrl(path) {
  const cleanPath = path
    .replace(/^\/+/, "")
    .replace(/^(?:(?:uploads|catalog-images)\/)+/i, "");

  if (!cleanPath) {
    return PLACEHOLDER_IMAGE;
  }

  return `${API_URL}/catalog-images/${cleanPath}`;
}

// ==========================================
// CONVERT PRODUCT IMAGE URL
// ==========================================

export function getImageUrl(img) {
  if (typeof img !== "string" || !img.trim()) {
    return PLACEHOLDER_IMAGE;
  }

  const value = img.trim();

  // Handle existing absolute URLs.

  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);

      if (url.username || url.password) {
        return PLACEHOLDER_IMAGE;
      }

      // Seller-uploaded images.

      if (
        /^\/(?:uploads|catalog-images)\//i.test(
          url.pathname
        )
      ) {
        return (
          catalogImageUrl(url.pathname) +
          url.search
        );
      }

      // Keep external product images unchanged.

      return url.href;

    } catch {
      return PLACEHOLDER_IMAGE;
    }
  }

  // Reject unsupported URL schemes.

  if (
    /^[a-z][a-z0-9+.-]*:/i.test(value) ||
    value.startsWith("//")
  ) {
    return PLACEHOLDER_IMAGE;
  }

  // Normalize Windows-style path separators.

  const normalized = value.replace(/\\/g, "/");

  const relativePath = normalized.replace(
    /^\/+/,
    ""
  );

  // Customer frontend static images.

  if (/^images\//i.test(relativePath)) {
    return `/${relativePath}`;
  }

  // Seller-uploaded images and existing
  // catalog image paths.

  return catalogImageUrl(relativePath);
}

// ==========================================
// NORMALIZE IMAGE ARRAYS
// ==========================================

function normalizeImages(images) {
  if (!Array.isArray(images)) {
    return [];
  }

  return [
    ...new Set(
      images
        .filter(
          (image) =>
            typeof image === "string" &&
            image.trim()
        )
        .map(getImageUrl)
    )
  ];
}

// ==========================================
// NUMBER HELPERS
// ==========================================

function toNumber(value, fallback = 0) {
  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return fallback;
  }

  const number = Number(value);

  return Number.isFinite(number)
    ? number
    : fallback;
}

function normalizeStock(value) {
  return Math.max(
    0,
    Math.floor(toNumber(value))
  );
}

// ==========================================
// FETCH PRODUCT CATEGORIES
// ==========================================

export async function getCategories({
  signal
} = {}) {
  const response = await fetch(
    `${API_URL}/api/categories`,
    {
      method: "GET",
      cache: "no-store",
      signal
    }
  );

  if (!response.ok) {
    throw new Error(
      `Unable to load categories (${response.status})`
    );
  }

  const data = await response.json();

  if (!Array.isArray(data)) {
    throw new Error(
      "Invalid categories response"
    );
  }

  return data
    .filter(
      (category) =>
        category &&
        typeof category.id === "string" &&
        typeof category.name === "string"
    )
    .map((category) => ({
      ...category,

      image: category.image
        ? getImageUrl(category.image)
        : ""
    }));
}

// ==========================================
// NORMALIZE PRODUCT VARIANTS
// ==========================================

function normalizeVariant(variant) {
  const images = normalizeImages(
    variant.images
  );

  const price = toNumber(variant.price);

  return {
    ...variant,

    variantId: String(
      variant.variantId || ""
    ),

    attributes:
      variant.attributes &&
      typeof variant.attributes === "object" &&
      !Array.isArray(variant.attributes)
        ? variant.attributes
        : {},

    price,

    mrp: toNumber(
      variant.mrp,
      price
    ),

    stock: normalizeStock(
      variant.stock
    ),

    images,

    active: variant.active !== false
  };
}

// ==========================================
// NORMALIZE PRODUCT
// ==========================================

function normalizeProduct(product) {
  const images = normalizeImages(
    product.images
  );

  const variants = Array.isArray(
    product.variants
  )
    ? product.variants
        .filter(
          (variant) =>
            variant &&
            typeof variant === "object"
        )
        .map(normalizeVariant)
    : [];

  const activeVariants = variants.filter(
    (variant) => variant.active
  );

  const variantImage = activeVariants
    .flatMap(
      (variant) => variant.images
    )
    .find(Boolean);

  // Image priority:
  // 1. Main product image
  // 2. Product gallery image
  // 3. Active variant image
  // 4. Placeholder

  const mainImage =
    typeof product.img === "string" &&
    product.img.trim()
      ? getImageUrl(product.img)
      : images[0] ||
        variantImage ||
        PLACEHOLDER_IMAGE;

  const price = toNumber(product.price);

  return {
    ...product,

    id: String(
      product._id || product.id || ""
    ),

    seller:
      product.sellerName ||
      "HortiBasket Seller",

    img: mainImage,

    images,

    variants,

    variantOptions: Array.isArray(
      product.variantOptions
    )
      ? product.variantOptions
      : [],

    price,

    mrp: toNumber(
      product.mrp,
      price
    ),

    gst: toNumber(product.gst),

    stock: normalizeStock(
      product.stock
    ),

    lead: toNumber(product.lead),

    rating: toNumber(product.rating),

    pos: product.pos || "50% 50%",

    contain: Boolean(product.contain)
  };
}

// ==========================================
// FETCH APPROVED PRODUCTS
// ==========================================

export async function getProducts({
  signal
} = {}) {
  const response = await fetch(
    `${API_URL}/api/products`,
    {
      method: "GET",
      cache: "no-store",
      signal
    }
  );

  if (!response.ok) {
    throw new Error(
      `Unable to load products (${response.status})`
    );
  }

  const data = await response.json();

  if (!Array.isArray(data)) {
    throw new Error(
      "Invalid products response"
    );
  }

  return data
    .filter(
      (product) =>
        product &&
        typeof product === "object"
    )
    .map(normalizeProduct);
}