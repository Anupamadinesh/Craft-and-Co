require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Admin = require("../models/Admin");

async function seedAdmin({ updateExisting = false } = {}) {
  const name = (process.env.ADMIN_NAME || "HortiBasket Admin").trim();
  const email = String(process.env.ADMIN_EMAIL || "")
    .trim()
    .toLowerCase();
  const previousEmail = String(process.env.ADMIN_PREVIOUS_EMAIL || "")
    .trim()
    .toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!name || !process.env.MONGO_URI || !email || !password) {
    throw new Error(
      "MONGO_URI, ADMIN_EMAIL and ADMIN_PASSWORD must be configured"
    );
  }

  const passwordBytes = Buffer.byteLength(password, "utf8");
  if (passwordBytes < 16 || passwordBytes > 72) {
    throw new Error(
      "ADMIN_PASSWORD must be between 16 and 72 UTF-8 bytes"
    );
  }

  let existingAdmin = await Admin.findOne({ email });
  if (updateExisting && previousEmail && previousEmail !== email) {
    const previousAdmin = await Admin.findOne({ email: previousEmail });

    if (
      existingAdmin &&
      previousAdmin &&
      String(existingAdmin._id) !== String(previousAdmin._id)
    ) {
      throw new Error(
        "ADMIN_EMAIL and ADMIN_PREVIOUS_EMAIL belong to different accounts"
      );
    }

    existingAdmin = existingAdmin || previousAdmin;
  }

  if (existingAdmin) {
    if (!updateExisting) {
      console.log("Admin account already exists; no changes made");
      return;
    }

    existingAdmin.name = name;
    existingAdmin.email = email;
    existingAdmin.password = await bcrypt.hash(password, 12);
    await existingAdmin.save();
    console.log("Admin account updated");
    return;
  }

  const hashedPassword = await bcrypt.hash(password, 12);
  await Admin.create({
    name,
    email,
    password: hashedPassword
  });

  console.log("Admin account created");
}

async function main() {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI must be configured");
    }

    await mongoose.connect(process.env.MONGO_URI);
    await seedAdmin({
      updateExisting: process.argv.includes("--update-existing")
    });
  } catch (error) {
    console.error("Admin seed failed:", error.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

if (require.main === module) {
  main();
}

module.exports = seedAdmin;
