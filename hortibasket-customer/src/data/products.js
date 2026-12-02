// Mock data. Later this file is replaced by API calls: GET /api/products
export const CATEGORIES = [
  { id: "crafts", name: "Handmade Crafts", img: "mask", pos: "50% 45%" },
  { id: "wooden", name: "Wooden Toys", img: "dolls", pos: "50% 40%" },
  { id: "soft", name: "Soft Toys", img: "pile", pos: "50% 55%" },
  { id: "decor", name: "Home Decor", img: "beige", pos: "50% 22%" },
  { id: "art", name: "Art & Wall Decor", img: "mural", pos: "50% 50%" },
  { id: "gifts", name: "Gifts", img: "brass", pos: "35% 72%" },
];

// Which state each seller ships from. Decides CGST + SGST (same state) or IGST (different state).
export const SELLER_STATE = { Kerala: "Kerala", Jaipur: "Rajasthan", Chennai: "Tamil Nadu" };

// Mock delivery rules per seller: pincode prefixes (first 2 digits). A courier API replaces this later.
export const SELLERS = {
  Kerala: { ship: ["67", "68", "69", "56", "60"], days: "3–5", cod: ["67", "68", "69"] },
  Jaipur: { ship: ["30", "11", "40", "56", "60", "67", "68"], days: "5–8", cod: ["30", "11"] },
  Chennai: { ship: ["60", "56", "67", "68", "69", "11"], days: "4–6", cod: ["60", "56", "67"] },
};

// name, category, material, age, price (GST included), MRP, seller, gst %, days to make, rating, image, image focus
const rows = [
  ["Natural wooden building blocks", "wooden", "Wood", "0–2", 799, 999, "Kerala", 12, 0, 4.8, "blocks", "40% 50%"],
  ["Wooden animal balance boat", "wooden", "Wood", "3–5", 899, 1099, "Jaipur", 12, 0, 4.7, "boat", "50% 62%"],
  ["Traditional wooden doll set of 3", "wooden", "Wood", "3–5", 1299, 1599, "Kerala", 12, 0, 4.9, "dolls", "50% 40%"],
  ["Classic teddy bear", "soft", "Fabric", "3–5", 799, 999, "Chennai", 12, 0, 4.8, "teddy"],
  ["Smiling giraffe soft toy", "soft", "Fabric", "0–2", 649, 799, "Chennai", 12, 0, 4.7, "giraffe", "50% 35%"],
  ["Teddy family of four", "soft", "Fabric", "3–5", 1499, 1899, "Jaipur", 12, 0, 4.9, "bears"],
  ["Handmade crochet plush animals", "soft", "Fabric", "0–2", 899, 1199, "Chennai", 12, 3, 4.7, "croc"],
  ["Ceramic vase trio", "decor", "Clay", "All", 2199, 2699, "Jaipur", 12, 0, 4.9, "decor", "38% 60%"],
  ["Marble resin wall clock", "decor", "Resin", "All", 2399, 2999, "Chennai", 18, 5, 4.7, "clock", "50% 40%"],
  ["Ocean resin wall art", "art", "Resin", "All", 2799, 3499, "Kerala", 18, 6, 4.8, "resinA", "40% 50%"],
  ["Kerala mural painting, framed", "art", "Wood", "All", 7999, 9499, "Kerala", 12, 10, 4.9, "mural"],
  ["Hand-painted Kathakali mask", "crafts", "Clay", "All", 1899, 2299, "Kerala", 12, 4, 4.9, "mask", "50% 45%"],
  ["Ocean wave resin board", "crafts", "Resin", "All", 1999, 1999, "Chennai", 18, 7, 4.5, "resinB"],
  ["Crochet heart set of 5", "crafts", "Fabric", "All", 349, 449, "Chennai", 12, 0, 4.6, "hearts", "50% 60%"],
  ["Inlay brass teapot set", "gifts", "Metal", "All", 3499, 4299, "Jaipur", 18, 0, 4.8, "brass", "35% 72%"],
  ["Festive pine and star garland", "gifts", "Fabric", "All", 449, 599, "Kerala", 12, 0, 4.4, "garland", "50% 20%"],
];

export const PRODUCTS = rows.map((r, i) => ({
  id: i + 1, name: r[0], cat: r[1], mat: r[2], age: r[3], price: r[4], mrp: r[5],
  seller: r[6], gst: r[7] === 12 ? 5 : r[7], lead: r[8], rating: r[9], img: r[10], pos: r[11] || "50% 50%", contain: r[10] === "garland",
}));
