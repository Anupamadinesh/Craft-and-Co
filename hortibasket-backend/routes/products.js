
import { Router } from "express";
import {
  CatalogServiceError,
  getSellerCatalogModels
} from "../services/sellerCatalog.js";

const router = Router();

// Escape special characters in search text
const escapeRegex = (text) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// GET /api/products
// GET /api/products?cat=wooden
// GET /api/products?q=teddy
// GET /api/products?maxPrice=1000
router.get("/", async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    const { cat, q, maxPrice } = req.query;

    const filter = {
      status: "approved",
      active: true
    };

    // Filter by category
    if (cat) {
      filter.cat = String(cat);
    }

    // Filter by maximum price
    if (
      maxPrice !== undefined &&
      maxPrice !== "" &&
      Number.isFinite(Number(maxPrice)) &&
      Number(maxPrice) >= 0
    ) {
      filter.price = {
        $lte: Number(maxPrice),
      };
    }

    // Search products by name
    if (q) {
      filter.name = {
        $regex: escapeRegex(String(q)),
        $options: "i",
      };
    }

    const { Product, Seller } = await getSellerCatalogModels();
    const products = await Product.find(filter)
      .sort({ createdAt: -1 })
      .select(
        "name description cat mat age price mrp gst stock lead rating img images pos contain sellerId sellerName hasVariants variantOptions variants createdAt"
      )
      .lean();

    const sellerIds = [...new Set(
      products.map((product) => String(product.sellerId))
    )];
    const sellers = await Seller.find({
      _id: { $in: sellerIds },
      status: "approved"
    })
      .select("shopName")
      .lean();
    const sellersById = new Map(
      sellers.map((seller) => [String(seller._id), seller])
    );

    return res.json(products
      .filter((product) => sellersById.has(String(product.sellerId)))
      .map((product) => ({
        ...product,
        sellerName:
          sellersById.get(String(product.sellerId)).shopName ||
          product.sellerName ||
          "Seller"
      })));
  } catch (err) {
    if (err instanceof CatalogServiceError) {
      return res.status(err.status).json({ error: err.message });
    }

    console.error("Get customer products error:", err.message);
    return res.status(503).json({
      error: "Seller product catalog is unavailable"
    });
  }
});

// GET /api/products/:id
router.get("/:id", async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
      return res.status(400).json({
        error: "Invalid product id",
      });
    }

    const { Product, Seller } = await getSellerCatalogModels();
    const product = await Product.findOne({
      _id: req.params.id,
      status: "approved",
      active: true
    })
      .select(
        "name description cat mat age price mrp gst stock lead rating img images pos contain sellerId sellerName hasVariants variantOptions variants createdAt"
      )
      .lean();

    if (!product) {
      return res.status(404).json({
        error: "Product not found",
      });
    }

    const seller = await Seller.findOne({
      _id: product.sellerId,
      status: "approved"
    })
      .select("shopName")
      .lean();

    if (!seller) {
      return res.status(404).json({
        error: "Product not found",
      });
    }

    return res.json({
      ...product,
      sellerName: seller.shopName || product.sellerName || "Seller"
    });
  } catch (err) {
    if (err instanceof CatalogServiceError) {
      return res.status(err.status).json({ error: err.message });
    }

    console.error("Get customer product error:", err.message);
    return res.status(503).json({
      error: "Seller product catalog is unavailable"
    });
  }
});

export default router;
