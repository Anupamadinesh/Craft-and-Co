import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";
import { getCustomerOrders } from "../services/customerApi.js";
import { getCustomerToken } from "../services/customerAuth.js";
import { inr } from "../lib/shop.js";
import { getImageUrl } from "../services/productApi.js";
import { getPaymentInformation } from "../lib/orderPayment.js";

// ==========================================
// ORDER FILTERS
// ==========================================

const FILTERS = [
  { value: "all", label: "All orders" },
  { value: "pending", label: "Awaiting seller" },
  { value: "awaiting_admin", label: "Awaiting approval" },
  { value: "confirmed", label: "Confirmed" },
  { value: "processing", label: "Processing" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
  { value: "rejected", label: "Rejected" }
];

const STATUS_LABELS = {
  pending: "Pending",
  awaiting_seller: "Awaiting seller confirmation",
  awaiting_admin: "Awaiting approval",
  confirmed: "Confirmed",
  processing: "Processing",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  rejected: "Rejected",
  paid: "Paid",
  failed: "Payment failed",
  refunded: "Refunded"
};

// ==========================================
// GENERAL HELPERS
// ==========================================

function formatDate(value) {
  if (!value) return "Date unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Date unavailable";
  }

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

function formatDateTime(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit"
  });
}

function paymentMethodLabel(method) {
  return {
    online: "Online payment",
    cod: "Cash on delivery",
    unpaid: "Payment not selected"
  }[method] || "Unknown";
}

function getItems(order) {
  return Array.isArray(order.items)
    ? order.items
    : [];
}

// ==========================================
// ITEM WORKFLOW STATUS
// ==========================================

function getItemDisplayStatus(item) {
  const status = item.status || "pending";

  if (status === "cancelled") {
    return "cancelled";
  }

  if (
    ["packed", "shipped", "delivered"].includes(status)
  ) {
    return status;
  }

  if (
    item.sellerConfirmation === "rejected" ||
    item.adminConfirmation === "rejected"
  ) {
    return "rejected";
  }

  if (status === "confirmed") {
    return "confirmed";
  }

  if (
    item.sellerConfirmation === "confirmed" &&
    item.adminConfirmation === "confirmed"
  ) {
    return "confirmed";
  }

  if (item.sellerConfirmation === "confirmed") {
    return "awaiting_admin";
  }

  return status;
}

// ==========================================
// OVERALL ORDER STATUS
// ==========================================

function getOrderDisplayStatus(order) {
  const items = getItems(order);

  if (!items.length) {
    return order.orderStatus || "pending";
  }

  const activeItems = items.filter(
    item => item.status !== "cancelled"
  );

  if (!activeItems.length) {
    return "cancelled";
  }

  if (
    activeItems.every(
      item => item.status === "delivered"
    )
  ) {
    return "delivered";
  }

  if (
    activeItems.every(item =>
      ["shipped", "delivered"].includes(item.status)
    )
  ) {
    return "shipped";
  }

  const statuses = activeItems.map(
    getItemDisplayStatus
  );

  if (
    statuses.every(status => status === "confirmed")
  ) {
    return "confirmed";
  }

  if (
    statuses.every(
      status => status === "awaiting_admin"
    )
  ) {
    return "awaiting_admin";
  }

  if (
    statuses.every(status => status === "rejected")
  ) {
    return "rejected";
  }

  if (
    statuses.some(status =>
      [
        "confirmed",
        "packed",
        "shipped",
        "delivered"
      ].includes(status)
    )
  ) {
    return "processing";
  }

  return "pending";
}

// ==========================================
// PAYMENT STATUS
// ==========================================

function getPaymentStatusLabel(order) {
  return getPaymentInformation(order).label;
}

// ==========================================
// STATUS BADGE
// ==========================================

function StatusBadge({ status, children }) {
  const cssStatus =
    ["awaiting_seller", "awaiting_admin"].includes(
      status
    )
      ? "pending"
      : status === "rejected"
        ? "cancelled"
        : status || "pending";

  return (
    <span
      className={`mo-status mo-status-${cssStatus}`}
    >
      {children ||
        STATUS_LABELS[status] ||
        "Unknown"}
    </span>
  );
}

// ==========================================
// PRODUCT IMAGE
// ==========================================

function ProductImage({ item }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [item.img]);

  const imageUrl = item.img
    ? getImageUrl(item.img)
    : "";

  if (!imageUrl || failed) {
    return (
      <div className="mo-product-placeholder">
        <span>Craft&Co</span>
      </div>
    );
  }

  return (
    <img
      className="mo-product-image"
      src={imageUrl}
      alt={item.name || "Ordered product"}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

// ==========================================
// ORDER PROGRESS MESSAGE
// ==========================================

function getOrderProgressMessage(order) {
  const status = getOrderDisplayStatus(order);

  const messages = {
    pending:
      "Waiting for seller confirmation.",

    awaiting_admin:
      "The seller has accepted your order. Final approval is pending.",

    confirmed:
      "Your order is confirmed and will be prepared for shipment.",

    processing:
      "Your products are being prepared or shipped separately.",

    shipped:
      "Your remaining active products have been dispatched.",

    delivered:
      "All active products have been delivered.",

    cancelled:
      "All items in this order have been cancelled.",

    rejected:
      "This order has not been approved for fulfillment."
  };

  if (
    !["cancelled", "delivered", "rejected"].includes(
      status
    )
  ) {
    if (
      !order.paymentMethod ||
      order.paymentMethod === "unpaid"
    ) {
      return "No valid payment method is recorded. Please contact support.";
    }

    if (
      ["failed", "refunded"].includes(
        order.paymentStatus
      )
    ) {
      return "Payment requires attention. Please contact support.";
    }

    if (
      order.paymentMethod === "online" &&
      order.paymentStatus !== "paid"
    ) {
      return "Fulfillment is awaiting verified payment.";
    }
  }

  return messages[status] || "";
}

// ==========================================
// CANCELLATION PRICE INFORMATION
// ==========================================

function CancellationInformation({ payment }) {
  if (!payment.hasCancelledItems) {
    return null;
  }

  return (
    <div
      style={{
        padding: "14px 18px",
        background: "#f8fafc",
        borderTop: "1px solid #e5e7eb",
        borderBottom: "1px solid #e5e7eb"
      }}
    >
      <strong>
        {payment.allCancelled
          ? "Order cancelled"
          : "Cancellation adjustment"}
      </strong>

      <div
        style={{
          display: "grid",
          gap: "8px",
          marginTop: "12px",
          fontSize: "13px"
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: "12px"
          }}
        >
          <span>Original order total</span>

          <strong>
            {payment.originalTotal !== null
              ? inr(payment.originalTotal)
              : "Unavailable"}
          </strong>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: "12px"
          }}
        >
          <span>Cancellation reduction</span>

          <strong style={{ color: "#166534" }}>
            {payment.cancelledAmount !== null
              ? `−${inr(payment.cancelledAmount)}`
              : "Under review"}
          </strong>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: "12px",
            paddingTop: "10px",
            borderTop: "1px solid #e5e7eb"
          }}
        >
          <strong>Revised order total</strong>

          <strong>
            {payment.finalTotal !== null
              ? inr(payment.finalTotal)
              : "Under review"}
          </strong>
        </div>
      </div>

      {payment.adjustmentPending && (
        <p
          className="sub"
          style={{
            marginTop: "10px",
            marginBottom: 0
          }}
        >
          Your revised payment amount is awaiting
          confirmation. Please contact support
          for the final amount.
        </p>
      )}
    </div>
  );
}

// ==========================================
// CUSTOMER PAYMENT INFORMATION
// ==========================================

function OrderPayment({ order, payment, quantity }) {
  const badgeStatus = payment.verified
    ? "paid"
    : order.paymentStatus === "paid"
      ? "pending"
      : order.paymentStatus || "pending";

  return (
    <div className="mo-payment">
      <span className="mo-label">
        PAYMENT METHOD
      </span>

      <strong>
        {paymentMethodLabel(order.paymentMethod)}
      </strong>

      <span className="mo-label">
        PAYMENT STATUS
      </span>

      <StatusBadge status={badgeStatus}>
        {getPaymentStatusLabel(order)}
      </StatusBadge>

      {payment.message && (
        <span
          className="mo-quantity"
          style={{
            display: "block",
            marginTop: "5px",
            lineHeight: "1.5"
          }}
        >
          {payment.message}
        </span>
      )}

      {payment.verified &&
        payment.collectedAmount !== null && (
          <span
            className="mo-quantity"
            style={{
              color: "#166534",
              fontWeight: 600
            }}
          >
            Amount collected:{" "}
            {inr(payment.collectedAmount)}
          </span>
        )}

      {payment.verified &&
        payment.collectedAt && (
          <span className="mo-quantity">
            Collected:{" "}
            {formatDateTime(payment.collectedAt)}
          </span>
        )}

      {payment.verified &&
        payment.verifiedAt && (
          <span className="mo-quantity">
            Verified:{" "}
            {formatDateTime(payment.verifiedAt)}
          </span>
        )}

      {payment.allCancelled &&
        payment.finalTotal === 0 &&
        order.paymentStatus === "pending" && (
          <span
            className="mo-quantity"
            style={{
              color: "#166534",
              fontWeight: 600
            }}
          >
            No payment required
          </span>
        )}

      <span className="mo-quantity">
        {quantity}{" "}
        {quantity === 1 ? "item" : "items"}
        {" ordered"}
      </span>
    </div>
  );
}

// ==========================================
// INDIVIDUAL ORDER CARD
// ==========================================

function OrderCard({ order }) {
  const payment = getPaymentInformation(order);

  const items = getItems(order);

  const displayStatus =
    getOrderDisplayStatus(order);

  const progressMessage =
    getOrderProgressMessage(order);

  const quantity = items.reduce(
    (total, item) =>
      total + (Number(item.quantity) || 0),
    0
  );

  return (
    <article className="mo-order-card">

      {/* ORDER HEADER */}

      <div className="mo-order-header">
        <div>
          <span className="mo-label">
            ORDER NUMBER
          </span>

          <strong className="mo-order-number">
            #{order.orderNumber}
          </strong>
        </div>

        <div>
          <span className="mo-label">
            ORDER PLACED
          </span>

          <strong>
            {formatDate(order.createdAt)}
          </strong>
        </div>

        <div>
          <span className="mo-label">
            {payment.hasCancelledItems
              ? "REVISED ORDER TOTAL"
              : "ORDER TOTAL"}
          </span>

          <strong>
            {payment.finalTotal !== null
              ? inr(payment.finalTotal)
              : "Under review"}
          </strong>
        </div>

        <StatusBadge status={displayStatus}>
          {displayStatus === "pending"
            ? "Awaiting seller confirmation"
            : STATUS_LABELS[displayStatus]}
        </StatusBadge>
      </div>

      {/* ORDER PROGRESS */}

      {progressMessage && (
        <div
          style={{
            padding: "12px 18px",
            borderBottom: "1px solid #e5e7eb",
            fontSize: "13px",
            lineHeight: "1.6"
          }}
        >
          {progressMessage}
        </div>
      )}

      {/* ORDERED PRODUCTS */}

      <div className="mo-order-products">
        {items.map((item, index) => {
          const itemStatus =
            getItemDisplayStatus(item);

          const variantText = Object.entries(
            item.variantAttributes || {}
          )
            .map(
              ([name, value]) =>
                `${name}: ${value}`
            )
            .join(" · ");

          const trackingAvailable = [
            "packed",
            "shipped",
            "delivered"
          ].includes(item.status);

          return (
            <div
              className="mo-product-row"
              key={
                item._id ||
                `${item.productId}-${item.variantId || ""}-${index}`
              }
            >
              <ProductImage item={item} />

              <div className="mo-product-info">
                <h3>{item.name}</h3>

                {variantText && (
                  <p>{variantText}</p>
                )}

                {item.sku && (
                  <p>SKU: {item.sku}</p>
                )}

                <p className="mo-seller">
                  Sold by{" "}
                  {item.sellerName || "Seller"}
                </p>

                <p className="mo-quantity">
                  Quantity: {item.quantity}
                </p>

                <strong
                  className="mo-product-price"
                  style={
                    itemStatus === "cancelled"
                      ? {
                          textDecoration: "line-through",
                          color: "#6b7280"
                        }
                      : undefined
                  }
                >
                  {inr(
                    item.subtotal ??
                    item.price * item.quantity
                  )}
                </strong>

                {itemStatus === "cancelled" && (
                  <>
                    {item.cancellationReason && (
                      <p className="sub">
                        Reason:{" "}
                        {item.cancellationReason}
                      </p>
                    )}

                    {item.cancelledAt && (
                      <p className="sub">
                        Cancelled:{" "}
                        {formatDateTime(
                          item.cancelledAt
                        )}
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* ITEM SHIPMENT STATUS */}

              <div className="mo-shipment">
                <StatusBadge status={itemStatus}>
                  {itemStatus === "pending"
                    ? "Awaiting seller"
                    : STATUS_LABELS[itemStatus]}
                </StatusBadge>

                {itemStatus === "awaiting_admin" && (
                  <span className="mo-tracking">
                    Seller confirmed
                  </span>
                )}

                {trackingAvailable &&
                  item.trackingNumber && (
                    <span className="mo-tracking">
                      Tracking:{" "}
                      {item.trackingNumber}
                    </span>
                  )}
              </div>
            </div>
          );
        })}
      </div>

      {/* CANCELLATION INFORMATION */}

      <CancellationInformation payment={payment} />

      {/* ORDER FOOTER */}

      <div className="mo-order-footer">
        <OrderPayment
          order={order}
          payment={payment}
          quantity={quantity}
        />

        <Link
          to={`/account/orders/${order._id}`}
          className="mo-details-button"
        >
          View order details

          <span aria-hidden="true">
            →
          </span>
        </Link>
      </div>
    </article>
  );
}

// ==========================================
// MAIN MY ORDERS PAGE
// ==========================================

export default function MyOrders() {
  const {
    customerToken,
    isLoggedIn,
    authLoading,
    logout
  } = useStore();

  const [result, setResult] = useState({
    token: null,
    orders: [],
    error: "",
    updatedAt: null
  });

  const [loading, setLoading] =
    useState(true);

  const [refreshing, setRefreshing] =
    useState(false);

  const [refreshError, setRefreshError] =
    useState("");

  const [search, setSearch] =
    useState("");

  const [filter, setFilter] =
    useState("all");

  const [retry, setRetry] =
    useState(0);

  // ========================================
  // CURRENT ACCOUNT VALIDATION
  // ========================================

  const currentResult =
    result.token === customerToken;

  const orders = currentResult
    ? result.orders
    : [];

  const error = currentResult
    ? result.error
    : "";

  // ========================================
  // FETCH CUSTOMER ORDERS
  // ========================================

  useEffect(() => {
    if (
      authLoading ||
      !customerToken ||
      !isLoggedIn
    ) {
      setResult({
        token: null,
        orders: [],
        error: "",
        updatedAt: null
      });

      setLoading(false);
      setRefreshing(false);
      setRefreshError("");

      return;
    }

    const controller = new AbortController();

    const token = customerToken;

    let requestRunning = false;

    const isCurrent = () =>
      !controller.signal.aborted &&
      getCustomerToken() === token;

    async function loadOrders(silent = false) {
      if (
        requestRunning ||
        !isCurrent()
      ) {
        return;
      }

      requestRunning = true;

      if (!silent) {
        setRefreshing(true);
      }

      try {
        const data = await getCustomerOrders(
          token,
          controller.signal
        );

        if (!isCurrent()) return;

        if (!Array.isArray(data)) {
          throw new Error(
            "Invalid order history response."
          );
        }

        setResult({
          token,
          orders: data,
          error: "",
          updatedAt: new Date().toISOString()
        });

        setRefreshError("");

      } catch (err) {
        if (!isCurrent()) return;

        if (err.status === 401) {
          setResult({
            token: null,
            orders: [],
            error: "",
            updatedAt: null
          });

          logout();
          return;
        }

        if (err.status === 403) {
          setResult({
            token,
            orders: [],
            error:
              "Access to order history was denied.",
            updatedAt: null
          });

          setRefreshError("");
          return;
        }

        const message =
          err.message ||
          "Unable to load your orders.";

        setResult(previous => {
          if (
            previous.token === token &&
            previous.updatedAt
          ) {
            return previous;
          }

          return {
            token,
            orders: [],
            error: message,
            updatedAt: null
          };
        });

        setRefreshError(message);

      } finally {
        requestRunning = false;

        if (isCurrent()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    loadOrders();

    // Refresh order progress automatically.

    const timer = setInterval(() => {
      if (
        document.visibilityState === "visible"
      ) {
        loadOrders(true);
      }
    }, 15000);

    return () => {
      controller.abort();
      clearInterval(timer);
    };

  }, [
    customerToken,
    isLoggedIn,
    authLoading,
    retry,
    logout
  ]);

  // ========================================
  // RESET FILTERS ON ACCOUNT CHANGE
  // ========================================

  useEffect(() => {
    setSearch("");
    setFilter("all");
    setRefreshError("");
  }, [customerToken]);

  // ========================================
  // SEARCH AND FILTER
  // ========================================

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();

    return orders.filter(order => {
      const displayStatus =
        getOrderDisplayStatus(order);

      const matchesStatus =
        filter === "all" ||
        displayStatus === filter;

      const matchesSearch =
        !query ||
        String(order.orderNumber || "")
          .toLowerCase()
          .includes(query) ||
        getItems(order).some(item => {
          const searchableText = [
            item.name,
            item.sellerName,
            item.sku,
            item.trackingNumber,

            ...Object.entries(
              item.variantAttributes || {}
            ).map(
              ([name, value]) =>
                `${name} ${value}`
            )
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();

          return searchableText.includes(query);
        });

      return matchesStatus && matchesSearch;
    });

  }, [orders, search, filter]);

  // ========================================
  // ORDER SUMMARY STATISTICS
  // ========================================

  const stats = useMemo(() => {
    const statuses = orders.map(
      getOrderDisplayStatus
    );

    return {
      total: orders.length,

      active: statuses.filter(
        status =>
          ![
            "delivered",
            "cancelled",
            "rejected"
          ].includes(status)
      ).length,

      delivered: statuses.filter(
        status => status === "delivered"
      ).length,

      cancelled: statuses.filter(
        status => status === "cancelled"
      ).length,

      awaitingApproval: statuses.filter(
        status => status === "awaiting_admin"
      ).length
    };

  }, [orders]);

  // ========================================
  // AUTHENTICATION LOADING
  // ========================================

  if (authLoading) {
    return (
      <div className="wrap mo-page">
        <div className="mo-empty" role="status">
          <div className="mo-spinner" />

          <h2>Checking your account</h2>

          <p>Please wait a moment...</p>
        </div>
      </div>
    );
  }

  // ========================================
  // GUEST FALLBACK
  // ========================================

  if (!isLoggedIn || !customerToken) {
    return (
      <div className="wrap mo-page">
        <div className="mo-empty">
          <h2>Sign in to view your orders</h2>

          <p>
            Access your order history and
            shipment details.
          </p>

          <Link
            to="/login"
            state={{ from: "/account/orders" }}
            className="btn"
          >
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  // ========================================
  // MAIN PAGE UI
  // ========================================

  return (
    <main className="wrap mo-page">

      {/* BREADCRUMB */}

      <nav
        className="mo-breadcrumb"
        aria-label="Breadcrumb"
      >
        <Link to="/">Home</Link>

        <span>/</span>

        <Link to="/account">
          My Account
        </Link>

        <span>/</span>

        <span>My Orders</span>
      </nav>

      {/* PAGE HEADING */}

      <section className="mo-heading">
        <div>
          <span className="mo-eyebrow">
            YOUR CRAFT&CO ACCOUNT
          </span>

          <h1>My Orders</h1>

          <p>
            View your purchases, order
            confirmations, payment information
            and shipment updates.
          </p>
        </div>

        <Link
          to="/account"
          className="mo-back-button"
        >
          ← Back to account
        </Link>
      </section>

      {/* LOADING STATE */}

      {loading || !currentResult ? (
        <div
          className="mo-empty"
          role="status"
        >
          <div className="mo-spinner" />

          <h2>Loading your orders</h2>

          <p>Please wait a moment...</p>
        </div>

      ) : error ? (

        /* ERROR STATE */

        <div
          className="mo-empty"
          role="alert"
        >
          <h2>Unable to load orders</h2>

          <p>{error}</p>

          <button
            type="button"
            className="btn"
            disabled={refreshing}
            onClick={() =>
              setRetry(previous => previous + 1)
            }
          >
            {refreshing
              ? "Loading..."
              : "Try again"}
          </button>
        </div>

      ) : (
        <>

          {/* ACCOUNT SUMMARY */}

          <section className="mo-summary">
            <div className="mo-summary-card">
              <span>Total orders</span>

              <strong>
                {stats.total}
              </strong>
            </div>

            <div className="mo-summary-card">
              <span>Active orders</span>

              <strong>
                {stats.active}
              </strong>
            </div>

            <div className="mo-summary-card">
              <span>Delivered</span>

              <strong>
                {stats.delivered}
              </strong>
            </div>

            <div className="mo-summary-card">
              <span>Cancelled</span>

              <strong>
                {stats.cancelled}
              </strong>
            </div>
          </section>

          {/* APPROVAL NOTICE */}

          {stats.awaitingApproval > 0 && (
            <div
              style={{
                padding: "14px 18px",
                marginBottom: "18px",
                border: "1px solid #e5e7eb",
                borderRadius: "10px",
                fontSize: "14px"
              }}
            >
              <strong>
                {stats.awaitingApproval}{" "}
                {stats.awaitingApproval === 1
                  ? "order is"
                  : "orders are"}{" "}
                awaiting final approval.
              </strong>

              <p
                className="sub"
                style={{ marginBottom: 0 }}
              >
                The seller has accepted your
                order. Shipment preparation
                will begin after approval.
              </p>
            </div>
          )}

          {/* SEARCH AND FILTERS */}

          <section className="mo-toolbar">
            <div className="mo-search-row">
              <input
                type="search"
                className="mo-search"
                placeholder="Search order, product, seller or SKU"
                aria-label="Search orders"
                value={search}
                onChange={event =>
                  setSearch(event.target.value)
                }
              />

              <button
                type="button"
                className="mo-refresh-button"
                disabled={refreshing}
                onClick={() =>
                  setRetry(previous => previous + 1)
                }
              >
                {refreshing
                  ? "Refreshing..."
                  : "↻ Refresh"}
              </button>
            </div>

            <div
              className="mo-filters"
              aria-label="Filter orders"
            >
              {FILTERS.map(option => (
                <button
                  type="button"
                  key={option.value}
                  aria-pressed={
                    filter === option.value
                  }
                  className={
                    filter === option.value
                      ? "mo-filter active"
                      : "mo-filter"
                  }
                  onClick={() =>
                    setFilter(option.value)
                  }
                >
                  {option.label}
                </button>
              ))}
            </div>
          </section>

          {/* REFRESH INFORMATION */}

          {result.updatedAt && (
            <p className="sub">
              Last updated:{" "}
              {formatDateTime(
                result.updatedAt
              )}
            </p>
          )}

          {refreshError && (
            <p
              className="sub"
              role="status"
            >
              Unable to refresh orders.
              Showing the last available
              information.
            </p>
          )}

          {/* ORDER RESULTS */}

          <div className="mo-results-heading">
            <h2>Order history</h2>

            <span>
              {filteredOrders.length}{" "}
              {filteredOrders.length === 1
                ? "order"
                : "orders"}
            </span>
          </div>

          {orders.length === 0 ? (

            /* NO ORDERS YET */

            <div className="mo-empty">
              <div className="mo-empty-symbol">
                ♡
              </div>

              <h2>No orders yet</h2>

              <p>
                Discover beautiful handmade
                products and support independent
                craft sellers.
              </p>

              <Link
                to="/shop"
                className="btn"
              >
                Explore collection
              </Link>
            </div>

          ) : filteredOrders.length === 0 ? (

            /* NO MATCHING ORDERS */

            <div className="mo-empty">
              <h2>No matching orders</h2>

              <p>
                Try a different search
                or status filter.
              </p>

              <button
                type="button"
                className="btn out"
                onClick={() => {
                  setSearch("");
                  setFilter("all");
                }}
              >
                Clear filters
              </button>
            </div>

          ) : (

            /* ORDER LIST */

            <section className="mo-order-list">
              {filteredOrders.map(order => (
                <OrderCard
                  key={order._id}
                  order={order}
                />
              ))}
            </section>

          )}
        </>
      )}

      {/* ACCOUNT FOOTER */}

      <section className="mo-help">
        <div>
          <h3>Need help with an order?</h3>

          <p>
            Your order number, payment information
            and shipment details are available
            in your order history.
          </p>
        </div>

        <Link
          to="/account"
          className="mo-back-button"
        >
          My Account →
        </Link>
      </section>
    </main>
  );
}