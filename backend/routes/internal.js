
const express = require("express");
const mongoose = require("mongoose");
const crypto = require("crypto");

const Product = require("../models/Product");
const Seller = require("../models/Seller");

const router = express.Router();

// Secure backend-to-backend authentication
function protectInternal(req, res, next) {
  const expected = process.env.INTERNAL_API_KEY;
  const received = req.get("x-internal-api-key");

  if (!expected) {
    return res.status(503).json({
      message: "Internal API is not configured"
    });
  }

  if (!received) {
    return res.status(401).json({
      message: "Unauthorized request"
    });
  }

  const a = Buffer.from(expected);
  const b = Buffer.from(received);

  if (
    a.length !== b.length ||
    !crypto.timingSafeEqual(a, b)
  ) {
    return res.status(401).json({
      message: "Unauthorized request"
    });
  }

  next();
}

router.use(protectInternal);

// Verify product details for customer checkout
router.post("/products/verify", async (req, res) => {
  try {
    const { items } = req.body;

    if (
      !Array.isArray(items) ||
      items.length === 0 ||
      items.length > 100
    ) {
      return res.status(400).json({
        message: "Invalid cart items"
      });
    }

    const quantities = new Map();

    for (const item of items) {
      if (
        !item ||
        typeof item.productId !== "string" ||
        !mongoose.isValidObjectId(item.productId) ||
        !Number.isSafeInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 100
      ) {
        return res.status(400).json({
          message: "Invalid product ID or quantity"
        });
      }

      const id = item.productId.toLowerCase();

      const quantity =
        (quantities.get(id) || 0) + item.quantity;

      if (quantity > 100) {
        return res.status(400).json({
          message: "Maximum quantity exceeded"
        });
      }

      quantities.set(id, quantity);
    }

    const products = await Product.find({
      _id: { $in: [...quantities.keys()] },
      status: "approved",
      active: true
    }).lean();

    if (products.length !== quantities.size) {
      return res.status(409).json({
        message: "Some products are no longer available"
      });
    }

    const sellerIds = [
      ...new Set(
        products.map((p) => String(p.sellerId))
      )
    ];

    const sellers = await Seller.find({
      _id: { $in: sellerIds },
      status: "approved"
    })
      .select(
        "shopName state shipPrefixes codPrefixes days"
      )
      .lean();

    const sellerMap = new Map(
      sellers.map((s) => [String(s._id), s])
    );

    const verifiedItems = [];

    for (const product of products) {
      const quantity = quantities.get(
        String(product._id)
      );

      const seller = sellerMap.get(
        String(product.sellerId)
      );

      if (!seller) {
        return res.status(409).json({
          message: `${product.name} is unavailable`
        });
      }

      if (product.stock < quantity) {
        return res.status(409).json({
          message: `Insufficient stock for ${product.name}`
        });
      }

      verifiedItems.push({
        productId: product._id,
        sellerId: product.sellerId,
        sellerName: seller.shopName,

        name: product.name,
        img: product.img,
        price: product.price,
        gst: product.gst,
        stock: product.stock,
        lead: product.lead,

        quantity,

        subtotal:
          Math.round(
            product.price * quantity * 100
          ) / 100,

        sellerState: seller.state,
        shipPrefixes: seller.shipPrefixes,
        codPrefixes: seller.codPrefixes,
        days: seller.days
      });
    }

    return res.json({
      success: true,
      items: verifiedItems
    });

  } catch (error) {
    console.error(
      "Internal product verification error:",
      error
    );

    return res.status(500).json({
      message: "Unable to verify products"
    });
  }
});

module.exports = router;
