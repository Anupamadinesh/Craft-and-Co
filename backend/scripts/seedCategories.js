const Category = require("../models/Category");

const DEFAULT_CATEGORIES = [
  { slug: "wooden", name: "Wooden Toys", sortOrder: 0 },
  { slug: "soft", name: "Soft Toys", sortOrder: 1 },
  { slug: "decor", name: "Home Decor", sortOrder: 2 },
  { slug: "art", name: "Art & Wall Decor", sortOrder: 3 },
  { slug: "gifts", name: "Gift", sortOrder: 4 }
];

async function seedCategories() {
  for (const category of DEFAULT_CATEGORIES) {
    const nameKey = category.name.toLowerCase();
    const existing = await Category.findOne({
      $or: [{ slug: category.slug }, { nameKey }]
    }).select("_id");

    if (!existing) {
      await Category.create({
        ...category,
        nameKey,
        active: true
      });
    }
  }
}

module.exports = seedCategories;
