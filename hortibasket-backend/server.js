import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

import productRoutes from "./routes/products.js";
import deliveryRoutes from "./routes/delivery.js";
import authRoutes from "./routes/auth.js";
import orderRoutes from "./routes/orders.js";
import categoryRoutes from "./routes/categories.js";
import returnRoutes from "./routes/returns.js";

import ReturnRequest from "./models/ReturnRequest.js";

import {
  connectSellerCatalog,
  isSellerCatalogConnected
} from "./services/sellerCatalog.js";

// ==========================================
// APP CONFIGURATION
// ==========================================

const app = express();

app.disable("x-powered-by");

const backendDirectory = path.dirname(
  fileURLToPath(import.meta.url)
);

const sellerUploadsDirectory = path.resolve(
  backendDirectory,
  process.env.SELLER_UPLOADS_DIR ||
    "../backend/uploads"
);

const PORT = Number(process.env.PORT) || 5000;

const customerMongoUri =
  process.env.MONGODB_URI ||
  process.env.MONGO_URI;

// ==========================================
// IMAGE DIRECTORY VALIDATION
// ==========================================

function isImageDirectoryAvailable() {
  try {
    if (
      !fs.statSync(sellerUploadsDirectory)
        .isDirectory()
    ) {
      return false;
    }

    fs.accessSync(
      sellerUploadsDirectory,
      fs.constants.R_OK
    );

    return true;

  } catch {
    return false;
  }
}

// ==========================================
// CORS CONFIGURATION
// ==========================================

const allowedOrigins = (
  process.env.CLIENT_URL ||
  "http://localhost:5173"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins
  })
);

// ==========================================
// REQUEST MIDDLEWARE
// ==========================================

app.use(express.json());

// ==========================================
// PRODUCT IMAGE SERVING
// ==========================================

app.use(
  "/catalog-images",

  (req, res, next) => {
    res.setHeader(
      "Cross-Origin-Resource-Policy",
      "cross-origin"
    );

    res.setHeader(
      "X-Content-Type-Options",
      "nosniff"
    );

    next();
  },

  express.static(
    sellerUploadsDirectory,
    {
      fallthrough: false,
      maxAge: "1h",
      index: false,
      redirect: false,
      dotfiles: "deny"
    }
  )
);

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/api/health", async (req, res) => {
  let sellerCatalog =
    isSellerCatalogConnected();

  if (!sellerCatalog) {
    try {
      await connectSellerCatalog();

      sellerCatalog =
        isSellerCatalogConnected();

    } catch {
      sellerCatalog = false;
    }
  }

  const customerDatabase =
    mongoose.connection.readyState === 1;

  const imageStorage =
    isImageDirectoryAvailable();

  const ok =
    customerDatabase && sellerCatalog;

  res.setHeader(
    "Cache-Control",
    "no-store"
  );

  res.status(ok ? 200 : 503).json({
    ok,

    customerDatabase: customerDatabase
      ? "connected"
      : "disconnected",

    sellerCatalog: sellerCatalog
      ? "connected"
      : "disconnected",

    imageStorage: imageStorage
      ? "available"
      : "unavailable"
  });
});

// ==========================================
// API ROUTES
// ==========================================

app.use("/api/auth", authRoutes);

app.use("/api/orders", orderRoutes);

app.use("/api/returns", returnRoutes);

app.use("/api/categories", categoryRoutes);

app.use("/api/products", productRoutes);

app.use("/api/delivery", deliveryRoutes);

// ==========================================
// NOT FOUND HANDLER
// ==========================================

app.use((req, res) => {
  res.status(404).json({
    error: "Not found"
  });
});

// ==========================================
// GLOBAL ERROR HANDLER
// ==========================================

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  const status =
    err.statusCode || err.status || 500;

  if (status === 404) {
    return res.status(404).json({
      error: req.originalUrl.startsWith(
        "/catalog-images/"
      )
        ? "Product image not found"
        : "Resource not found"
    });
  }

  if (status === 403) {
    return res.status(403).json({
      error: "Access denied"
    });
  }

  if (status === 400) {
    return res.status(400).json({
      error: "Invalid request"
    });
  }

  if (status === 413) {
    return res.status(413).json({
      error: "Request is too large"
    });
  }

  console.error("Request error:", err);

  return res.status(500).json({
    error: "Something went wrong"
  });
});

// ==========================================
// SERVER STARTUP
// ==========================================

try {
  if (!customerMongoUri) {
    throw new Error(
      "MONGO_URI or MONGODB_URI must be configured"
    );
  }

  // Connect customer database.

  await mongoose.connect(
    customerMongoUri,
    {
      serverSelectionTimeoutMS: 8000
    }
  );

  console.log(
    "[Customer Database] MongoDB connected"
  );

  // ========================================
  // INITIALIZE RETURN REQUEST INDEXES
  // ========================================

  await ReturnRequest.init();

  await ReturnRequest.createIndexes();

  console.log(
    "[Return System] Database indexes ready"
  );

  // Connect seller product catalog.

  connectSellerCatalog()
    .then(() => {
      console.log(
        "[Seller Catalog] Connection initialized"
      );
    })
    .catch((err) => {
      console.error(
        "[Seller Catalog] Unavailable:",
        err.message
      );
    });

  // Validate seller image storage.

  console.log(
    "[Image Storage] Directory:",
    sellerUploadsDirectory
  );

  if (isImageDirectoryAvailable()) {
    console.log(
      "[Image Storage] Directory available"
    );
  } else {
    console.warn(
      "[Image Storage] Directory missing or inaccessible"
    );

    console.warn(
      "[Image Storage] Check SELLER_UPLOADS_DIR in .env"
    );
  }

  // Start Express server.

  const server = app.listen(PORT, () => {
    console.log(
      `[Customer API] Running on http://localhost:${PORT}`
    );

    console.log(
      `[Health API] http://localhost:${PORT}/api/health`
    );

    console.log(
      `[Image API] http://localhost:${PORT}/catalog-images/`
    );

    console.log(
      `[Return API] http://localhost:${PORT}/api/returns`
    );
  });

  // Server error handling.

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(
        `Port ${PORT} is already in use.`
      );

      console.error(
        "Stop the existing server or change PORT in .env"
      );
    } else {
      console.error(
        "Server error:",
        err.message
      );
    }

    process.exit(1);
  });

} catch (err) {
  console.error(
    "Server startup failed:",
    err.message
  );

  process.exit(1);
}