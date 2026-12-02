const crypto = require("crypto");

const MAX_STOCK = Number.MAX_SAFE_INTEGER;

function createVariantError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function generateSku(productName, attributes = {}) {
  const normalize = (value) => String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const parts = [normalize(productName)];
  for (const [name, value] of Object.entries(attributes || {}).sort(([a], [b]) => a.localeCompare(b))) {
    parts.push(normalize(name), normalize(value));
  }
  const stem = parts.filter(Boolean).join("-").slice(0, 76).replace(/-+$/g, "");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `HB-${stem || "PRODUCT"}-${suffix}`.slice(0, 100);
}

function normalizeSimpleSku(value, productName) {
  const sku = String(value || "").trim().toUpperCase() || generateSku(productName);
  if (sku.length > 100) {
    throw createVariantError("SKU must be 100 characters or fewer");
  }
  return sku;
}

function parseJsonObject(value, label) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "object") return value;
  if (typeof value !== "string") {
    throw createVariantError(`${label} must be valid JSON`);
  }
  try {
    return JSON.parse(value);
  } catch {
    throw createVariantError(`${label} must be valid JSON`);
  }
}

function normalizeVariantOptions(value) {
  const options = parseJsonObject(value, "Variation options");
  if (!options) return [];
  if (!Array.isArray(options)) {
    throw createVariantError("Variation options must be an array");
  }

  const names = new Set();
  return options.map((option) => {
    const name = String(option?.name || "").trim();
    if (!name || name.length > 50) {
      throw createVariantError("Variation type names must be between 1 and 50 characters");
    }
    const key = name.toLowerCase();
    if (names.has(key)) {
      throw createVariantError("Variation type names must be unique");
    }
    names.add(key);
    if (!Array.isArray(option.values) || option.values.length === 0) {
      throw createVariantError(`Add at least one value for ${name}`);
    }

    const values = option.values.map((item) => {
      const label = String(typeof item === "string" ? item : item?.label || "").trim();
      const valueText = String(typeof item === "string" ? item : item?.value || label).trim();
      if (!label || !valueText) {
        throw createVariantError(`Invalid value for ${name}`);
      }
      return {
        label,
        value: valueText,
        color: typeof item === "object" ? String(item.color || "").trim() : ""
      };
    });
    const labels = new Set(values.map((item) => item.value.toLowerCase()));
    if (labels.size !== values.length) {
      throw createVariantError(`Variation values for ${name} must be unique`);
    }
    return { name, values };
  });
}

function normalizeVariants(value, existingVariants = [], { productName = "" } = {}) {
  const variants = parseJsonObject(value, "Variants");
  if (!variants) return [];
  if (!Array.isArray(variants)) {
    throw createVariantError("Variants must be an array");
  }

  const existingById = new Map(
    existingVariants.map((variant) => [String(variant.variantId), variant])
  );
  const skus = new Set();
  const combinations = new Set();
  const normalized = [];

  for (const item of variants) {
    const sku = String(item?.sku || "").trim().toUpperCase();
    const price = Number(item?.price);
    const mrp = Number(item?.mrp);
    const stock = Number(item?.stock);
    if (!Number.isFinite(price) || price < 0 ||
        !Number.isFinite(mrp) || mrp < 0 ||
        mrp < price) {
      throw createVariantError(`Invalid price or MRP for SKU ${sku}`);
    }
    if (!Number.isSafeInteger(stock) || stock < 0 || stock > MAX_STOCK) {
      throw createVariantError(`Invalid stock for SKU ${sku}`);
    }

    const attributes = item?.attributes && typeof item.attributes === "object" &&
      !Array.isArray(item.attributes)
      ? item.attributes
      : null;
    if (!attributes || Object.keys(attributes).length === 0 ||
        Object.values(attributes).some((value) => !String(value || "").trim())) {
      throw createVariantError("Every variant requires attributes");
    }

    const normalizedAttributes = {};
    const entries = Object.entries(attributes)
      .map(([name, value]) => [String(name).trim().toLowerCase(), String(value).trim()])
      .sort(([left], [right]) => left.localeCompare(right));
    for (const [name, value] of entries) normalizedAttributes[name] = value;
    const combination = JSON.stringify(entries);
    if (combinations.has(combination)) {
      throw createVariantError("Duplicate variant attribute combinations are not allowed");
    }
    combinations.add(combination);

    const suppliedId = String(item?.variantId || "").trim();
    const existing = suppliedId ? existingById.get(suppliedId) : null;
    const variantId = existing ? suppliedId : suppliedId || crypto.randomUUID();
    const normalizedSku = String(sku || existing?.sku || generateSku(productName, normalizedAttributes))
      .trim()
      .toUpperCase();
    if (!normalizedSku || normalizedSku.length > 100) {
      throw createVariantError("Every variant requires a valid SKU");
    }
    if (skus.has(normalizedSku)) {
      const error = createVariantError(`Duplicate SKU: ${normalizedSku}`, 409);
      error.sku = normalizedSku;
      error.variantId = variantId;
      throw error;
    }
    skus.add(normalizedSku);
    const keepImages = Array.isArray(item?.images)
      ? item.images.filter((image) => typeof image === "string")
      : [];

    normalized.push({
      variantId,
      sku: normalizedSku,
      attributes: normalizedAttributes,
      price,
      mrp,
      stock,
      images: keepImages.slice(0, 8),
      active: item?.active === false || item?.active === "false" ? false : true
    });
  }

  return normalized;
}

function preserveExistingVariantState(variants, existingVariants = []) {
  const existingById = new Map(
    existingVariants.map((variant) => [String(variant.variantId), variant])
  );
  const submittedIds = new Set();
  const normalized = variants.map((variant) => {
    const variantId = String(variant.variantId);
    const previous = existingById.get(variantId);
    submittedIds.add(variantId);
    return previous
      ? { ...variant, stock: previous.stock }
      : variant;
  });

  for (const previous of existingVariants) {
    if (submittedIds.has(String(previous.variantId))) continue;
    normalized.push({
      ...(typeof previous.toObject === "function" ? previous.toObject() : previous),
      active: false
    });
  }

  return normalized;
}

async function validateSkuUniqueness(
  Product,
  { variants = [], simpleSku = "", sellerId, excludedProductId } = {}
) {
  const variantSkus = variants.map((variant) => String(variant.sku).trim().toUpperCase());
  const allSkus = [
    ...variantSkus,
    ...(simpleSku ? [String(simpleSku).trim().toUpperCase()] : [])
  ];
  const skus = [...new Set(allSkus)];
  if (!skus.length) return;
  if (skus.length !== allSkus.length) {
    throw createVariantError("Duplicate SKU in this product", 409);
  }

  const filter = {
    ...(sellerId ? { sellerId } : {}),
    $or: [
      { sku: { $in: skus } },
      { "variants.sku": { $in: skus } },
      { catalogSkus: { $in: skus } }
    ]
  };
  if (excludedProductId) filter._id = { $ne: excludedProductId };
  const conflicts = await Product.find(filter).select("sku variants.sku").lean();
  const existingSkus = new Set();
  for (const product of conflicts) {
    if (product.sku) existingSkus.add(String(product.sku).trim().toUpperCase());
    for (const variant of product.variants || []) {
      existingSkus.add(String(variant.sku || "").trim().toUpperCase());
    }
  }
  const duplicate = skus.find((sku) => existingSkus.has(sku));
  if (duplicate) {
    const matchingVariant = variants.find((variant) => variant.sku === duplicate);
    const error = createVariantError(`SKU already exists: ${duplicate}`, 409);
    error.sku = duplicate;
    if (matchingVariant) error.variantId = matchingVariant.variantId;
    throw error;
  }
}

module.exports = {
  MAX_STOCK,
  generateSku,
  normalizeSimpleSku,
  normalizeVariantOptions,
  normalizeVariants,
  preserveExistingVariantState,
  parseJsonObject,
  validateSkuUniqueness
};
