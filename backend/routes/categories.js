const express = require("express");
const Category = require("../models/Category");

const router = express.Router();

router.get("/", async (req, res) => {
  try {
    const categories = await Category.find({ active: true })
      .sort({ sortOrder: 1, name: 1 })
      .select("slug name")
      .lean();

    res.json(categories.map((category) => ({
      id: category.slug,
      name: category.name
    })));
  } catch (error) {
    console.error("Get public categories error:", error);
    res.status(500).json({ message: "Unable to load categories" });
  }
});

module.exports = router;
