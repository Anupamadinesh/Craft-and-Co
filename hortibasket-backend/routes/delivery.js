
import { Router } from "express";
import {
  CatalogServiceError,
  verifySellerCatalogItems
} from "../services/sellerCatalog.js";

const router = Router();

// Validate Indian pincode
const validPin = (value) =>
  /^[1-9]\d{5}$/.test(String(value).trim());

// Validate MongoDB product ID
const validProductId = (value) =>
  /^[a-fA-F0-9]{24}$/.test(String(value));

// Convert seller delivery prefixes into an array
function parsePrefixes(value) {
  const values = Array.isArray(value)
    ? value
    : String(value || "").split(/[\s,;]+/);

  return values
    .map((prefix) => String(prefix).trim())
    .filter((prefix) => /^\d{2}$/.test(prefix));
}

// GET /api/delivery/check?pin=676319&productId=...
router.get("/check", async (req, res) => {
  try {
    const pin = String(req.query.pin || "").trim();

    const productId = String(
      req.query.productId || ""
    ).trim();

    // Validate pincode
    if (!validPin(pin)) {
      return res.status(400).json({
        status: "invalid",
        error: "Enter a valid 6-digit pincode."
      });
    }

    // Validate product ID
    if (!validProductId(productId)) {
      return res.status(400).json({
        status: "invalid",
        error: "Enter a valid product ID."
      });
    }

    let product;
    try {
      [product] = await verifySellerCatalogItems([
        { productId, quantity: 1 }
      ]);
    } catch (error) {
      if (error instanceof CatalogServiceError && error.status === 409) {
        return res.json({
          status: "no",
          cod: false,
          text: error.message || "Product is currently unavailable."
        });
      }

      if (error instanceof CatalogServiceError) {
        return res.status(error.status).json({
          status: "unknown",
          cod: false,
          error: error.message
        });
      }

      throw error;
    }

    if (!product) {
      return res.json({
        status: "unknown",
        cod: false,
        error: "Product information unavailable."
      });
    }

    const shipPrefixes = parsePrefixes(
      product.shipPrefixes
    );

    const codPrefixes = parsePrefixes(
      product.codPrefixes
    );

    // Seller has not configured delivery
    if (shipPrefixes.length === 0) {
      return res.json({
        status: "unknown",
        cod: false,
        text: "Seller delivery information is not configured."
      });
    }

    const prefix = pin.slice(0, 2);

    // Check delivery availability
    if (!shipPrefixes.includes(prefix)) {
      return res.json({
        status: "no",
        cod: false,
        text: `Not deliverable to ${pin}`
      });
    }

    // Check COD availability
    const cod = codPrefixes.includes(prefix);

    const lead = Number(product.lead) || 0;

    const days = String(
      product.days || ""
    ).trim();

    const deliveryText = days
      ? `Delivers in ${days} days`
      : "Delivery time not specified";

    return res.json({
      status: "ok",
      cod,
      days,
      lead,
      sellerId: product.sellerId,
      sellerName: product.sellerName,
      sellerState: product.sellerState,

      text: `${deliveryText}${
        lead ? ` + ${lead} days to make` : ""
      } · ${
        cod
          ? "COD available"
          : "Online payment only"
      }`
    });

  } catch (error) {
    console.error(
      "Delivery verification error:",
      error.message
    );

    return res.status(503).json({
      status: "unknown",
      cod: false,
      error: "Delivery service is temporarily unavailable."
    });
  }
});

export default router;
