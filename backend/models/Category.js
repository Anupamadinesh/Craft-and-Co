const mongoose = require("mongoose");

const categorySchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60
    },
    nameKey: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      unique: true
    },
    image: {
      type: String,
      default: ""
    },
    active: {
      type: Boolean,
      default: true
    },
    sortOrder: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  { timestamps: true, collection: "categories" }
);

module.exports = mongoose.model("Category", categorySchema, "categories");
