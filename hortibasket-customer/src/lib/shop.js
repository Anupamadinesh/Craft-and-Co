
// Customer backend API
const API_URL =
  import.meta.env.VITE_CUSTOMER_API_URL ||
  "http://localhost:5000";

// Format Indian currency
export const inr = (n) =>
  "₹" + (Number(n) || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2
  });

// Calculate discount percentage
export const discount = (p) => {
  const mrp = Number(p.mrp) || 0;
  const price = Number(p.price) || 0;

  if (mrp <= 0 || price >= mrp) {
    return 0;
  }

  return Math.round(
    ((mrp - price) / mrp) * 100
  );
};

// Validate Indian pincode
export const validPin = (v) =>
  /^[1-9]\d{5}$/.test(String(v).trim());

export function cartProduct({ p, variant }) {
  if (!variant) return p;

  return {
    ...p,
    price: Number(variant.price),
    mrp: Number(variant.mrp),
    stock: Math.max(0, Number(variant.stock) || 0),
    img: variant.images?.[0] || p.img
  };
}

// Split GST-inclusive price
export const gstSplit = (p) => {
  const price = Number(p.price) || 0;
  const rate = Number(p.gst) || 0;

  const base = price / (1 + rate / 100);

  return {
    base,
    gst: price - base
  };
};

// Approximate pincode-to-state mapping
const RANGES = [
  [11, 11, "Delhi"],
  [30, 34, "Rajasthan"],
  [40, 44, "Maharashtra"],
  [56, 59, "Karnataka"],
  [60, 64, "Tamil Nadu"],
  [67, 69, "Kerala"],
  [70, 74, "West Bengal"]
];

export function stateFromPin(pin) {
  if (!validPin(pin)) return null;

  const prefix = Number(
    String(pin).trim().slice(0, 2)
  );

  const range = RANGES.find(
    ([start, end]) =>
      prefix >= start && prefix <= end
  );

  return range ? range[2] : null;
}

// GST classification
export function taxSplit(p, qty, pin) {
  const total =
    gstSplit(p).gst * Number(qty);

  return {
    type: "unknown",
    total
  };
}

// Synchronous delivery display
// Preserves compatibility with existing components
export function delivery(p, pin, result = null) {
  const stock = Number(p.stock) || 0;

  if (stock <= 0) {
    return {
      status: "no",
      cod: false,
      text: "Out of stock"
    };
  }

  if (!validPin(pin)) {
    return {
      status: "unknown",
      cod: false,
      text: "Enter pincode to check delivery"
    };
  }

  if (
    result &&
    result.pin === String(pin).trim() &&
    result.productId === String(p.id || p._id)
  ) {
    return result;
  }

  return {
    status: "unknown",
    cod: false,
    text: "Delivery availability to be confirmed"
  };
}

// NEW: Check actual seller delivery settings
export async function checkDelivery(p, pin) {
  const cleanPin = String(pin).trim();
  const productId = String(p.id || p._id || "");

  const base = {
    pin: cleanPin,
    productId,
    cod: false
  };

  if (!validPin(cleanPin)) {
    return {
      ...base,
      status: "invalid",
      text: "Enter a valid 6-digit pincode"
    };
  }

  if (Number(p.stock) <= 0) {
    return {
      ...base,
      status: "no",
      text: "Out of stock"
    };
  }

  if (!/^[a-fA-F0-9]{24}$/.test(productId)) {
    return {
      ...base,
      status: "unknown",
      text: "Invalid product information"
    };
  }

  try {
    const params = new URLSearchParams({
      pin: cleanPin,
      productId
    });

    const response = await fetch(
      `${API_URL}/api/delivery/check?${params}`,
      {
        signal: AbortSignal.timeout(12000)
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return {
        ...base,
        status: "unknown",
        text:
          data.error ||
          data.message ||
          "Unable to verify delivery"
      };
    }

    return {
      ...data,
      pin: cleanPin,
      productId,
      status: ["ok", "no", "unknown"].includes(data.status)
        ? data.status
        : "unknown",
      cod: data.status === "ok" && data.cod === true,
      text: data.text || "Delivery not verified"
    };

  } catch (error) {
    console.error("Delivery check failed:", error);

    return {
      ...base,
      status: "unknown",
      text: "Unable to connect to delivery service"
    };
  }
}

// NEW: Check delivery for every cart product
export async function checkCartDelivery(lines, pin) {
  const results = await Promise.all(
    lines.map(async (line) => {
      const p = cartProduct(line);
      const result = await checkDelivery(p, pin);

      return [
        String(p.id || p._id),
        result
      ];
    })
  );

  return Object.fromEntries(results);
}

// Calculate cart totals
export function summarize(
  lines,
  pin,
  deliveryResults = {}
) {
  let net = 0;
  let gst = 0;
  let save = 0;

  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  let unclassifiedGst = 0;

  for (const { p, qty } of lines) {
    const quantity = Number(qty) || 0;

    const g = gstSplit(p);

    net += g.base * quantity;
    gst += g.gst * quantity;

    save += Math.max(
      0,
      (Number(p.mrp) || 0) -
      (Number(p.price) || 0)
    ) * quantity;

    const t = taxSplit(p, quantity, pin);

    if (t.type === "intra") {
      cgst += t.cgst;
      sgst += t.sgst;
    } else if (t.type === "inter") {
      igst += t.igst;
    } else {
      unclassifiedGst += t.total;
    }
  }

  const items = net + gst;

  const checks = lines.map(({ p }) =>
    delivery(
      p,
      pin,
      deliveryResults[String(p.id || p._id)]
    )
  );

  const deliveryVerified =
    lines.length > 0 &&
    checks.every((result) => result.status === "ok");

  const codOk =
    deliveryVerified &&
    checks.every((result) => result.cod === true);

  const deliveryBlocked = checks.some(
    (result) => result.status === "no"
  );

  // Existing provisional shipping policy
  const sellerCount = new Set(
    lines.map(({ p }, index) =>
      checks[index]?.sellerId ||
      p.sellerId ||
      p.sellerName ||
      p.seller
    )
  ).size;

  const ship =
    !lines.length || items >= 999
      ? 0
      : 79 * sellerCount;

  const total = items + ship;

  return {
    net,
    gst,
    cgst,
    sgst,
    igst,
    unclassifiedGst,
    save,
    items,
    ship,
    total,
    codOk,
    deliveryVerified,
    deliveryBlocked,
    shippingEstimated: true
  };
}
