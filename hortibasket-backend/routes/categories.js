import { Router } from "express";
import {
  CatalogServiceError,
  getSellerCatalogModels
} from "../services/sellerCatalog.js";

const router = Router();

router.get("/", async (req, res) => {
  try {
    const { Category } = await getSellerCatalogModels();
    const categories = await Category.find({ active: true })
      .sort({ sortOrder: 1, name: 1 })
      .select("slug name image")
      .lean();

    res.json(categories.map((category) => ({
      id: category.slug,
      name: category.name,
      image: category.image || ""
    })));
  } catch (error) {
    if (error instanceof CatalogServiceError) {
      return res.status(error.status).json({ error: error.message });
    }

    console.error("Get customer categories error:", error);
    res.status(503).json({ error: "Categories are unavailable" });
  }
});

export default router;
