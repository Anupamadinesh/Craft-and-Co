const mongoose = require("mongoose");
const Product = require("../models/Product");

const MAX_STOCK = Number.MAX_SAFE_INTEGER;

function createInventoryError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function validateQuantity(quantity) {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw createInventoryError(
      "Quantity must be a positive safe integer",
      400
    );
  }
}

function classifyStock(stock) {
  if (stock === 0) return "out-of-stock";
  if (stock < 5) return "low-stock";
  return "in-stock";
}

async function getSellerInventory(sellerId) {
  return Product.find({ sellerId })
    .select("name img price mrp cat stock status active hasVariants variantOptions variants createdAt updatedAt")
    .sort({ updatedAt: -1, createdAt: -1 })
    .lean();
}

async function getSellerInventorySummary(sellerId) {
  const [summary = {}] = await Product.aggregate([
    { $match: { sellerId: new mongoose.Types.ObjectId(sellerId) } },
    {
      $group: {
        _id: null,
        totalProducts: { $sum: 1 },
        totalAvailableUnits: { $sum: { $ifNull: ["$stock", 0] } },
        inStockProducts: {
          $sum: { $cond: [{ $gte: ["$stock", 5] }, 1, 0] }
        },
        lowStockProducts: {
          $sum: {
            $cond: [
              { $and: [{ $gte: ["$stock", 1] }, { $lt: ["$stock", 5] }] },
              1,
              0
            ]
          }
        },
        outOfStockProducts: {
          $sum: { $cond: [{ $eq: [{ $ifNull: ["$stock", 0] }, 0] }, 1, 0] }
        }
      }
    }
  ]);

  return {
    totalProducts: summary.totalProducts || 0,
    totalAvailableUnits: summary.totalAvailableUnits || 0,
    inStockProducts: summary.inStockProducts || 0,
    lowStockProducts: summary.lowStockProducts || 0,
    outOfStockProducts: summary.outOfStockProducts || 0
  };
}

async function adjustSellerStock(
  sellerId,
  productId,
  action,
  quantity,
  options = {}
) {
  const { session, variantId } = options;
  if (!["add", "remove"].includes(action)) {
    throw createInventoryError("Action must be add or remove", 400);
  }
  validateQuantity(quantity);

  const delta = action === "add" ? quantity : -quantity;
  if (variantId) {
    const filter = {
      _id: productId,
      sellerId,
      hasVariants: true,
      "variants.variantId": variantId
    };
    if (action === "remove") {
      filter.variants = {
        $elemMatch: {
          variantId,
          stock: { $gte: quantity }
        }
      };
    }

    const updated = await Product.findOneAndUpdate(
      filter,
      [
        {
          $set: {
            variants: {
              $map: {
                input: "$variants",
                as: "v",
                in: {
                  $mergeObjects: [
                    "$$v",
                    {
                      stock: {
                        $cond: [
                          { $eq: ["$$v.variantId", variantId] },
                          { $add: [{ $ifNull: ["$$v.stock", 0] }, delta] },
                          "$$v.stock"
                        ]
                      }
                    }
                  ]
                }
              }
            }
          }
        },
        {
          $set: {
            stock: {
              $reduce: {
                input: "$variants",
                initialValue: 0,
                in: {
                  $add: [
                    "$$value",
                    {
                      $cond: [
                        { $ne: ["$$this.active", false] },
                        { $ifNull: ["$$this.stock", 0] },
                        0
                      ]
                    }
                  ]
                }
              }
            }
          }
        }
      ],
      { new: true, session }
    );

    if (updated) return updated;

    const ownedVariant = await Product.exists({
      _id: productId,
      sellerId,
      "variants.variantId": variantId
    }).session(session || null);
    if (!ownedVariant) {
      throw createInventoryError("Variant not found", 404);
    }
    throw createInventoryError(
      action === "remove"
        ? "There is not enough stock to remove that quantity"
        : "The resulting stock exceeds the supported safe integer range",
      409
    );
  }

  const nextStock = { $add: [{ $ifNull: ["$stock", 0] }, delta] };
  const product = await Product.findOneAndUpdate(
    {
      _id: productId,
      sellerId,
      $expr: {
        $and: [
          {
            $eq: [
              { $mod: [{ $ifNull: ["$stock", 0] }, 1] },
              0
            ]
          },
          { $gte: [nextStock, 0] },
          { $lte: [nextStock, MAX_STOCK] }
        ]
      }
    },
    { $inc: { stock: delta } },
    { new: true, runValidators: true, session }
  );

  if (product) return product;

  const ownedProduct = await Product.exists({
    _id: productId,
    sellerId
  }).session(session || null);

  if (!ownedProduct) {
    throw createInventoryError("Product not found", 404);
  }

  throw createInventoryError(
    action === "remove"
      ? "There is not enough stock to remove that quantity"
      : "The resulting stock exceeds the supported safe integer range",
    409
  );
}

async function setSellerStock(sellerId, productId, stock) {
  if (!Number.isSafeInteger(stock) || stock < 0) {
    throw createInventoryError(
      "Stock must be a non-negative safe integer",
      400
    );
  }

  const current = await Product.findOne({
    _id: productId,
    sellerId
  })
    .select("stock hasVariants")
    .lean();

  if (!current) {
    throw createInventoryError("Product not found", 404);
  }
  if (current.hasVariants) {
    throw createInventoryError(
      "Use variant-level stock adjustments for variable products",
      409
    );
  }

  if (!Number.isSafeInteger(current.stock) || current.stock < 0) {
    throw createInventoryError(
      "Product stock is invalid and cannot be updated",
      409
    );
  }

  if (current.stock === stock) {
    return Product.findOne({ _id: productId, sellerId });
  }

  const product = await Product.findOneAndUpdate(
    { _id: productId, sellerId, stock: current.stock },
    { $set: { stock } },
    { new: true, runValidators: true }
  );

  if (product) return product;

  throw createInventoryError(
    "Stock changed concurrently. Refresh and try again.",
    409
  );
}

module.exports = {
  MAX_STOCK,
  adjustSellerStock,
  classifyStock,
  getSellerInventory,
  getSellerInventorySummary,
  setSellerStock,
  validateQuantity
};
