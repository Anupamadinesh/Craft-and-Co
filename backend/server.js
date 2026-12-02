
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const mongoose = require("mongoose");
const path = require("path");

const connectDB = require("./config/db");
const seedAdmin = require("./scripts/seedAdmin");
const seedCategories = require("./scripts/seedCategories");

const app = express();

// ================================
// 1. SECURITY AND MIDDLEWARE
// ================================

app.disable("x-powered-by");

app.use(
  helmet({
    crossOriginResourcePolicy: {
      policy: "cross-origin"
    }
  })
);

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:5175",
  "http://localhost:5176",
  "http://localhost:5177",
  "http://localhost:5178",
  "http://localhost:5179"
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      console.error("Blocked CORS origin:", origin);
      return callback(new Error("CORS origin not allowed"));
    }
  })
);

app.use(express.json({ limit: "1mb" }));

// ================================
// 2. UPLOADED PRODUCT IMAGES
// ================================

app.use(
  "/uploads",
  express.static(path.join(__dirname, "uploads"), {
    fallthrough: false,
    maxAge: "1h"
  })
);

// ================================
// 3. API RATE LIMITER
// ================================

app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
      message: "Too many requests. Try again later."
    }
  })
);

// ================================
// 4. API ROUTES
// ================================

app.use("/api/auth", require("./routes/auth"));
app.use("/api/admin", require("./routes/admin"));
app.use("/api/seller/inventory", require("./routes/inventory"));
app.use("/api/seller", require("./routes/seller"));
app.use("/api/categories", require("./routes/categories"));

// NEW: Secure internal backend API
app.use("/api/internal", require("./routes/internal"));

app.use("/api", require("./routes/products"));

// ================================
// 5. HEALTH CHECKS
// ================================

app.get("/", (req, res) => {
  res.json({
    message: "HortiBasket Backend is running",
    status: "success"
  });
});

app.get("/api/health", (req, res) => {
  const connected =
    mongoose.connection.readyState === 1;

  res.status(connected ? 200 : 503).json({
    server: "running",
    database: connected
      ? "connected"
      : "disconnected"
  });
});

// ================================
// 7. NOT FOUND HANDLER
// ================================

app.use((req, res) => {
  res.status(404).json({
    message: "Route not found"
  });
});

// ================================
// 8. ERROR HANDLER
// ================================

app.use((error, req, res, next) => {
  console.error("Request error:", error.message);

  if (error.status === 404) {
    return res.status(404).json({
      message: "Requested file or resource not found"
    });
  }

  if (error.message === "CORS origin not allowed") {
    return res.status(403).json({
      message: error.message
    });
  }

  res.status(500).json({
    message: "Internal server error"
  });
});

// ================================
// 9. START SERVER
// ================================

async function startServer() {
  try {
    if (!process.env.JWT_SECRET || !process.env.OTP_SECRET) {
      throw new Error(
        "JWT_SECRET and OTP_SECRET must be configured"
      );
    }

    if (
      !process.env.INTERNAL_API_KEY ||
      process.env.INTERNAL_API_KEY.length < 32
    ) {
      throw new Error(
        "A strong INTERNAL_API_KEY must be configured"
      );
    }

    await connectDB();
    await seedCategories();
    await seedAdmin();

    const PORT = process.env.PORT || 5001;

    app.listen(PORT, () => {
      console.log(
        `HortiBasket Seller + Admin backend running on port ${PORT}`
      );
    });
  } catch (error) {
    console.error(
      "Server startup failed:",
      error.message
    );
    process.exit(1);
  }
}

startServer();
