
import { Router } from "express";
import crypto from "crypto";
import mongoose from "mongoose";
import Order from "../models/Order.js";
import Seller from "../models/Seller.js";
import SellerProduct from "../models/SellerProduct.js";
import { protectCustomer } from "../middleware/authMiddleware.js";

const router = Router();

const PRODUCT_ID_PATTERN = /^[a-f\d]{24}$/i;
const PIN_PATTERN = /^[1-9]\d{5}$/;

// Prevent caching of private order information
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

const parsePrefixes = (value) =>
  String(value || "")
    .split(/[\s,;]+/)
    .map((prefix) => prefix.trim())
    .filter((prefix) => /^\d{2}$/.test(prefix));

const roundMoney = (value) =>
  Math.round(
    (Number(value) + Number.EPSILON) * 100
  ) / 100;

class OrderValidationError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
  }
}

// ==========================================
// GET CUSTOMER ORDER HISTORY
// GET /api/orders
// ==========================================

router.get("/", protectCustomer, async (req, res) => {
  try {
    const orders = await Order.find({
      customerId: req.customer._id
    })
.select(
  "orderNumber items subtotal gst shipping total " +
  "paymentMethod paymentStatus orderStatus " +
  "cancelledAmount adjustedTotal pricingAdjustedAt " +
  "paymentCollectedAt paymentCollectedAmount " +
  "paymentVerifiedAt currency createdAt updatedAt"
)
      .sort({
        createdAt: -1,
        _id: -1
      })
      .lean();

    return res.json(orders);

  } catch (error) {
    console.error(
      "Get customer orders error:",
      error
    );

    return res.status(500).json({
      message: "Unable to load your orders"
    });
  }
});

// ==========================================
// GET INDIVIDUAL CUSTOMER ORDER
// GET /api/orders/:id
// ==========================================

router.get("/:id", protectCustomer, async (req, res) => {
  try {
    const { id } = req.params;

    // Validate MongoDB order ID
    if (!PRODUCT_ID_PATTERN.test(id)) {
      return res.status(400).json({
        message: "Invalid order ID"
      });
    }

    // Customer can access only their own orders
    const order = await Order.findOne({
      _id: id,
      customerId: req.customer._id
    })
   .select(
  "orderNumber items deliveryAddress subtotal " +
  "gst shipping total paymentMethod paymentStatus " +
  "cancelledAmount adjustedTotal pricingAdjustedAt " +
  "paymentCollectedAt paymentCollectedAmount " +
  "paymentVerifiedAt currency " +
  "orderStatus createdAt updatedAt"
)
      .lean();

    if (!order) {
      return res.status(404).json({
        message: "Order not found"
      });
    }

    return res.json(order);

  } catch (error) {
    console.error(
      "Get customer order details error:",
      error
    );

    return res.status(500).json({
      message: "Unable to load order details"
    });
  }
});

// ==========================================
// CREATE CUSTOMER ORDER
// POST /api/orders
// ==========================================

router.post("/", protectCustomer, async (req, res) => {
  let session;

  try {
    
    const {
  items,
  deliveryAddress,
  paymentMethod
} = req.body || {};

if (paymentMethod !== "cod") {
  return res.status(400).json({
    message: "Please select Cash on Delivery"
  });
}

    // Validate cart items
    if (
      !Array.isArray(items) ||
      items.length === 0 ||
      items.length > 100 ||
      items.some((item) =>
        !item ||
        typeof item.productId !== "string" ||
        !PRODUCT_ID_PATTERN.test(item.productId) ||
        (item.variantId !== undefined &&
          (typeof item.variantId !== "string" ||
            !/^[a-z0-9-]{8,100}$/i.test(item.variantId))) ||
        !Number.isSafeInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 100
      )
    ) {
      return res.status(400).json({
        message: "Your cart contains invalid items"
      });
    }

    // Combine duplicate products
    const quantities = new Map();

    for (const { productId, variantId, quantity } of items) {
      const id = productId.toLowerCase();
      const key = `${id}::${variantId || ""}`;

      const nextQuantity =
        (quantities.get(key) || 0) + quantity;

      if (nextQuantity > 100) {
        return res.status(400).json({
          message: "Maximum quantity exceeded"
        });
      }

      quantities.set(key, nextQuantity);
    }

    // Normalize delivery address
    const name = String(
      deliveryAddress?.name || ""
    ).trim();

    const phone = String(
      deliveryAddress?.phone || ""
    ).trim();

    const address = String(
      deliveryAddress?.address || ""
    ).trim();

    const pincode = String(
      deliveryAddress?.pincode || ""
    ).trim();

    // Validate delivery information
    if (
      name.length < 2 ||
      !/^[6-9]\d{9}$/.test(phone) ||
      address.length < 6 ||
      !PIN_PATTERN.test(pincode)
    ) {
      return res.status(400).json({
        message: "Enter valid delivery details"
      });
    }

    const prefix = pincode.slice(0, 2);
    const allowedPrefixes = ["67", "68"];

if (!allowedPrefixes.includes(prefix)) {
  return res.status(400).json({
    message: "Delivery is currently available only in supported Kerala locations"
  });
}
    // Start MongoDB transaction
    session = await mongoose.startSession();

    let orderResponse;

    await session.withTransaction(async () => {
      let gross = 0;
      let gst = 0;

      const sellerIds = new Set();
      const orderItems = [];

      // Validate products and reserve stock
      for (const [key, quantity] of quantities) {
        const [productId, variantId] = key.split("::");
        let product;
        if (variantId) {
          product = await SellerProduct.findOneAndUpdate(
            {
              _id: productId,
              status: "approved",
              active: true,
              hasVariants: true,
              variants: {
                $elemMatch: {
                  variantId,
                  active: { $ne: false },
                  stock: { $gte: quantity }
                }
              }
            },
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
                                { $subtract: [{ $ifNull: ["$$v.stock", 0] }, quantity] },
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
        } else {
          product = await SellerProduct.findOneAndUpdate(
            {
              _id: productId,
              status: "approved",
              active: true,
              hasVariants: { $ne: true },
              stock: { $gte: quantity }
            },
            { $inc: { stock: -quantity } },
            { new: true, session }
          );
        }

        if (!product) {
          throw new OrderValidationError(
            "A product is unavailable or has insufficient stock"
          );
        }

        let selectedVariant = null;
        if (variantId) {
          selectedVariant = (product.variants || []).find(
            (variant) => String(variant.variantId) === variantId &&
              variant.active !== false
          );
          if (!selectedVariant) {
            throw new OrderValidationError(
              "A selected variant is unavailable"
            );
          }
        } else if (product.hasVariants) {
          throw new OrderValidationError(
            "A valid variant must be selected for this product"
          );
        }

        const trustedPrice = selectedVariant
          ? Number(selectedVariant.price)
          : Number(product.price);
        const trustedGst = Number(product.gst) || 0;
        const trustedImage = selectedVariant?.images?.[0] || product.img;

        // Validate seller
        const seller = await Seller.findOne({
          _id: product.sellerId,
          status: "approved"
        })
          .select(
            "shopName state shipPrefixes codPrefixes days"
          )
          .session(session)
          .lean();

        if (!seller) {
          throw new OrderValidationError(
            `${product.name} is unavailable because its seller is not approved`
          );
        }

        // Check seller delivery coverage
        const shipPrefixes = parsePrefixes(
          seller.shipPrefixes
        );

        if (!shipPrefixes.length) {
          throw new OrderValidationError(
            `Delivery coverage is not configured for ${seller.shopName}.`
          );
        }

        if (!shipPrefixes.includes(prefix)) {
          throw new OrderValidationError(
            `${seller.shopName} does not deliver to ${pincode}.`
          );
        }

        // Validate Cash on Delivery availability
const codPrefixes = parsePrefixes(
  seller.codPrefixes
);

if (
  paymentMethod === "cod" &&
  !codPrefixes.includes(prefix)
) {
  throw new OrderValidationError(
    `Cash on Delivery is not available for ${seller.shopName} at ${pincode}.`
  );
}

        // Calculate product totals
        const itemTotal = roundMoney(
          trustedPrice * quantity
        );

        const itemGst = roundMoney(
          itemTotal -
          itemTotal /
            (1 + trustedGst / 100)
        );

        gross += itemTotal;
        gst += itemGst;

        sellerIds.add(
          String(product.sellerId)
        );

        // Store product snapshot
        orderItems.push({
          productId: product._id,

          sellerId: product.sellerId,

          sellerName:
            seller.shopName ||
            product.sellerName ||
            "Seller",

          name: product.name,
          variantId: selectedVariant?.variantId || "",
          sku: selectedVariant?.sku || product.sku || "",
          variantAttributes: selectedVariant?.attributes || {},
          img: trustedImage,
          price: trustedPrice,

          quantity,

          gst: itemGst,

          subtotal: itemTotal,

          stockReserved: true
        });
      }

      // Calculate order totals
      gross = roundMoney(gross);
      gst = roundMoney(gst);

      const subtotal = roundMoney(gross - gst);

      const shipping =
        gross >= 999
          ? 0
          : 79 * sellerIds.size;

      const total = roundMoney(
        gross + shipping
      );

      // Generate unique-style order reference
      const orderNumber =
        `HB${Date.now()
          .toString(36)
          .toUpperCase()}${crypto
          .randomBytes(3)
          .toString("hex")
          .toUpperCase()}`;

      // Save order
      const [order] = await Order.create(
        [
          {
            orderNumber,

            customerId: req.customer._id,

            items: orderItems,

            deliveryAddress: {
              name,
              phone,
              address,
              pincode
            },

            subtotal,

            gst,

            shipping,

            total,

            paymentMethod,

            paymentStatus: "pending",

            orderStatus: "pending"
          }
        ],
        { session }
      );

      // Return order confirmation
      orderResponse = {
        _id: order._id,

        orderNumber: order.orderNumber,

        total: order.total,

        orderStatus: order.orderStatus,

        paymentMethod: order.paymentMethod,

        paymentStatus: order.paymentStatus,

        createdAt: order.createdAt
      };
    });

    return res.status(201).json(orderResponse);

  } catch (error) {
    if (error instanceof OrderValidationError) {
      return res.status(error.status).json({
        message: error.message
      });
    }

    console.error(
      "Create customer order error:",
      error
    );

    return res.status(500).json({
      message: "Unable to save your order"
    });

  } finally {
    if (session) {
      await session.endSession();
    }
  }
});

export default router;
