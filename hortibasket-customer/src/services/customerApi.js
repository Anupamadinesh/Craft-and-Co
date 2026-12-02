
const API_URL = (
  import.meta.env.VITE_CUSTOMER_API_URL ||
  "http://localhost:5000"
).replace(/\/+$/, "");

// ==========================================
// CUSTOMER API ERROR
// ==========================================

export class CustomerApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "CustomerApiError";
    this.status = status;
  }
}

// ==========================================
// COMMON API REQUEST
// ==========================================

async function request(path, token, options = {}) {
  const response = await fetch(
    `${API_URL}${path}`,
    {
      ...options,
      cache: "no-store",

      headers: {
        "Content-Type": "application/json",

        ...options.headers,

        ...(token
          ? {
              Authorization: `Bearer ${token}`
            }
          : {})
      }
    }
  );

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new CustomerApiError(
      data?.message ||
      data?.error ||
      `Request failed (${response.status})`,
      response.status
    );
  }

  return data;
}

// ==========================================
// CUSTOMER PROFILE
// ==========================================

export function getCustomerProfile(token, signal) {
  return request(
    "/api/auth/me",
    token,
    { signal }
  );
}

// ==========================================
// CUSTOMER CART AND WISHLIST
// ==========================================

export function getCustomerState(token, signal) {
  return request(
    "/api/auth/customer-state",
    token,
    { signal }
  );
}

export function saveCustomerState(
  token,
  cart,
  wishlist,
  signal
) {
  return request(
    "/api/auth/customer-state",
    token,
    {
      method: "PUT",
      signal,

      body: JSON.stringify({
        cart,
        wishlist
      })
    }
  );
}

// ==========================================
// CREATE CUSTOMER ORDER
// ==========================================

export function createCustomerOrder(
  token,
  items,
  deliveryAddress,
  paymentMethod
) {
  if (!token) {
    return Promise.reject(
      new CustomerApiError(
        "Please log in to place your order",
        401
      )
    );
  }

  if (paymentMethod !== "cod") {
    return Promise.reject(
      new CustomerApiError(
        "Please select Cash on Delivery",
        400
      )
    );
  }

  return request(
    "/api/orders",
    token,
    {
      method: "POST",

      body: JSON.stringify({
        items,
        deliveryAddress,
        paymentMethod
      })
    }
  );
}

// ==========================================
// GET CUSTOMER ORDER HISTORY
// ==========================================

export function getCustomerOrders(token, signal) {
  return request(
    "/api/orders",
    token,
    { signal }
  );
}

// ==========================================
// GET INDIVIDUAL ORDER DETAILS
// ==========================================

export function getCustomerOrder(
  token,
  orderId,
  signal
) {
  if (
    typeof orderId !== "string" ||
    !/^[a-f\d]{24}$/i.test(orderId)
  ) {
    return Promise.reject(
      new CustomerApiError(
        "Invalid order ID",
        400
      )
    );
  }

  return request(
    `/api/orders/${encodeURIComponent(orderId)}`,
    token,
    { signal }
  );
}

// ==========================================
// CUSTOMER RETURNS AND REPLACEMENTS
// ==========================================

export function getOrderReturnEligibility(token, orderId, signal) {
  return request(
    `/api/returns/eligibility/${encodeURIComponent(orderId)}`,
    token,
    { signal }
  );
}

export function createReturnRequest(token, requestDetails) {
  return request("/api/returns", token, {
    method: "POST",
    body: JSON.stringify(requestDetails)
  });
}

export function getCustomerReturnRequests(token, signal) {
  return request("/api/returns?limit=50", token, { signal });
}

// ==========================================
// CUSTOMER SERVICES HEALTH CHECK
// ==========================================

export async function checkCustomerServices(signal) {
  const response = await fetch(
    `${API_URL}/api/health`,
    {
      cache: "no-store",
      signal
    }
  );

  if (!response.ok) {
    throw new CustomerApiError(
      "Customer order services are unavailable",
      response.status
    );
  }

  return response.json();
}
