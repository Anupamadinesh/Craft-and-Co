
const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");

require("dotenv").config({
  path: path.join(__dirname, "..", ".env")
});

const Product = require("../models/Product");
const Seller = require("../models/Seller");

// Customer frontend location
const customerDir = path.join(
  __dirname,
  "..",
  "..",
  "hortibasket-customer"
);

const dataFile = path.join(
  customerDir,
  "src",
  "data",
  "products.js"
);

const sourceImages = path.join(
  customerDir,
  "public",
  "images"
);

const uploadDir = path.join(
  __dirname,
  "..",
  "uploads",
  "products"
);

// Dedicated development-only demo sellers
const DEMO_SELLERS = {
  Kerala: {
    ownerName: "Demo Kerala Owner",
    shopName: "Demo Kerala Crafts",
    mobile: "DEMO-KERALA",
    email: "kerala@example.invalid",
    state: "Kerala"
  },

  Jaipur: {
    ownerName: "Demo Jaipur Owner",
    shopName: "Demo Jaipur Crafts",
    mobile: "DEMO-JAIPUR",
    email: "jaipur@example.invalid",
    state: "Rajasthan"
  },

  Chennai: {
    ownerName: "Demo Chennai Owner",
    shopName: "Demo Chennai Crafts",
    mobile: "DEMO-CHENNAI",
    email: "chennai@example.invalid",
    state: "Tamil Nadu"
  }
};

async function seedProducts() {
  try {
    // Prevent accidental production seeding
    if (
      process.env.NODE_ENV === "production" ||
      !process.argv.includes("--demo")
    ) {
      throw new Error(
        "Run only against a development database with --demo"
      );
    }

    const mongoURI =
      process.env.MONGO_URI ||
      process.env.MONGODB_URI;

    if (!mongoURI) {
      throw new Error(
        "MongoDB connection URI not found in backend .env"
      );
    }

    // Load original customer product data
    const { PRODUCTS } = await import(
      pathToFileURL(dataFile).href
    );

    if (!Array.isArray(PRODUCTS)) {
      throw new Error("Original product data not found");
    }

    // Verify all original images before database writes
    for (const product of PRODUCTS) {
      const imageFile = path.join(
        sourceImages,
        `${product.img}.jpg`
      );

      if (!fs.existsSync(imageFile)) {
        throw new Error(
          `Missing product image: ${imageFile}`
        );
      }
    }

    await mongoose.connect(mongoURI);

    console.log("MongoDB connected");
    console.log(
      "Database:",
      mongoose.connection.name
    );

    fs.mkdirSync(uploadDir, {
      recursive: true
    });

    const sellers = {};

    // Create or reuse dedicated demo sellers
    for (const [key, sellerData] of Object.entries(
      DEMO_SELLERS
    )) {
      const seller = await Seller.findOneAndUpdate(
        { mobile: sellerData.mobile },
        {
          $setOnInsert: {
            ...sellerData,
            status: "approved"
          }
        },
        {
          new: true,
          upsert: true,
          runValidators: true,
          setDefaultsOnInsert: true
        }
      );

      if (seller.status !== "approved") {
        throw new Error(
          `Demo seller is not approved: ${seller.shopName}`
        );
      }

      sellers[key] = seller;

      console.log(
        `Demo seller ready: ${seller.shopName}`
      );
    }

    let inserted = 0;
    let skipped = 0;

    for (const item of PRODUCTS) {
      const seller = sellers[item.seller];

      if (!seller) {
        throw new Error(
          `Unknown demo seller: ${item.seller}`
        );
      }

      // Avoid duplicate seeded products
      const existing = await Product.findOne({
        name: item.name,
        sellerId: seller._id
      });

      if (existing) {
        skipped++;

        console.log(
          `Already exists: ${item.name}`
        );

        continue;
      }

      // Copy existing customer image to backend
      const originalImage = path.join(
        sourceImages,
        `${item.img}.jpg`
      );

      const filename = `demo-${item.img}.jpg`;

      const destinationImage = path.join(
        uploadDir,
        filename
      );

      fs.copyFileSync(
        originalImage,
        destinationImage
      );

      // Create MongoDB product
      await Product.create({
        name: item.name,

        description:
          `${item.name}. Sample catalog listing ` +
          `made with ${item.mat.toLowerCase()}. ` +
          `For development and demonstration only.`,

        cat: item.cat,
        mat: item.mat,
        age: item.age,

        price: item.price,
        mrp: item.mrp,
        gst: item.gst,

        stock: 20,
        lead: item.lead || 0,

        // Do not present mock ratings as real reviews
        rating: 0,

        img: `/uploads/products/${filename}`,

        pos: item.pos || "50% 50%",
        contain: Boolean(item.contain),

        sellerId: seller._id,
        sellerName: seller.shopName,

        status: "approved",
        active: true
      });

      inserted++;

      console.log(`Added: ${item.name}`);
    }

    console.log("\n============================");
    console.log("PRODUCT SEEDING COMPLETED");
    console.log("============================");
    console.log(`Products added: ${inserted}`);
    console.log(`Products skipped: ${skipped}`);
    console.log("============================\n");

  } catch (error) {
    console.error(
      "Seeding failed:",
      error.message
    );

    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedProducts();
