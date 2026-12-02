
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");

const Admin = require("../models/Admin");
const Seller = require("../models/Seller");
const { adminLogin } = require("../controllers/adminAuthController");

const { protect } = require("../middleware/authMiddleware");

const router = express.Router();
const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    message: "Too many sign-in attempts. Try again later."
  }
});

const createToken = (id, role) =>
  jwt.sign({ id, role }, process.env.JWT_SECRET, {
    expiresIn: "7d"
  });

router.post("/admin/login", adminLoginLimiter, adminLogin);

// Seller application
router.post("/seller/apply", async (req, res) => {
  try {
    const { ownerName, shopName, mobile, email } = req.body;

    if (!ownerName || !shopName || !/^\d{10}$/.test(mobile || "")) {
      return res.status(400).json({
        message: "Enter your name, shop name and valid 10-digit mobile number"
      });
    }

    const existing = await Seller.findOne({ mobile });

    if (existing) {
      return res.status(409).json({
        message: "An application already exists for this mobile number"
      });
    }

    const seller = await Seller.create({
      ownerName,
      shopName,
      mobile,
      email
    });

    res.status(201).json({
      message: "Application submitted. Please wait for admin approval.",
      sellerId: seller._id
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Send OTP to an approved seller
router.post("/seller/send-otp", async (req, res) => {
  try {
    const { mobile } = req.body;

    if (!/^\d{10}$/.test(mobile || "")) {
      return res.status(400).json({ message: "Enter a valid mobile number" });
    }

    const seller = await Seller.findOne({ mobile });

    if (!seller) {
      return res.status(404).json({ message: "Seller account not found" });
    }

    if (seller.status !== "approved") {
      return res.status(403).json({
        message: "Your seller account is not approved yet"
      });
    }

    const otp = crypto.randomInt(100000, 1000000).toString();

    seller.otpHash = crypto
      .createHmac("sha256", process.env.OTP_SECRET)
      .update(otp)
      .digest("hex");

    seller.otpExpiresAt = new Date(Date.now() + 5 * 60 * 1000);
    seller.otpAttempts = 0;

    await seller.save();

    // Development testing only. Replace with an SMS provider for real delivery.
    if (process.env.NODE_ENV === "development") {
      console.log(`Development OTP for ${mobile}: ${otp}`);

      return res.json({
        message: "Development OTP generated",
        ...(process.env.NODE_ENV === "development" && { devOtp: otp })
      });
    }

    // Do not send a real OTP until an SMS provider is integrated.
    return res.status(503).json({
      message: "SMS delivery is not configured yet"
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Verify seller OTP
router.post("/seller/verify-otp", async (req, res) => {
  try {
    const { mobile, otp } = req.body;

    if (!/^\d{10}$/.test(mobile || "") || !/^\d{6}$/.test(otp || "")) {
      return res.status(400).json({ message: "Invalid mobile number or OTP" });
    }

    const seller = await Seller.findOne({ mobile });

    if (!seller || seller.status !== "approved") {
      return res.status(403).json({ message: "Seller access not approved" });
    }

    if (!seller.otpHash || !seller.otpExpiresAt ||
        seller.otpExpiresAt < new Date()) {
      return res.status(400).json({ message: "OTP expired. Request a new OTP." });
    }

    if (seller.otpAttempts >= 5) {
      return res.status(429).json({ message: "Too many attempts. Request a new OTP." });
    }

    const submittedHash = crypto
      .createHmac("sha256", process.env.OTP_SECRET)
      .update(otp)
      .digest("hex");

    const valid = crypto.timingSafeEqual(
      Buffer.from(seller.otpHash, "hex"),
      Buffer.from(submittedHash, "hex")
    );

    if (!valid) {
      seller.otpAttempts += 1;
      await seller.save();

      return res.status(400).json({ message: "Incorrect OTP" });
    }

    seller.otpHash = undefined;
    seller.otpExpiresAt = undefined;
    seller.otpAttempts = 0;
    await seller.save();

    res.json({
      message: "Login successful",
      token: createToken(seller._id, "seller"),
      user: {
        id: seller._id,
        ownerName: seller.ownerName,
        shopName: seller.shopName,
        mobile: seller.mobile,
        role: "seller"
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get logged-in account
router.get("/me", protect, async (req, res) => {
  try {
    let user;

    if (req.user.role === "admin") {
      user = await Admin.findById(req.user.id).select("-password");
    } else if (req.user.role === "seller") {
      user = await Seller.findById(req.user.id);
    }

    if (!user) {
      return res.status(404).json({ message: "Account not found" });
    }

    res.json({
      user: {
        id: user._id,
        name: user.name || user.ownerName,
        shopName: user.shopName,
        email: user.email,
        mobile: user.mobile,
        role: req.user.role
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;