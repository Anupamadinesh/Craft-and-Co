
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Customer from "../models/Customer.js";

export const protectCustomer = async (req, res, next) => {
  const authorization = req.headers.authorization;

  if (!authorization || !authorization.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Please log in to continue"
    });
  }

  const token = authorization.slice(7).trim();

  if (!process.env.JWT_SECRET) {
    return res.status(500).json({
      message: "Authentication configuration error"
    });
  }

  let decoded;

  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"]
    });
  } catch (error) {
    return res.status(401).json({
      message: "Invalid or expired token. Please log in again."
    });
  }

  if (decoded.role !== "customer") {
    return res.status(403).json({
      message: "Customer access only"
    });
  }

  if (!mongoose.isValidObjectId(decoded.id)) {
    return res.status(401).json({
      message: "Invalid customer account"
    });
  }

  try {
    const customer = await Customer.findById(decoded.id)
      .select("-password");

    if (!customer) {
      return res.status(401).json({
        message: "Customer account not found"
      });
    }

    req.customer = customer;

    next();

  } catch (error) {
    console.error("Customer authentication error:", error);

    return res.status(500).json({
      message: "Unable to verify customer account"
    });
  }
};
