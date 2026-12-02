
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import Customer from "../models/Customer.js";
import { protectCustomer } from "../middleware/authMiddleware.js";

const router = express.Router();
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
const PRODUCT_ID_PATTERN = /^[a-f\d]{24}$/i;
const CART_KEY_PATTERN = /^[a-f\d]{24}(?:::[a-f\d-]{36})?$/i;
router.get("/me", protectCustomer, (req, res) => {
  res.set("Cache-Control", "no-store");

  res.json({
    customer: {
      id: req.customer._id,
      name: req.customer.name,
      email: req.customer.email,
      mobile: req.customer.mobile
    }
  });
});
const customerState = (customer) => ({
  cart: customer.cart instanceof Map
    ? Object.fromEntries(customer.cart)
    : customer.cart || {},
  wishlist: customer.wishlist || []
});

// Get saved cart and wishlist for the authenticated customer
router.get("/customer-state", protectCustomer, (req, res) => {
  res.json(customerState(req.customer));
});

// Save the authenticated customer's cart and wishlist
router.put("/customer-state", protectCustomer, async (req, res) => {
  try {
    const { cart, wishlist } = req.body;

    if (!cart || typeof cart !== "object" || Array.isArray(cart)) {
      return res.status(400).json({ message: "Invalid cart data" });
    }

    if (!Array.isArray(wishlist)) {
      return res.status(400).json({ message: "Invalid wishlist data" });
    }

    const cartEntries = Object.entries(cart);
    if (cartEntries.some(([id, quantity]) =>
      !CART_KEY_PATTERN.test(id) ||
      !Number.isInteger(quantity) ||
      quantity <= 0
    )) {
      return res.status(400).json({ message: "Invalid cart items" });
    }

    if (wishlist.some((id) =>
      typeof id !== "string" || !PRODUCT_ID_PATTERN.test(id)
    )) {
      return res.status(400).json({ message: "Invalid wishlist items" });
    }

    req.customer.cart = new Map(cartEntries);
    req.customer.wishlist = [...new Set(wishlist)];
    await req.customer.save();

    res.json(customerState(req.customer));
  } catch (error) {
    console.error("Save customer state error:", error);
    res.status(500).json({ message: "Unable to save cart and wishlist" });
  }
});

// Customer registration
router.post("/register", async (req, res) => {
  try {
    const { name, email, mobile, password } = req.body;

    if (!name || !email || !mobile || !password) {
      return res.status(400).json({
        message: "All fields are required"
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        message: "Password must contain at least 6 characters"
      });
    }

    const existingCustomer = await Customer.findOne({
      email: email.toLowerCase().trim()
    });

    if (existingCustomer) {
      return res.status(409).json({
        message: "Email already registered"
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const customer = await Customer.create({
      name,
      email: email.toLowerCase().trim(),
      mobile,
      password: hashedPassword
    });

    res.status(201).json({
      message: "Registration successful",
      customer: {
        id: customer._id,
        name: customer.name,
        email: customer.email,
        mobile: customer.mobile
      }
    });
  } catch (error) {
    console.error("Registration error:", error);
    res.status(500).json({
      message: "Registration failed"
    });
  }
});

// Customer login
router.post("/login", async (req, res) => {
  try {
    const {
  email,
  password,
  rememberMe = false
} = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required"
      });
    }

    const customer = await Customer.findOne({
      email: email.toLowerCase().trim()
    });

    if (!customer) {
      return res.status(401).json({
        message: "Invalid email or password"
      });
    }

    const isPasswordValid = await bcrypt.compare(
      password,
      customer.password
    );

    if (!isPasswordValid) {
      return res.status(401).json({
        message: "Invalid email or password"
      });
    }

    const token = jwt.sign(
      {
        id: customer._id,
        role: "customer"
      },
       process.env.JWT_SECRET,
  {
    algorithm: "HS256",
    expiresIn: rememberMe === true ? "7d" : "12h"
  }
);

    res.json({
      message: "Login successful",
      token,
      customer: {
        id: customer._id,
        name: customer.name,
        email: customer.email,
        mobile: customer.mobile
      }
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({
      message: "Login failed"
    });
  }
});

export default router;
