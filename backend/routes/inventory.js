const express = require("express");
const mongoose = require("mongoose");
const {
  protect,
  allowRoles
} = require("../middleware/authMiddleware");
const {
  adjustSellerStock,
  getSellerInventory,
  getSellerInventorySummary
} = require("../services/inventoryService");

const router = express.Router();

router.use(protect, allowRoles("seller"));
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

router.get("/", async (req, res) => {
  try {
    const inventory = await getSellerInventory(req.user.id);
    res.json(inventory);
  } catch (error) {
    console.error("Get seller inventory error:", error);
    res.status(500).json({ message: "Unable to load inventory" });
  }
});

router.get("/summary", async (req, res) => {
  try {
    const summary = await getSellerInventorySummary(req.user.id);
    res.json(summary);
  } catch (error) {
    console.error("Get seller inventory summary error:", error);
    res.status(500).json({ message: "Unable to load inventory summary" });
  }
});

router.patch("/:id/stock", async (req, res) => {
  const { id } = req.params;
  const { action, quantity, variantId } = req.body || {};

  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ message: "Invalid product ID" });
  }

  try {
    const product = await adjustSellerStock(
      req.user.id,
      id,
      action,
      quantity,
      variantId ? { variantId: String(variantId) } : {}
    );

    res.json({
      message: `Stock ${action === "add" ? "added" : "removed"} successfully`,
      product
    });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }

    console.error("Adjust seller stock error:", error);
    res.status(500).json({ message: "Unable to adjust stock" });
  }
});

module.exports = router;
