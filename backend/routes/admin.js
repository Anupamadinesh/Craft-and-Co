const express = require("express");
const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");

const Seller = require("../models/Seller");
const Product = require("../models/Product");
const Category = require("../models/Category");
const Order = require("../models/Order");
const Payout = require("../models/Payout");

const categoryImageUpload = require(
  "../middleware/categoryImageUpload"
);

const {
  protect,
  allowRoles
} = require("../middleware/authMiddleware");

const {
  getOrderStatus,
  canFulfillOrder,
  getPaymentBlockReason,
  canAdminConfirm,
  getAdminActions,
  getItemDisplayStatus,
  hasRequiredConfirmations
} = require("../services/orderWorkflow");

const {
  PLATFORM_COMMISSION_RATE,
  calculatePayout,
  getEligibleSellerItems
} = require("../services/payouts");

const {
  getFinalPayableAmount
} = require("../services/orderPricing");

const {
  listReturnRequests,
  returnCollection,
  serializeReturnRequest
} = require("../services/returnRequests");

const router = express.Router();

router.use(protect, allowRoles("admin"));

// ==========================================
// COMMON HELPERS
// ==========================================

function workflowError(message, status = 409) {
  return Object.assign(new Error(message), {
    status
  });
}

function handleError(res, error, message) {
  if (error.code === 11000) {
    return res.status(409).json({
      message: "Record already exists"
    });
  }

  if (error.status) {
    return res.status(error.status).json({
      message: error.message
    });
  }

  if (error.name === "ValidationError") {
    return res.status(400).json({
      message: error.message
    });
  }

  console.error(message, error);

  return res.status(500).json({ message });
}

const escapeRegex = value =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function getPagination(query) {
  const page = Math.max(
    1,
    parseInt(query.page, 10) || 1
  );

  const limit = Math.min(
    50,
    Math.max(1, parseInt(query.limit, 10) || 20)
  );

  return { page, limit };
}

function getActiveItems(order) {
  return (order.items || []).filter(
    item => item.status !== "cancelled"
  );
}

function allItemsDelivered(order) {
  const items = getActiveItems(order);

  return (
    items.length > 0 &&
    items.every(
      item =>
        item.status === "delivered" &&
        hasRequiredConfirmations(item)
    )
  );
}

function validDate(value) {
  return (
    value instanceof Date &&
    Number.isFinite(value.getTime())
  );
}

// ==========================================
// SELLER COD COLLECTION CONFIRMATION
// ==========================================

function hasSellerCollectionConfirmation(item) {
  return (
    item.status === "delivered" &&
    hasRequiredConfirmations(item) &&
    validDate(item.deliveredAt) &&
    validDate(item.codCollectionConfirmedAt) &&
    item.codCollectionConfirmedAt.getTime() >=
      item.deliveredAt.getTime() &&
    item.codCollectionConfirmedAt.getTime() <=
      Date.now()
  );
}

function allSellerCollectionsConfirmed(order) {
  const items = getActiveItems(order);

  return (
    items.length > 0 &&
    items.every(hasSellerCollectionConfirmation)
  );
}

// ==========================================
// CUSTOMER PAYMENT CHECK
// ==========================================

function isCustomerPaymentVerified(order) {
  if (order.paymentStatus !== "paid") {
    return false;
  }

  if (order.paymentMethod === "online") {
    // Online payments must be marked paid only
    // through trusted payment gateway verification.
    return true;
  }

  if (
    order.paymentMethod !== "cod" ||
    !allItemsDelivered(order)
  ) {
    return false;
  }

  let expectedAmount;

  try {
    expectedAmount = getFinalPayableAmount(order);
  } catch {
    return false;
  }

  if (
    !validDate(order.paymentCollectedAt) ||
    !validDate(order.paymentVerifiedAt)
  ) {
    return false;
  }

  const collectedAt =
    order.paymentCollectedAt.getTime();

  const verifiedAt =
    order.paymentVerifiedAt.getTime();

  const validPaymentRecord =
    collectedAt <= verifiedAt &&
    verifiedAt <= Date.now() &&
    Number.isFinite(order.paymentCollectedAmount) &&
    order.paymentCollectedAmount >= 0 &&
    Number.isFinite(expectedAmount) &&
    expectedAmount >= 0 &&
    Math.round(order.paymentCollectedAmount * 100) ===
      Math.round(expectedAmount * 100);

  if (!validPaymentRecord) {
    return false;
  }

  // New COD orders:
  // Seller confirms collection during delivery.

  const sellerConfirmed =
    allSellerCollectionsConfirmed(order) &&
    getActiveItems(order).every(
      item =>
        item.codCollectionConfirmedAt.getTime() <=
        collectedAt
    );

  // Existing COD orders:
  // Preserve previously verified admin records.

  const legacyAdminConfirmed =
    Boolean(order.paymentVerifiedBy) &&
    typeof order.paymentReference === "string" &&
    Boolean(order.paymentReference.trim());

  return sellerConfirmed || legacyAdminConfirmed;
}

// ==========================================
// PAYOUT FUNDING SAFETY
// ==========================================

function requiresCodSettlementReview(order) {
  return (
    order.paymentMethod === "cod" &&
    getActiveItems(order).some(
      item => Boolean(item.codCollectionConfirmedAt)
    )
  );
}

// ==========================================
// CATEGORY HELPERS
// ==========================================

const serializeCategory = category => ({
  _id: category._id,
  id: category.slug,
  slug: category.slug,
  name: category.name,
  image: category.image || "",
  active: category.active,
  sortOrder: category.sortOrder
});

async function removeCategoryImage(imagePath) {
  if (
    typeof imagePath !== "string" ||
    !imagePath.startsWith("/uploads/categories/")
  ) {
    return;
  }

  const filename = path.basename(imagePath);

  const filePath = path.join(
    __dirname,
    "..",
    "uploads",
    "categories",
    filename
  );

  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error(error);
    }
  }
}

async function cleanupUploadedCategoryImage(file) {
  if (!file?.path) return;

  try {
    await fs.promises.unlink(file.path);
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error(error);
    }
  }
}

function uploadCategoryImage(req, res, next) {
  categoryImageUpload.single("image")(
    req,
    res,
    error => {
      if (error) {
        return res.status(400).json({
          message: error.message
        });
      }

      next();
    }
  );
}

const categorySlug = name =>
  name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// ==========================================
// GET CATEGORIES
// ==========================================

router.get("/categories", async (req, res) => {
  try {
    const categories = await Category.find()
      .sort({ sortOrder: 1, name: 1 })
      .lean();

    return res.json(
      categories.map(serializeCategory)
    );

  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to load categories"
    );
  }
});

// ==========================================
// CREATE CATEGORY
// ==========================================

router.post(
  "/categories",
  uploadCategoryImage,
  async (req, res) => {
    try {
      const name =
        typeof req.body?.name === "string"
          ? req.body.name.trim()
          : "";

      if (name.length < 2 || name.length > 60) {
        throw workflowError(
          "Category name must be between 2 and 60 characters",
          400
        );
      }

      const slug = categorySlug(name);
      const nameKey = name.toLowerCase();

      if (!slug) {
        throw workflowError(
          "Enter a valid category name",
          400
        );
      }

      const duplicate = await Category.findOne({
        $or: [{ slug }, { nameKey }]
      });

      if (duplicate) {
        throw workflowError(
          "A category with this name already exists"
        );
      }

      const lastCategory = await Category.findOne()
        .sort({ sortOrder: -1 })
        .select("sortOrder")
        .lean();

      const category = await Category.create({
        slug,
        name,
        nameKey,

        image: req.file
          ? `/uploads/categories/${req.file.filename}`
          : "",

        active: true,

        sortOrder:
          (lastCategory?.sortOrder ?? -1) + 1
      });

      return res.status(201).json(
        serializeCategory(category)
      );

    } catch (error) {
      await cleanupUploadedCategoryImage(req.file);

      return handleError(
        res,
        error,
        "Unable to create category"
      );
    }
  }
);

// ==========================================
// UPDATE CATEGORY
// ==========================================

router.patch(
  "/categories/:slug",
  uploadCategoryImage,
  async (req, res) => {
    try {
      const updates = {};

      const removeImage =
        req.body?.removeImage === true ||
        req.body?.removeImage === "true";

      if (req.body?.name !== undefined) {
        if (typeof req.body.name !== "string") {
          throw workflowError(
            "Category name must be a string",
            400
          );
        }

        const name = req.body.name.trim();

        if (name.length < 2 || name.length > 60) {
          throw workflowError(
            "Category name must be between 2 and 60 characters",
            400
          );
        }

        const nameKey = name.toLowerCase();

        const duplicate = await Category.findOne({
          nameKey,
          slug: { $ne: req.params.slug }
        });

        if (duplicate) {
          throw workflowError(
            "A category with this name already exists"
          );
        }

        updates.name = name;
        updates.nameKey = nameKey;
      }

      if (req.body?.active !== undefined) {
        const value = req.body.active;

        if (
          ![true, false, "true", "false"].includes(value)
        ) {
          throw workflowError(
            "Category active value must be boolean",
            400
          );
        }

        updates.active =
          value === true || value === "true";
      }

      if (req.file) {
        updates.image =
          `/uploads/categories/${req.file.filename}`;

      } else if (removeImage) {
        updates.image = "";
      }

      if (!Object.keys(updates).length) {
        throw workflowError(
          "Provide a category name, image or active status",
          400
        );
      }

      const previousCategory = await Category.findOne({
        slug: req.params.slug
      }).select("image");

      const category = await Category.findOneAndUpdate(
        { slug: req.params.slug },
        { $set: updates },
        {
          new: true,
          runValidators: true
        }
      );

      if (!category) {
        throw workflowError(
          "Category not found",
          404
        );
      }

      if (
        previousCategory?.image &&
        previousCategory.image !== category.image
      ) {
        await removeCategoryImage(
          previousCategory.image
        );
      }

      return res.json(
        serializeCategory(category)
      );

    } catch (error) {
      await cleanupUploadedCategoryImage(req.file);

      return handleError(
        res,
        error,
        "Unable to update category"
      );
    }
  }
);

// ==========================================
// SELLER MANAGEMENT
// ==========================================

router.get("/sellers", async (req, res) => {
  try {
    const filter = {};

    if (
      ["pending", "approved", "rejected"]
        .includes(req.query.status)
    ) {
      filter.status = req.query.status;
    }

    const sellers = await Seller.find(filter)
      .select("-otpHash -otpExpiresAt -otpAttempts")
      .sort({ createdAt: -1 });

    return res.json(sellers);

  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to load sellers"
    );
  }
});

router.patch(
  "/sellers/:id/status",
  async (req, res) => {
    try {
      const { status } = req.body || {};

      if (
        !["approved", "rejected"].includes(status)
      ) {
        throw workflowError(
          "Invalid seller status",
          400
        );
      }

      if (!mongoose.isValidObjectId(req.params.id)) {
        throw workflowError(
          "Invalid seller ID",
          400
        );
      }

      const seller = await Seller.findByIdAndUpdate(
        req.params.id,
        {
          $set: { status },

          $unset: {
            otpHash: "",
            otpExpiresAt: ""
          }
        },
        {
          new: true,
          runValidators: true
        }
      ).select(
        "-otpHash -otpExpiresAt -otpAttempts"
      );

      if (!seller) {
        throw workflowError(
          "Seller not found",
          404
        );
      }

      return res.json({
        message: `Seller ${status} successfully`,
        seller
      });

    } catch (error) {
      return handleError(
        res,
        error,
        "Unable to update seller"
      );
    }
  }
);

// ==========================================
// PRODUCT MANAGEMENT
// ==========================================

router.get("/products", async (req, res) => {
  try {
    const filter = {};

    if (
      ["pending", "approved", "rejected"]
        .includes(req.query.status)
    ) {
      filter.status = req.query.status;
    }

    const products = await Product.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    return res.json(products);

  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to load products"
    );
  }
});

router.patch(
  "/products/:id/status",
  async (req, res) => {
    try {
      const { id } = req.params;

      const {
        status,
        rejectionReason
      } = req.body || {};

      if (!mongoose.isValidObjectId(id)) {
        throw workflowError(
          "Invalid product ID",
          400
        );
      }

      if (
        !["approved", "rejected"].includes(status)
      ) {
        throw workflowError(
          "Invalid product status",
          400
        );
      }

      const product = await Product.findById(id);

      if (!product) {
        throw workflowError(
          "Product not found",
          404
        );
      }

      if (product.status !== "pending") {
        throw workflowError(
          "This product has already been reviewed"
        );
      }

      if (status === "approved") {
        const seller = await Seller.findById(
          product.sellerId
        );

        if (!seller || seller.status !== "approved") {
          throw workflowError(
            "The product seller is not approved",
            403
          );
        }

        product.rejectionReason = "";

      } else {
        const reason =
          typeof rejectionReason === "string"
            ? rejectionReason.trim()
            : "";

        if (!reason) {
          throw workflowError(
            "A rejection reason is required",
            400
          );
        }

        product.rejectionReason =
          reason.slice(0, 500);
      }

      product.status = status;

      await product.save();

      return res.json({
        message: `Product ${status} successfully`,
        product
      });

    } catch (error) {
      return handleError(
        res,
        error,
        "Unable to update product status"
      );
    }
  }
);

// ==========================================
// ORDER SERIALIZATION
// ==========================================

function serializeAdminOrder(order) {
  let finalPayableAmount = null;
  let pricingBlockReason = null;

  try {
    finalPayableAmount =
      getFinalPayableAmount(order);

  } catch (error) {
    pricingBlockReason =
      error.message ||
      "Order pricing requires review";
  }

  const items = (order.items || []).map(item => ({
    ...item,

    sellerConfirmation:
      item.sellerConfirmation || "pending",

    adminConfirmation:
      item.adminConfirmation || "pending",

    displayStatus:
      getItemDisplayStatus(item),

    availableActions:
      getAdminActions(order, item),

    codCollectionConfirmed:
      hasSellerCollectionConfirmation(item)
  }));

  return {
    ...order,

    items,

    currency: order.currency || "INR",

    finalPayableAmount,

    pricingBlockReason,

    paymentEligible:
      canFulfillOrder(order),

    paymentBlockReason:
      getPaymentBlockReason(order),

    paymentVerified:
      isCustomerPaymentVerified(order),

    codCollectionConfirmed:
      order.paymentMethod === "cod" &&
      allSellerCollectionsConfirmed(order),

    // Manual admin COD verification removed.
    canVerifyPayment: false
  };
}

// ==========================================
// GET ADMIN ORDERS
// ==========================================

router.get("/orders", async (req, res) => {
  try {
    const { page, limit } =
      getPagination(req.query);

    const filter = {};

    if (
      [
        "pending",
        "confirmed",
        "processing",
        "shipped",
        "delivered",
        "cancelled"
      ].includes(req.query.status)
    ) {
      filter.orderStatus = req.query.status;
    }

    if (
      ["pending", "paid", "failed", "refunded"]
        .includes(req.query.paymentStatus)
    ) {
      filter.paymentStatus =
        req.query.paymentStatus;
    }

    if (
      ["online", "cod", "unpaid"]
        .includes(req.query.paymentMethod)
    ) {
      filter.paymentMethod =
        req.query.paymentMethod;
    }

    if (
      req.query.confirmation === "awaiting_admin"
    ) {
      filter.items = {
        $elemMatch: {
          status: "pending",

          sellerConfirmation: "confirmed",

          adminConfirmation: {
            $in: ["pending", null]
          }
        }
      };
    }

    if (
      typeof req.query.q === "string" &&
      req.query.q.trim()
    ) {
      const query = req.query.q.trim();

      const search = escapeRegex(
        query.slice(0, 200)
      );

      filter.$or = [
        {
          orderNumber: {
            $regex: search,
            $options: "i"
          }
        },
        {
          "deliveryAddress.name": {
            $regex: search,
            $options: "i"
          }
        },
        {
          "deliveryAddress.phone": {
            $regex: search,
            $options: "i"
          }
        },
        {
          "deliveryAddress.pincode": {
            $regex: search,
            $options: "i"
          }
        }
      ];

      if (mongoose.isValidObjectId(query)) {
        filter.$or.push({
          _id: new mongoose.Types.ObjectId(query)
        });
      }
    }

    const [orders, total] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Order.countDocuments(filter)
    ]);

    return res.json({
      orders: orders.map(serializeAdminOrder),

      total,

      page,

      pages: Math.ceil(total / limit)
    });

  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to load orders"
    );
  }
});

// ==========================================
// GET SINGLE ORDER
// ==========================================

router.get("/orders/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw workflowError(
        "Invalid order ID",
        400
      );
    }

    const order = await Order.findById(
      req.params.id
    ).lean();

    if (!order) {
      throw workflowError(
        "Order not found",
        404
      );
    }

    return res.json(
      serializeAdminOrder(order)
    );

  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to load order details"
    );
  }
});

// ==========================================
// ADMIN ORDER CONFIRMATION
// ==========================================

router.patch(
  "/orders/:orderId/sellers/:sellerId/confirm",
  async (req, res) => {
    const { orderId, sellerId } = req.params;

    if (
      !mongoose.isValidObjectId(orderId) ||
      !mongoose.isValidObjectId(sellerId)
    ) {
      return res.status(400).json({
        message: "Invalid order or seller ID"
      });
    }

    let session;

    try {
      session = await mongoose.startSession();

      let response;

      await session.withTransaction(async () => {
        const order = await Order.findOne({
          _id: orderId,
          "items.sellerId": sellerId
        }).session(session);

        if (!order) {
          throw workflowError(
            "Order not found",
            404
          );
        }

        if (!canFulfillOrder(order)) {
          throw workflowError(
            getPaymentBlockReason(order) ||
            "Payment is not eligible"
          );
        }

        const activeItems = getActiveItems(order)
          .filter(
            item =>
              String(item.sellerId) ===
              String(sellerId)
          );

        if (!activeItems.length) {
          throw workflowError(
            "No active items found for this seller"
          );
        }

        if (
          activeItems.some(
            item =>
              item.sellerConfirmation !==
              "confirmed"
          )
        ) {
          throw workflowError(
            "Seller must confirm the order before admin approval"
          );
        }

        const pendingItems = activeItems.filter(
          item =>
            item.adminConfirmation !== "confirmed"
        );

        for (const item of pendingItems) {
          if (!canAdminConfirm(order, item)) {
            throw workflowError(
              `Cannot approve item: ${item.name}`
            );
          }
        }

        const now = new Date();

        for (const item of pendingItems) {
          item.adminConfirmation = "confirmed";
          item.adminConfirmedAt = now;
          item.status = "confirmed";
        }

        order.orderStatus =
          getOrderStatus(order.items);

        await order.save({ session });

        response = {
          message: pendingItems.length
            ? "Seller order approved successfully"
            : "Seller order is already approved",

          sellerId,

          approvedItems: pendingItems.length,

          order: serializeAdminOrder(
            order.toObject({
              flattenMaps: true
            })
          )
        };
      });

      return res.json(response);

    } catch (error) {
      return handleError(
        res,
        error,
        "Unable to approve seller order"
      );

    } finally {
      if (session) {
        await session.endSession();
      }
    }
  }
);

// ==========================================
// COD PAYMENT
// ==========================================

// Manual admin verify-payment endpoint removed.
//
// Seller confirms actual COD collection while
// marking the shipment as delivered.
//
// The seller route updates the order payment
// status after all active items are delivered
// and their collection is confirmed.
//
// Admin can monitor the payment information
// without performing another verification.

// ==========================================
// PAYOUT HELPERS
// ==========================================

function serializePayoutItems(items) {
  return items.map(item => ({
    productId: String(item.productId),

    name: item.name,

    img: item.img || "",

    variantId: item.variantId || "",

    sku: item.sku || "",

    variantAttributes:
      item.variantAttributes || {},

    quantity: item.quantity,

    subtotal: item.subtotal,

    gst: item.gst || 0,

    status: item.status
  }));
}

function getRecordedAmounts(payout) {
  return {
    grossAmount: payout.grossAmount,

    taxAmount: payout.taxAmount,

    commissionRate: payout.commissionRate,

    commissionBase: payout.commissionBase,

    commissionAmount: payout.commissionAmount,

    payableAmount: payout.payableAmount
  };
}

function matchesPayoutSearch(row, query) {
  if (!query) return true;

  return [
    row.orderNumber,
    row.sellerName,
    row.customerName,
    row.paymentReference,
    row.orderId,
    row.sellerId
  ].some(value =>
    String(value || "")
      .toLowerCase()
      .includes(query)
  );
}

// ==========================================
// GET ADMIN PAYOUTS
// ==========================================

router.get("/payouts", async (req, res) => {
  try {
    const { page, limit } =
      getPagination(req.query);

    const status =
      req.query.status === "paid"
        ? "paid"
        : "pending";

    const query =
      typeof req.query.q === "string"
        ? req.query.q
            .trim()
            .toLowerCase()
            .slice(0, 200)
        : "";

    const rows = [];

    if (status === "paid") {
      // Preserve actual payout history.

      const payouts = await Payout.find({
        status: "paid"
      })
        .sort({ paidAt: -1 })
        .lean();

      const orderIds = [
        ...new Set(
          payouts.map(
            payout => String(payout.orderId)
          )
        )
      ];

      const sellerIds = [
        ...new Set(
          payouts.map(
            payout => String(payout.sellerId)
          )
        )
      ];

      const [orders, sellers] = await Promise.all([
        Order.find({
          _id: { $in: orderIds }
        }).lean(),

        Seller.find({
          _id: { $in: sellerIds }
        })
          .select("shopName ownerName")
          .lean()
      ]);

      const orderMap = new Map(
        orders.map(order => [
          String(order._id),
          order
        ])
      );

      const sellerMap = new Map(
        sellers.map(seller => [
          String(seller._id),
          seller
        ])
      );

      for (const payout of payouts) {
        const order = orderMap.get(
          String(payout.orderId)
        );

        const seller = sellerMap.get(
          String(payout.sellerId)
        );

        const items = order
          ? getActiveItems(order).filter(
              item =>
                String(item.sellerId) ===
                String(payout.sellerId)
            )
          : [];

        rows.push({
          orderId: String(payout.orderId),

          sellerId: String(payout.sellerId),

          orderNumber: payout.orderNumber,

          createdAt:
            order?.createdAt ||
            payout.createdAt,

          customerName:
            order?.deliveryAddress?.name ||
            "Customer",

          sellerName:
            items[0]?.sellerName ||
            seller?.shopName ||
            seller?.ownerName ||
            "Seller",

          ...getRecordedAmounts(payout),

          currency: payout.currency || "INR",

          paymentMethod:
            payout.customerPaymentMethod ||
            order?.paymentMethod ||
            "unknown",

          paymentStatus:
            payout.customerPaymentStatus ||
            "unknown",

          status: "paid",

          eligible: false,

          paidAt: payout.paidAt,

          settlementMethod:
            payout.settlementMethod || "",

          settlementNote:
            payout.settlementNote || "",

          paymentReference:
            payout.paymentReference || "",

          items: serializePayoutItems(items)
        });
      }

    } else {
      // Pending payouts require completed delivery
      // and a valid customer payment record.

      const orders = await Order.find({
        paymentStatus: "paid",

        paymentMethod: {
          $in: ["cod", "online"]
        },

        "items.status": "delivered"
      })
        .sort({ createdAt: -1 })
        .lean();

      const payouts = await Payout.find({
        orderId: {
          $in: orders.map(order => order._id)
        }
      })
        .select("orderId sellerId")
        .lean();

      const recordedKeys = new Set(
        payouts.map(
          payout =>
            `${payout.orderId}:${payout.sellerId}`
        )
      );

      for (const order of orders) {
        if (!isCustomerPaymentVerified(order)) {
          continue;
        }

        const sellerIds = [
          ...new Set(
            getActiveItems(order).map(
              item => String(item.sellerId)
            )
          )
        ];

        for (const sellerId of sellerIds) {
          const key = `${order._id}:${sellerId}`;

          if (recordedKeys.has(key)) {
            continue;
          }

          const items = getEligibleSellerItems(
            order,
            sellerId
          );

          if (!items?.length) {
            continue;
          }

          const amounts = calculatePayout(items);

          const settlementReviewRequired =
            requiresCodSettlementReview(order);

          rows.push({
            orderId: String(order._id),

            sellerId,

            orderNumber: order.orderNumber,

            createdAt: order.createdAt,

            customerName:
              order.deliveryAddress?.name ||
              "Customer",

            sellerName:
              items[0]?.sellerName || "Seller",

            ...amounts,

            currency: order.currency || "INR",

            paymentMethod: order.paymentMethod,

            paymentStatus: order.paymentStatus,

            paymentVerified: true,

            status: "pending",

            eligible: !settlementReviewRequired,

            settlementReviewRequired,

            blockReason: settlementReviewRequired
              ? "COD cash settlement requires reconciliation before seller payout."
              : "",

            paidAt: null,

            settlementMethod: "",

            paymentReference: "",

            items: serializePayoutItems(items)
          });
        }
      }
    }

    const filtered = rows
      .filter(
        row => matchesPayoutSearch(row, query)
      )
      .sort(
        (a, b) =>
          new Date(
            status === "paid"
              ? b.paidAt || 0
              : b.createdAt || 0
          ) -
          new Date(
            status === "paid"
              ? a.paidAt || 0
              : a.createdAt || 0
          )
      );

    const total = filtered.length;

    const start = (page - 1) * limit;

    return res.json({
      payouts: filtered.slice(
        start,
        start + limit
      ),

      total,

      page,

      pages: Math.ceil(total / limit),

      status,

      currency: "INR",

      commissionRate: PLATFORM_COMMISSION_RATE
    });

  } catch (error) {
    return handleError(
      res,
      error,
      "Unable to load payouts"
    );
  }
});

// ==========================================
// RECORD SELLER PAYOUT
// ==========================================

router.patch(
  "/payouts/:orderId/sellers/:sellerId",
  async (req, res) => {
    const { orderId, sellerId } = req.params;

    if (
      !mongoose.isValidObjectId(orderId) ||
      !mongoose.isValidObjectId(sellerId)
    ) {
      return res.status(400).json({
        message: "Invalid order or seller ID"
      });
    }

    const {
      paymentReference,
      settlementMethod,
      settlementNote = "",
      settlementConfirmed
    } = req.body || {};

    if (
      typeof paymentReference !== "string" ||
      !paymentReference.trim() ||
      paymentReference.trim().length > 100
    ) {
      return res.status(400).json({
        message: "Enter a valid payment reference"
      });
    }

    if (
      ["bank_transfer", "upi", "other"]
        .includes(settlementMethod) === false
    ) {
      return res.status(400).json({
        message: "Select a valid settlement method"
      });
    }

    if (
      typeof settlementNote !== "string" ||
      settlementNote.length > 500
    ) {
      return res.status(400).json({
        message: "Invalid settlement note"
      });
    }

    if (settlementConfirmed !== true) {
      return res.status(400).json({
        message: "Confirm actual seller settlement"
      });
    }

    let session;

    try {
      session = await mongoose.startSession();

      let recordedPayout;

      await session.withTransaction(async () => {
        const order = await Order.findById(
          orderId
        ).session(session);

        if (!order) {
          throw workflowError(
            "Order not found",
            404
          );
        }

        if (!isCustomerPaymentVerified(order)) {
          throw workflowError(
            "Customer payment is not confirmed"
          );
        }

        // Customer payment confirmation does not
        // establish who currently holds the COD cash.
        // Prevent duplicate seller settlement.

        if (requiresCodSettlementReview(order)) {
          throw workflowError(
            "COD cash settlement requires reconciliation before seller payout"
          );
        }

        const items = getEligibleSellerItems(
          order,
          sellerId
        );

        if (!items?.length) {
          throw workflowError(
            "Seller order is not eligible for payout"
          );
        }

        const existing = await Payout.findOne({
          orderId: order._id,
          sellerId
        }).session(session);

        if (existing) {
          throw workflowError(
            "This seller payout is already recorded"
          );
        }

        const amounts = calculatePayout(items);

        const [payout] = await Payout.create(
          [
            {
              orderId: order._id,

              sellerId,

              orderNumber: order.orderNumber,

              ...amounts,

              currency: "INR",

              customerPaymentMethod:
                order.paymentMethod,

              customerPaymentStatus: "paid",

              customerPaymentVerifiedAt:
                order.paymentVerifiedAt || null,

              status: "paid",

              paidAt: new Date(),

              settlementMethod,

              paymentReference:
                paymentReference.trim(),

              settlementNote:
                settlementNote.trim(),

              recordedBy: req.user.id
            }
          ],
          { session }
        );

        recordedPayout = payout;
      });

      return res.status(201).json(
        recordedPayout
      );

    } catch (error) {
      return handleError(
        res,
        error,
        "Unable to record payout"
      );

    } finally {
      if (session) {
        await session.endSession();
      }
    }
  }
);

// ==========================================
// EXPORT ROUTER
// ==========================================

router.get("/returns", async (req, res) => {
  try {
    const filter = {};

    if (typeof req.query.status === "string" && req.query.status !== "all") {
      filter.status = req.query.status;
    }

    if (["return", "replacement"].includes(req.query.requestType)) {
      filter.requestType = req.query.requestType;
    }

    const returns = await listReturnRequests(filter);
    return res.json({ returns, total: returns.length });
  } catch (error) {
    console.error("Get admin returns error:", error);
    return res.status(500).json({ message: "Unable to load return requests" });
  }
});

router.patch("/returns/:returnId/review", async (req, res) => {
  try {
    const { returnId } = req.params;
    const { decision, note = "" } = req.body || {};

    if (!mongoose.isValidObjectId(returnId)) {
      return res.status(400).json({ message: "Invalid return request ID" });
    }

    if (!["approved", "rejected"].includes(decision)) {
      return res.status(400).json({ message: "Choose approve or reject" });
    }

    if (typeof note !== "string" || note.trim().length > 500) {
      return res.status(400).json({ message: "Note must be 500 characters or fewer" });
    }

    const now = new Date();
    const nextStatus = decision === "approved" ? "approved" : "rejected";
    const reviewFilter = decision === "rejected"
      ? {
          _id: new mongoose.Types.ObjectId(returnId),
          $or: [
            {
              status: "seller_reviewed",
              sellerDecision: "accepted",
              adminDecision: "pending"
            },
            {
              status: "inspected",
              inspectionStatus: "failed",
              adminDecision: "approved"
            }
          ]
        }
      : {
          _id: new mongoose.Types.ObjectId(returnId),
          status: "seller_reviewed",
          sellerDecision: "accepted",
          adminDecision: "pending"
        };

    const result = await returnCollection().updateOne(
      reviewFilter,
      {
        $set: {
          status: nextStatus,
          active: decision === "approved",
          adminDecision: decision,
          adminNote: note.trim(),
          reviewedBy: new mongoose.Types.ObjectId(req.user.id),
          adminReviewedAt: now,
          updatedAt: now
        },
        $push: {
          history: {
            status: nextStatus,
            message: note.trim() || (decision === "approved" ? "Admin approved the request" : "Admin rejected the request"),
            updatedBy: new mongoose.Types.ObjectId(req.user.id),
            role: "admin",
            createdAt: now
          }
        },
        $inc: { __v: 1 }
      }
    );

    if (!result.matchedCount) {
      return res.status(409).json({ message: "This request is no longer awaiting admin review" });
    }

    const updated = await returnCollection().findOne({
      _id: new mongoose.Types.ObjectId(returnId)
    });

    return res.json({ returnRequest: serializeReturnRequest(updated) });
  } catch (error) {
    console.error("Review admin return error:", error);
    return res.status(500).json({ message: "Unable to update return request" });
  }
});

router.patch("/returns/:returnId/refund", async (req, res) => {
  try {
    const { returnId } = req.params;
    const {
      refundAmount,
      refundMethod,
      refundReference,
      note = ""
    } = req.body || {};

    if (!mongoose.isValidObjectId(returnId)) {
      return res.status(400).json({ message: "Invalid return request ID" });
    }
    if (
      !Number.isFinite(refundAmount) ||
      refundAmount <= 0 ||
      !Number.isSafeInteger(Math.round(refundAmount * 100)) ||
      Math.abs(refundAmount * 100 - Math.round(refundAmount * 100)) > 0.000001
    ) {
      return res.status(400).json({ message: "Enter a valid refund amount" });
    }
    if (!["upi", "bank_transfer", "original_payment_method", "other"].includes(refundMethod)) {
      return res.status(400).json({ message: "Choose a refund method" });
    }
    if (typeof refundReference !== "string" || !refundReference.trim() || refundReference.trim().length > 100) {
      return res.status(400).json({ message: "Enter the completed refund reference" });
    }
    if (typeof note !== "string" || note.trim().length > 500) {
      return res.status(400).json({ message: "Refund note must be 500 characters or fewer" });
    }

    const id = new mongoose.Types.ObjectId(returnId);
    const collection = returnCollection();
    const request = await collection.findOne({ _id: id });
    if (!request) return res.status(404).json({ message: "Return request not found" });
    if (
      request.requestType !== "return" ||
      request.status !== "inspected" ||
      request.inspectionStatus !== "passed" ||
      request.adminDecision !== "approved"
    ) {
      return res.status(409).json({ message: "Only an approved return that passed inspection can be refunded" });
    }
    if (Math.round(refundAmount * 100) > Math.round(Number(request.maxRefundAmount) * 100)) {
      return res.status(400).json({ message: "Refund amount exceeds the eligible product amount" });
    }

    const now = new Date();
    const result = await collection.updateOne(
      {
        _id: id,
        status: "inspected",
        inspectionStatus: "passed",
        adminDecision: "approved",
        __v: request.__v || 0
      },
      {
        $set: {
          status: "refunded",
          active: false,
          refundStatus: "completed",
          refundAmount: Math.round(refundAmount * 100) / 100,
          refundMethod,
          refundReference: refundReference.trim(),
          refundNote: note.trim(),
          refundInitiatedAt: now,
          refundedAt: now,
          refundedBy: new mongoose.Types.ObjectId(req.user.id),
          updatedAt: now
        },
        $push: {
          history: {
            status: "refunded",
            message: note.trim() || "Refund completed successfully",
            updatedBy: new mongoose.Types.ObjectId(req.user.id),
            role: "admin",
            createdAt: now
          }
        },
        $inc: { __v: 1 }
      }
    );

    if (!result.matchedCount) {
      return res.status(409).json({ message: "This request changed. Refresh and try again." });
    }
    const updated = await collection.findOne({ _id: id });
    return res.json({ returnRequest: serializeReturnRequest(updated) });
  } catch (error) {
    console.error("Complete admin return refund error:", error);
    return res.status(500).json({ message: "Unable to record refund completion" });
  }
});

module.exports = router;
