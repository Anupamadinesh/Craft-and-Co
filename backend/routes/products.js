
const express = require("express");
const mongoose = require("mongoose");
const crypto = require("crypto");

const Product = require("../models/Product");
const Seller = require("../models/Seller");
const Category = require("../models/Category");
const upload = require("../middleware/upload");
const fs = require("fs");
const {
  normalizeSimpleSku,
  normalizeVariantOptions,
  normalizeVariants,
  preserveExistingVariantState,
  validateSkuUniqueness
} = require("../services/variantService");

const {
  protect,
  allowRoles
} = require("../middleware/authMiddleware");

const router = express.Router();

// ====================================
// CHECK APPROVED SELLER
// ====================================

async function approvedSeller(req, res, next) {
  try {
    const seller = await Seller.findById(req.user.id);

    if (!seller) {
      return res.status(404).json({
        message: "Seller not found"
      });
    }

    if (seller.status !== "approved") {
      return res.status(403).json({
        message: "Seller approval required"
      });
    }

    req.seller = seller;
    next();
  } catch (error) {
    console.error("Seller verification error:", error);

    res.status(500).json({
      message: "Unable to verify seller"
    });
  }
}

// ====================================
// HANDLE PRODUCT IMAGE UPLOAD
// ====================================

function uploadImage(req, res, next) {
  upload.any()(req, res, (error) => {
    if (error) {
      return res.status(400).json({
        message: error.message
      });
    }

    next();
  });
}

async function requireActiveCategory(req, res, next) {
  try {
    const category = await Category.findOne({
      slug: String(req.body?.cat || "").trim(),
      active: true
    })
      .select("_id")
      .lean();

    if (!category) {
      for (const file of req.files || []) {
        await fs.promises.unlink(file.path).catch(() => {});
      }

      return res.status(400).json({
        message: "Select an active product category"
      });
    }

    next();
  } catch (error) {
    for (const file of req.files || []) {
      await fs.promises.unlink(file.path).catch(() => {});
    }

    console.error("Verify product category error:", error);
    res.status(500).json({
      message: "Unable to verify product category"
    });
  }
}

// ====================================
// 1. GET SELLER PRODUCTS
// ====================================

router.get(
  "/seller/products",
  protect,
  allowRoles("seller"),
  async (req, res) => {
    try {
      const products = await Product.find({
        sellerId: req.user.id
      }).sort({ createdAt: -1 });

      res.json(products);
    } catch (error) {
      console.error("Get products error:", error);

      res.status(500).json({
        message: "Unable to load products"
      });
    }
  }
);

// ====================================
// 2. CREATE PRODUCT WITH IMAGE
// ====================================

router.post(
  "/seller/products",
  protect,
  allowRoles("seller"),
  approvedSeller,
  uploadImage,
  requireActiveCategory,
  async (req, res) => {
    try {
      const {
        name,
        description,
        cat,
        mat,
        age,
        price,
        mrp,
        gst,
        stock,
        lead,
        sku,
        img,
        pos,
        contain,
        hasVariants,
        variantOptions,
        variants
      } = req.body;

      const uploadedImage = (req.files || []).find((file) => file.fieldname === "image");
      const imagePath = uploadedImage
        ? `/uploads/products/${uploadedImage.filename}`
        : img;

      if (
        !name?.trim() ||
        !description?.trim() ||
        !cat?.trim() ||
        !imagePath
      ) {
        return res.status(400).json({
          message:
            "Name, description, category and image are required"
        });
      }

      const numericFields = {
        price: Number(price),
        mrp: Number(mrp),
        gst: Number(gst),
        stock: stock === undefined ? 0 : Number(stock),
        lead: lead === undefined ? 0 : Number(lead)
      };

      if (
        Object.values(numericFields).some(
          (value) => !Number.isFinite(value) || value < 0
        ) ||
        !Number.isSafeInteger(numericFields.stock) ||
        !Number.isInteger(numericFields.lead)
      ) {
        return res.status(400).json({
          message: "Invalid price, tax, stock or lead time"
        });
      }

      if (numericFields.mrp < numericFields.price) {
        return res.status(400).json({
          message: "MRP cannot be less than selling price"
        });
      }

      const variable = hasVariants === true || hasVariants === "true";
      const simpleSku = variable
        ? ""
        : normalizeSimpleSku(sku, name.trim());
      const normalizedOptions = variable
        ? normalizeVariantOptions(variantOptions)
        : [];
      let normalizedVariants = variable
        ? normalizeVariants(variants, [], { productName: name.trim() })
        : [];

      if (variable) {
        if (normalizedOptions.length === 0) {
          return res.status(400).json({ message: "Add at least one variation type" });
        }
        if (normalizedVariants.length === 0) {
          return res.status(400).json({ message: "Add at least one product variant" });
        }
        for (const variant of normalizedVariants) {
          const fields = (req.files || [])
            .filter((file) => file.fieldname === `variantImage_${variant.variantId}`)
            .slice(0, 8);
          variant.images = fields.map((file) => `/uploads/products/${file.filename}`);
          if (!variant.variantId) variant.variantId = crypto.randomUUID();
        }
      }
      await validateSkuUniqueness(Product, {
        variants: normalizedVariants,
        simpleSku,
        sellerId: req.user.id
      });

      const product = await Product.create({
        name: name.trim(),
        description: description.trim(),
        cat: cat.trim(),
        mat: mat || "",
        age: age || "All",
        ...numericFields,
        sku: simpleSku,
        img: imagePath,
        pos: pos || "50% 50%",
        contain: contain === true || contain === "true",
        hasVariants: variable,
        variantOptions: normalizedOptions,
        variants: normalizedVariants,
        sellerId: req.user.id,
        sellerName:
          req.seller.shopName ||
          req.seller.name ||
          "Seller",
        status: "pending",
        active: true
      });

      res.status(201).json({
        message: "Product submitted for admin approval",
        product
      });
    } catch (error) {
      console.error("Add product error:", error);
      if (error.status) {
        return res.status(error.status).json({
          message: error.message,
          field: error.variantId ? "variantSku" : "sku",
          sku: error.sku || "",
          variantId: error.variantId || ""
        });
      }
      if (error.code === 11000 && error.keyPattern?.catalogSkus) {
        const duplicateSku = String(error.keyValue?.catalogSkus || "");
        return res.status(409).json({
          message: duplicateSku
            ? `SKU already exists: ${duplicateSku}`
            : "SKU already exists in this seller catalog",
          field: "sku",
          sku: duplicateSku
        });
      }

      res.status(500).json({
        message: "Unable to add product"
      });
    }
  }
);

// ====================================
// 3. UPDATE INVENTORY STOCK
// ====================================

router.put(
  "/seller/products/:id",
  protect,
  allowRoles("seller"),
  approvedSeller,
  uploadImage,
  async (req, res) => {
    try {
      const { id } = req.params;

      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({
          message: "Invalid product ID"
        });
      }
      const existing = await Product.findOne({ _id: id, sellerId: req.user.id });
      if (!existing) {
        return res.status(404).json({ message: "Product not found" });
      }

      const body = req.body || {};
      const variable = body.hasVariants === undefined
        ? Boolean(existing.hasVariants)
        : body.hasVariants === true || body.hasVariants === "true";
      if (existing.hasVariants && !variable) {
        return res.status(400).json({
          message: "Products with variants cannot be converted to simple products. Deactivate the variants instead."
        });
      }
      const productName = body.name === undefined
        ? existing.name
        : String(body.name).trim();
      let normalizedOptions = existing.variantOptions || [];
      let normalizedVariants = existing.variants || [];

      if (body.variantOptions !== undefined) {
        normalizedOptions = variable ? normalizeVariantOptions(body.variantOptions) : [];
      }
      if (body.variants !== undefined) {
        normalizedVariants = variable
          ? normalizeVariants(body.variants, existing.variants, { productName })
          : [];
        if (variable) {
          normalizedVariants = preserveExistingVariantState(
            normalizedVariants,
            existing.variants
          );
        }
      }

      if (variable) {
        if (!normalizedOptions.length || !normalizedVariants.length) {
          return res.status(400).json({
            message: "Variable products require variation types and variants"
          });
        }
        for (const variant of normalizedVariants) {
          const uploaded = (req.files || [])
            .filter((file) => file.fieldname === `variantImage_${variant.variantId}`)
            .slice(0, 8);
          if (uploaded.length) {
            variant.images = uploaded.map((file) => `/uploads/products/${file.filename}`);
          }
        }
      } else {
        normalizedOptions = [];
        normalizedVariants = [];
      }
      const simpleSku = variable
        ? ""
        : normalizeSimpleSku(body.sku || existing.sku, productName);
      await validateSkuUniqueness(Product, {
        variants: normalizedVariants,
        simpleSku,
        sellerId: req.user.id,
        excludedProductId: existing._id
      });

      const uploadedImage = (req.files || []).find((file) => file.fieldname === "image");
      const numericFields = {
        price: body.price === undefined ? existing.price : Number(body.price),
        mrp: body.mrp === undefined ? existing.mrp : Number(body.mrp),
        gst: body.gst === undefined ? existing.gst : Number(body.gst),
        stock: existing.stock,
        lead: body.lead === undefined ? existing.lead : Number(body.lead)
      };
      if (Object.values(numericFields).some((value) => !Number.isFinite(value) || value < 0) ||
          !Number.isSafeInteger(numericFields.stock) ||
          !Number.isInteger(numericFields.lead)) {
        return res.status(400).json({ message: "Invalid price, tax, stock or lead time" });
      }
      if (numericFields.mrp < numericFields.price) {
        return res.status(400).json({ message: "MRP cannot be less than selling price" });
      }

      existing.name = body.name === undefined ? existing.name : String(body.name).trim();
      existing.description = body.description === undefined ? existing.description : String(body.description).trim();
      existing.cat = body.cat === undefined ? existing.cat : String(body.cat).trim();
      existing.mat = body.mat === undefined ? existing.mat : String(body.mat);
      existing.age = body.age === undefined ? existing.age : String(body.age);
      existing.price = numericFields.price;
      existing.mrp = numericFields.mrp;
      existing.gst = numericFields.gst;
      existing.lead = numericFields.lead;
      existing.pos = body.pos === undefined ? existing.pos : String(body.pos);
      if (body.contain !== undefined) {
        existing.contain = body.contain === true || body.contain === "true";
      }
      if (uploadedImage) existing.img = `/uploads/products/${uploadedImage.filename}`;
      else if (body.removeImage === true || body.removeImage === "true") existing.img = "";
      existing.hasVariants = variable;
      existing.sku = simpleSku;
      existing.variantOptions = normalizedOptions;
      existing.variants = normalizedVariants;
      if (!variable) {
        existing.stock = numericFields.stock;
      }

      // Any significant listing edit requires re-review.
      existing.status = "pending";
      existing.active = true;
      await existing.save();
      const product = existing;

      res.json({
        message: "Product changes submitted for admin approval",
        product
      });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({
          message: error.message,
          field: error.variantId ? "variantSku" : "sku",
          sku: error.sku || "",
          variantId: error.variantId || ""
        });
      }
      if (error.code === 11000 && error.keyPattern?.catalogSkus) {
        const duplicateSku = String(error.keyValue?.catalogSkus || "");
        return res.status(409).json({
          message: duplicateSku
            ? `SKU already exists: ${duplicateSku}`
            : "SKU already exists in this seller catalog",
          field: "sku",
          sku: duplicateSku
        });
      }

      console.error("Stock update error:", error);

      res.status(500).json({
        message: "Unable to update stock"
      });
    }
  }
);

// ====================================
// 4. PUBLIC APPROVED PRODUCTS
// ====================================

router.get("/products", async (req, res) => {
  try {
    const products = await Product.find({
      status: "approved",
      active: true
    })
      .sort({ createdAt: -1 })
      .select(
        "name description cat mat age price mrp gst stock lead rating img pos contain sellerName sellerId hasVariants variantOptions variants createdAt"
      )
      .lean();

    res.status(200).json(products);
  } catch (error) {
    console.error("Get customer products error:", error);

    res.status(500).json({
      message: "Unable to load customer products"
    });
  }
});

module.exports = router;
