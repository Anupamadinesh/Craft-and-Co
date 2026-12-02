
const Product = require("../models/Product");
const Seller = require("../models/Seller");
const fs = require("fs");
const path = require("path");

const deleteLocalImage = (imageUrl) => {
  if (!imageUrl) return;

  const filename = path.basename(imageUrl);
  const imagePath = path.join(
    __dirname,
    "..",
    "uploads",
    "products",
    filename
  );

  if (fs.existsSync(imagePath)) {
    fs.unlinkSync(imagePath);
  }
};

// SELLER: Add product
exports.createProduct = async (req, res) => {
  let savedImage = null;

  try {
    const {
      name, description, cat, mat, age,
      price, mrp, gst, stock, lead, pos, contain
    } = req.body;

    if (!req.file) {
      return res.status(400).json({ message: "Product image is required" });
    }

    savedImage = `/uploads/products/${req.file.filename}`;

    if (!name || !description || !cat ||
        price === undefined || mrp === undefined || gst === undefined) {
      return res.status(400).json({
        message: "Please provide all required product details"
      });
    }

    const initialStock = Number(stock || 0);
    if (!Number.isSafeInteger(initialStock) || initialStock < 0) {
      return res.status(400).json({
        message: "Stock must be a non-negative safe integer"
      });
    }

    const seller = await Seller.findById(req.user.id);

    if (!seller || seller.status !== "approved") {
      return res.status(403).json({
        message: "Only approved sellers can add products"
      });
    }

    const product = await Product.create({
      name,
      description,
      cat,
      mat,
      age,
      price: Number(price),
      mrp: Number(mrp),
      gst: Number(gst),
      stock: initialStock,
      lead: Number(lead || 0),
      pos: pos || "50% 50%",
      contain: contain === "true" || contain === true,
      img: savedImage,
      sellerId: seller._id,
      sellerName: seller.shopName,
      status: "pending"
    });

    res.status(201).json({
      message: "Product submitted for admin approval",
      product
    });
  } catch (error) {
    if (savedImage) deleteLocalImage(savedImage);

    res.status(500).json({
      message: "Could not create product",
      error: error.message
    });
  }
};

// SELLER: Get own products
exports.getSellerProducts = async (req, res) => {
  try {
    const products = await Product.find({
      sellerId: req.user.id
    }).sort({ createdAt: -1 });

    res.json({ count: products.length, products });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// SELLER: Update own product
exports.updateProduct = async (req, res) => {
  try {
    if (req.body.stock !== undefined) {
      return res.status(400).json({
        message: "Manage stock through the seller inventory endpoint"
      });
    }

    const product = await Product.findOne({
      _id: req.params.id,
      sellerId: req.user.id
    });

    if (!product) {
      if (req.file) {
        deleteLocalImage(`/uploads/products/${req.file.filename}`);
      }

      return res.status(404).json({ message: "Product not found" });
    }

    const allowedFields = [
      "name", "description", "cat", "mat", "age",
      "price", "mrp", "gst", "lead", "pos", "contain"
    ];

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        if (["price", "mrp", "gst", "lead"].includes(field)) {
          const value = Number(req.body[field]);

          if (!Number.isFinite(value) || value < 0) {
            return res.status(400).json({
              message: `Invalid value for ${field}`
            });
          }

          product[field] = value;
        } else if (field === "contain") {
          product[field] =
            req.body[field] === true || req.body[field] === "true";
        } else {
          product[field] = req.body[field];
        }
      }
    }

    if (req.file) {
      const oldImage = product.img;
      product.img = `/uploads/products/${req.file.filename}`;

      deleteLocalImage(oldImage);
    }

    product.status = "pending";
    await product.save();

    res.json({
      message: "Product updated and submitted for approval",
      product
    });
  } catch (error) {
    if (req.file) {
      deleteLocalImage(`/uploads/products/${req.file.filename}`);
    }

    res.status(500).json({ message: error.message });
  }
};

// SELLER: Delete own product
exports.deleteProduct = async (req, res) => {
  try {
    const product = await Product.findOneAndDelete({
      _id: req.params.id,
      sellerId: req.user.id
    });

    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    deleteLocalImage(product.img);

    res.json({ message: "Product deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ADMIN: Get all products
exports.getAllProducts = async (req, res) => {
  try {
    const filter = {};

    if (["pending", "approved", "rejected"].includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const products = await Product.find(filter)
      .populate("sellerId", "ownerName shopName mobile email")
      .sort({ createdAt: -1 });

    res.json({ count: products.length, products });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ADMIN: Approve or reject product
exports.updateProductStatus = async (req, res) => {
  try {
    const { status } = req.body;

    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({
        message: "Status must be approved or rejected"
      });
    }

    const product = await Product.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true, runValidators: true }
    );

    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    res.json({
      message: `Product ${status} successfully`,
      product
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// CUSTOMER: Get approved products
exports.getPublicProducts = async (req, res) => {
  try {
    const filter = {
      status: "approved",
      active: true,
      stock: { $gt: 0 }
    };

    if (req.query.cat) {
      filter.cat = req.query.cat;
    }

    const products = await Product.find(filter)
      .select("-sellerId")
      .sort({ createdAt: -1 });

    res.json({ count: products.length, products });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// CUSTOMER: Get one approved product
exports.getPublicProductById = async (req, res) => {
  try {
    const product = await Product.findOne({
      _id: req.params.id,
      status: "approved",
      active: true
    }).select("-sellerId");

    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    res.json({ product });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
