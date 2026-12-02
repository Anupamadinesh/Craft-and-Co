const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Admin = require("../models/Admin");

async function adminLogin(req, res) {
  const email = typeof req.body?.email === "string"
    ? req.body.email.trim().toLowerCase()
    : "";
  const password = typeof req.body?.password === "string"
    ? req.body.password
    : "";

  if (!email || !password || Buffer.byteLength(password, "utf8") > 72) {
    return res.status(400).json({
      message: "Enter your admin email and password"
    });
  }

  try {
    const admin = await Admin.findOne({ email })
      .select("name email password");

    if (!admin || !(await bcrypt.compare(password, admin.password))) {
      return res.status(401).json({
        message: "Invalid email or password"
      });
    }

    const token = jwt.sign(
      { id: String(admin._id), role: "admin" },
      process.env.JWT_SECRET,
      { expiresIn: "8h" }
    );

    return res.json({
      token,
      user: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        role: "admin"
      }
    });
  } catch (error) {
    console.error("Admin login error:", error.message);
    return res.status(503).json({
      message: "Admin sign-in is temporarily unavailable"
    });
  }
}

module.exports = { adminLogin };
