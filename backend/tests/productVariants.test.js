const test = require("node:test");
const assert = require("node:assert/strict");
const Product = require("../models/Product");
const {
  generateSku,
  normalizeVariants,
  preserveExistingVariantState,
  validateSkuUniqueness
} = require("../services/variantService");

function productDocument(overrides = {}) {
  return new Product({
    name: "Handmade craft",
    description: "A hand-finished craft item",
    cat: "crafts",
    price: 250,
    mrp: 300,
    gst: 5,
    stock: 4,
    sku: "CRAFT-001",
    img: "/uploads/products/craft.jpg",
    sellerId: "507f1f77bcf86cd799439011",
    sellerName: "Craft Seller",
    ...overrides
  });
}

test("validates simple products without callback middleware errors", async () => {
  const product = productDocument();

  await assert.doesNotReject(product.validate());
  assert.equal(product.hasVariants, false);
  assert.deepEqual(product.variants, []);
  assert.equal(product.stock, 4);
  assert.equal(product.sku, "CRAFT-001");
  assert.deepEqual(product.catalogSkus, ["CRAFT-001"]);
});

test("validates generated size and colour variants and derives parent values", async () => {
  const product = productDocument({
    hasVariants: true,
    variantOptions: [
      { name: "Size", values: [{ label: "Small", value: "Small" }] },
      { name: "Colour", values: [{ label: "Red", value: "Red", color: "#ff0000" }] }
    ],
    variants: [
      {
        sku: "craft-small-red",
        attributes: { size: "Small", colour: "Red" },
        price: 240,
        mrp: 300,
        stock: 3,
        active: true
      },
      {
        sku: "craft-large-blue",
        attributes: { size: "Large", colour: "Blue" },
        price: 260,
        mrp: 320,
        stock: 5,
        active: true
      }
    ]
  });

  await product.validate();

  assert.equal(product.variants.length, 2);
  assert.ok(product.variants.every((variant) => variant.variantId));
  assert.equal(product.stock, 8);
  assert.equal(product.price, 240);
  assert.equal(product.mrp, 300);
});

test("validates edits while preserving variant IDs and recalculating stock", async () => {
  const product = productDocument({
    hasVariants: true,
    variantOptions: [
      { name: "Size", values: [{ label: "Small", value: "Small" }] },
      { name: "Colour", values: [{ label: "Red", value: "Red" }] }
    ],
    variants: [{
      variantId: "variant-small-red",
      sku: "CRAFT-SM-RED",
      attributes: { size: "Small", colour: "Red" },
      price: 240,
      mrp: 300,
      stock: 3,
      active: true
    }]
  });
  await product.validate();

  product.variants[0].price = 220;
  product.variants[0].stock = 6;
  await product.validate();

  assert.equal(product.variants[0].variantId, "variant-small-red");
  assert.equal(product.price, 220);
  assert.equal(product.stock, 6);
});

test("generates variants with readable SKUs and preserves existing SKUs on edits", () => {
  const generated = normalizeVariants([{
    attributes: { size: "Small", colour: "Sage" },
    price: 100,
    mrp: 120,
    stock: 2
  }], [], { productName: "Handmade Candle" })[0];
  assert.match(generated.sku, /^HB-HANDMADE-CANDLE-COLOUR-SAGE-SIZE-SMALL-[A-F0-9]{6}$/);

  const edited = normalizeVariants([{
    variantId: "variant-small-sage",
    attributes: { size: "Small", colour: "Sage" },
    price: 90,
    mrp: 120,
    stock: 7
  }], [{
    variantId: "variant-small-sage",
    sku: "CANDLE-SM-SAGE"
  }], { productName: "Renamed candle" })[0];
  assert.equal(edited.sku, "CANDLE-SM-SAGE");
  assert.equal(edited.stock, 7);
});

test("product edits preserve existing stock and archive removed combinations", () => {
  const existing = [
    {
      variantId: "variant-small-red",
      sku: "CRAFT-SM-RED",
      attributes: { size: "Small", colour: "Red" },
      price: 240,
      mrp: 300,
      stock: 7,
      active: true,
      images: ["/uploads/products/red.jpg"]
    },
    {
      variantId: "variant-large-blue",
      sku: "CRAFT-LG-BLUE",
      attributes: { size: "Large", colour: "Blue" },
      price: 260,
      mrp: 320,
      stock: 4,
      active: true,
      images: []
    }
  ];
  const submitted = normalizeVariants([{
    variantId: "variant-small-red",
    sku: "CRAFT-SM-RED",
    attributes: { size: "Small", colour: "Red" },
    price: 220,
    mrp: 300,
    stock: 1,
    active: true,
    images: ["/uploads/products/red.jpg"]
  }], existing, { productName: "Craft" });

  const result = preserveExistingVariantState(submitted, existing);
  assert.equal(result.length, 2);
  assert.equal(result[0].variantId, "variant-small-red");
  assert.equal(result[0].stock, 7);
  assert.equal(result[0].price, 220);
  assert.equal(result[1].variantId, "variant-large-blue");
  assert.equal(result[1].stock, 4);
  assert.equal(result[1].active, false);
});

test("preflights seller-scoped duplicate SKUs and declares a unique catalog index", async () => {
  const fakeProductModel = {
    find(filter) {
      assert.equal(String(filter.sellerId), "seller-1");
      return {
        select() {
          return {
            lean: async () => [{ sku: "HB-CANDLE-ABC123", variants: [] }]
          };
        }
      };
    }
  };
  await assert.rejects(
    validateSkuUniqueness(fakeProductModel, {
      simpleSku: "HB-CANDLE-ABC123",
      sellerId: "seller-1"
    }),
    (error) => error.status === 409 && /SKU already exists/.test(error.message)
  );

  const skuIndex = Product.schema.indexes().find(([keys, options]) =>
    keys.sellerId === 1 && keys.catalogSkus === 1 && options.unique
  );
  assert.ok(skuIndex, "seller catalog SKU index should be unique");
});
