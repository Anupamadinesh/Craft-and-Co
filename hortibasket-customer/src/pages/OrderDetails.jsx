import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";
import {
  createReturnRequest,
  getCustomerOrder,
  getOrderReturnEligibility
} from "../services/customerApi.js";
import { getCustomerToken } from "../services/customerAuth.js";
import { inr } from "../lib/shop.js";
import { getImageUrl } from "../services/productApi.js";
import { getPaymentInformation } from "../lib/orderPayment.js";
// ==========================================
// ORDER WORKFLOW STEPS
// ==========================================

const STEPS = [
  {
    status: "pending",
    title: "Order placed",
    description: "Your order has been received."
  },
  {
    status: "seller_confirmed",
    title: "Seller confirmed",
    description: "The seller has accepted your order."
  },
  {
    status: "confirmed",
    title: "Order confirmed",
    description: "Your order has been approved for fulfillment."
  },
  {
    status: "packed",
    title: "Packed",
    description: "Your product is ready for shipment."
  },
  {
    status: "shipped",
    title: "Shipped",
    description: "Your package is on its way."
  },
  {
    status: "delivered",
    title: "Delivered",
    description: "Your product has been delivered."
  }
];

const STATUS_LABELS = {
  pending: "Pending",
  seller_confirmed: "Seller confirmed",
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
  if (!value) return "Unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unavailable";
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
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

function formatStatus(status) {
  if (!status) return "Unknown";

  return (
    STATUS_LABELS[status] ||
    String(status)
      .replace(/_/g, " ")
      .replace(/\b\w/g, (letter) =>
        letter.toUpperCase()
      )
  );
}

function safeTrackingUrl(value) {
  if (!value) return null;

  try {
    const url = new URL(value);

    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password
    ) {
      return url.href;
    }

    return null;
  } catch {
    return null;
  }
}

// ==========================================
// ORDER STATUS HELPERS
// ==========================================

function getItemDisplayStatus(item) {
  const status = item.status || "pending";

  if (status === "cancelled") {
    return "cancelled";
  }

  if (
    ["packed", "shipped", "delivered"].includes(
      status
    )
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

  if (
    item.sellerConfirmation === "confirmed"
  ) {
    return "awaiting_admin";
  }

  return status;
}

function getOrderDisplayStatus(order) {
  const items = order.items || [];

  if (!items.length) {
    return order.orderStatus || "pending";
  }

  const activeItems = items.filter(
    (item) => item.status !== "cancelled"
  );

  if (!activeItems.length) {
    return "cancelled";
  }

  if (
    activeItems.every(
      (item) => item.status === "delivered"
    )
  ) {
    return "delivered";
  }

  if (
    activeItems.every((item) =>
      ["shipped", "delivered"].includes(
        item.status
      )
    )
  ) {
    return "shipped";
  }

  const statuses = activeItems.map(
    getItemDisplayStatus
  );

  if (
    statuses.every(
      (status) => status === "confirmed"
    )
  ) {
    return "confirmed";
  }

  if (
    statuses.every(
      (status) => status === "awaiting_admin"
    )
  ) {
    return "awaiting_admin";
  }

  if (
    statuses.every(
      (status) => status === "rejected"
    )
  ) {
    return "rejected";
  }

  if (
    statuses.some((status) =>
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

function getTimelineStatus(item) {
  const status = getItemDisplayStatus(item);

  if (status === "awaiting_admin") {
    return "seller_confirmed";
  }

  return status;
}

function getStepDate(item, status, createdAt) {
  const dates = {
    pending: createdAt,
    seller_confirmed: item.sellerConfirmedAt,
    confirmed: item.adminConfirmedAt,
    packed: item.packedAt,
    shipped: item.shippedAt,
    delivered: item.deliveredAt
  };

  return dates[status] || null;
}

// ==========================================
// STATUS BADGE
// ==========================================

function StatusBadge({ status, children }) {
  const cssStatus =
    status === "awaiting_admin" ||
    status === "seller_confirmed"
      ? "pending"
      : status === "rejected"
        ? "cancelled"
        : status || "pending";

  return (
    <span
      className={`mo-status mo-status-${cssStatus}`}
    >
      {children || formatStatus(status)}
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
      <div className="od-product-placeholder">
        Craft&Co
      </div>
    );
  }

  return (
    <img
      className="od-product-image"
      src={imageUrl}
      alt={item.name || "Ordered product"}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

// ==========================================
// SHIPMENT TIMELINE
// ==========================================

function ShipmentTimeline({
  item,
  createdAt
}) {
  const status = getTimelineStatus(item);

  if (status === "cancelled") {
    return (
      <div className="od-cancelled">
        <strong>Order item cancelled</strong>

        <p>
          This product will not proceed
          to shipment.
        </p>

        {item.cancelledAt && (
          <p>
            Cancelled on:{" "}
            {formatDateTime(item.cancelledAt)}
          </p>
        )}

        {item.cancellationReason && (
          <p>
            Reason: {item.cancellationReason}
          </p>
        )}
      </div>
    );
  }

  if (status === "rejected") {
    return (
      <div className="od-cancelled">
        <strong>Order approval unsuccessful</strong>

        <p>
          This item has not been approved
          for fulfillment.
        </p>
      </div>
    );
  }

  const currentIndex = STEPS.findIndex(
    (step) => step.status === status
  );

  if (currentIndex === -1) {
    return (
      <p className="sub">
        Shipment status is currently unavailable.
      </p>
    );
  }

  const legacyOrder =
    ["confirmed", "packed", "shipped", "delivered"]
      .includes(item.status) &&
    (
      item.sellerConfirmation !== "confirmed" ||
      item.adminConfirmation !== "confirmed"
    );

  return (
    <div className="od-timeline">

      {legacyOrder && (
        <p className="sub">
          Some confirmation records are
          unavailable for this existing order.
        </p>
      )}

      {STEPS.map((step, index) => {
        const missingConfirmation =
          (
            step.status === "seller_confirmed" &&
            item.sellerConfirmation !== "confirmed"
          ) ||
          (
            step.status === "confirmed" &&
            item.adminConfirmation !== "confirmed"
          );

        const recordUnavailable =
          legacyOrder && missingConfirmation;

        const completed =
          index <= currentIndex &&
          !recordUnavailable;

        const current =
          index === currentIndex;

        const stepDate = getStepDate(
          item,
          step.status,
          createdAt
        );

        return (
          <div
            key={step.status}
            aria-current={
              current ? "step" : undefined
            }
            className={[
              "od-timeline-step",
              completed ? "completed" : "",
              current ? "current" : ""
            ].filter(Boolean).join(" ")}
          >
            <div className="od-step-marker">
              {completed ? "✓" : ""}
            </div>

            <div className="od-step-content">

              <strong>{step.title}</strong>

              <p>
                {recordUnavailable
                  ? "Confirmation record unavailable"
                  : completed
                    ? step.description
                    : "Awaiting update"}
              </p>

              {completed && stepDate && (
                <small className="sub">
                  {formatDateTime(stepDate)}
                </small>
              )}

              {current && (
                <span className="od-current-label">
                  Current status
                </span>
              )}

            </div>
          </div>
        );
      })}

    </div>
  );
}

// ==========================================
// ORDER PROGRESS MESSAGE
// ==========================================

function OrderProgressMessage({ item }) {
  const status = getItemDisplayStatus(item);

  const messages = {
    pending:
      "Your order is waiting for seller confirmation.",

    awaiting_admin:
      "The seller has accepted your order. Final approval is pending.",

    confirmed:
      "Your order is confirmed. The seller will prepare your product.",

    packed:
      "Your product has been packed and is being prepared for dispatch.",

    shipped:
      "Your product has been dispatched.",

    delivered:
      "Your product has been delivered successfully."
  };

  if (!messages[status]) {
    return null;
  }

  return (
    <div className="od-payment-notice">
      {messages[status]}
    </div>
  );
}

// ==========================================
// INDIVIDUAL PRODUCT SHIPMENT
// ==========================================

function ShipmentCard({
  item,
  createdAt,
  orderId,
  customerToken,
  returnEligibility,
  onReturnSubmitted
}) {
  const trackingUrl = safeTrackingUrl(
    item.trackingUrl
  );

  const displayStatus =
    getItemDisplayStatus(item);

  const variantText = Object.entries(
    item.variantAttributes || {}
  )
    .map(([name, value]) => `${name}: ${value}`)
    .join(" · ");

  const trackingAvailable =
    ["packed", "shipped", "delivered"]
      .includes(item.status);

  return (
    <article className="od-shipment-card">

      {/* PRODUCT HEADER */}

      <div className="od-shipment-header">

        <ProductImage item={item} />

        <div className="od-product-info">

          <h3>{item.name}</h3>

          {variantText && (
            <p>{variantText}</p>
          )}

          {item.sku && (
            <p>SKU: {item.sku}</p>
          )}

          <p>
            Sold by {item.sellerName || "Seller"}
          </p>

          <p>Quantity: {item.quantity}</p>

          <strong>
            {inr(
              item.subtotal ??
              item.price * item.quantity
            )}
          </strong>

        </div>

        <StatusBadge status={displayStatus} />

      </div>

      {/* SHIPMENT BODY */}

      <div className="od-shipment-body">

        <h3>Order progress</h3>

        <OrderProgressMessage item={item} />

        <ShipmentTimeline
          item={item}
          createdAt={createdAt}
        />

        {/* TRACKING INFORMATION */}

        {trackingAvailable && (
          <div className="od-tracking-box">

            <div>
              <span className="od-label">
                TRACKING NUMBER
              </span>

              <strong>
                {item.trackingNumber ||
                  "Not available yet"}
              </strong>

              {!item.trackingNumber && (
                <p className="sub">
                  Tracking information will appear
                  when the seller provides it.
                </p>
              )}
            </div>

            {trackingUrl && (
              <a
                href={trackingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="od-track-button"
              >
                Track shipment ↗
              </a>
            )}

          </div>
        )}

        {item.status === "delivered" && (
          <ReturnOptions
            item={item}
            orderId={orderId}
            customerToken={customerToken}
            eligibility={returnEligibility}
            onSubmitted={onReturnSubmitted}
          />
        )}

      </div>

    </article>
  );
}

const RETURN_REASON_LABELS = {
  damaged: "Item arrived damaged",
  defective: "Item is defective",
  wrong_product: "Received a different product",
  not_as_described: "Item is not as described",
  missing_parts: "Parts or accessories are missing",
  other: "Other issue"
};

const RETURN_STATUS_LABELS = {
  requested: "Request submitted",
  seller_reviewed: "Seller accepted · awaiting admin review",
  approved: "Request approved",
  rejected: "Request declined",
  pickup_scheduled: "Pickup scheduled",
  picked_up: "Item picked up",
  received: "Item received for inspection",
  inspected: "Item inspected · refund pending",
  refund_initiated: "Refund initiated",
  refunded: "Refund successful",
  replacement_processing: "Replacement is being prepared",
  replacement_shipped: "Replacement shipped",
  replacement_delivered: "Replacement delivered",
  cancelled: "Request cancelled"
};

function ReturnOptions({
  item,
  orderId,
  customerToken,
  eligibility,
  onSubmitted
}) {
  const [open, setOpen] = useState(false);
  const [requestType, setRequestType] = useState("return");
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [request, setRequest] = useState(null);
  const existing = eligibility?.existingRequest || request;

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const result = await createReturnRequest(customerToken, {
        orderId,
        orderItemId: item._id,
        requestType,
        reason,
        description
      });
      setRequest(result.returnRequest);
      setOpen(false);
      onSubmitted?.();
    } catch (err) {
      setError(err.message || "Unable to submit your request.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="od-return-box" aria-label="Return or replacement">
      <div className="od-return-heading">
        <div>
          <strong>Need help with this item?</strong>
          <p>Request a return for a refund or ask for a replacement.</p>
        </div>
        {eligibility?.eligible && !existing && (
          <span className="od-return-window">7-day return window</span>
        )}
      </div>

      {existing ? (
        <div className="od-return-existing" role="status">
          <span>{existing.requestType === "replacement" ? "Replacement" : "Return"} request</span>
          <strong>{RETURN_STATUS_LABELS[existing.status] || "Request submitted"}</strong>
          {existing.returnNumber && <small>Request #{existing.returnNumber}</small>}
          {existing.refundStatus === "completed" && <small>Refund successful. View the completed amount and transaction details in Order Returns.</small>}
          {existing.sellerNote && <small>Seller update: {existing.sellerNote}</small>}
          {existing.adminNote && <small>Admin update: {existing.adminNote}</small>}
          <Link to="/account/returns" className="od-return-history-link">View all updates in Order Returns</Link>
        </div>
      ) : eligibility?.eligible ? (
        <>
          <p className="od-return-amount">
            Refund amount: <strong>{inr(eligibility.maxRefundAmount)}</strong>
            <span> (shipping charges are excluded)</span>
          </p>
          {!open ? (
            <div className="od-return-actions">
              <button type="button" className="od-return-primary" onClick={() => { setRequestType("return"); setOpen(true); }}>
                Return for refund
              </button>
              <button type="button" className="od-return-secondary" onClick={() => { setRequestType("replacement"); setOpen(true); }}>
                Get a replacement
              </button>
            </div>
          ) : (
            <form className="od-return-form" onSubmit={submit}>
              <fieldset>
                <legend>Choose what you need</legend>
                <label>
                  <input type="radio" name={`requestType-${item._id}`} value="return" checked={requestType === "return"} onChange={() => setRequestType("return")} />
                  Return this item for a refund
                </label>
                <label>
                  <input type="radio" name={`requestType-${item._id}`} value="replacement" checked={requestType === "replacement"} onChange={() => setRequestType("replacement")} />
                  Replace this item
                </label>
              </fieldset>
              <label className="od-return-field">
                Reason for request
                <select value={reason} onChange={event => setReason(event.target.value)} required>
                  <option value="">Select a reason</option>
                  {Object.entries(RETURN_REASON_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              {reason === "other" && (
                <label className="od-return-field">
                  Tell us what happened
                  <textarea value={description} onChange={event => setDescription(event.target.value)} minLength={10} maxLength={1000} required rows={3} placeholder="Please describe the issue (at least 10 characters)." />
                </label>
              )}
              {error && <p className="od-return-error" role="alert">{error}</p>}
              <div className="od-return-form-actions">
                <button type="button" className="od-return-secondary" disabled={submitting} onClick={() => { setOpen(false); setError(""); }}>Cancel</button>
                <button type="submit" className="od-return-primary" disabled={submitting || !reason || (reason === "other" && description.trim().length < 10)}>
                  {submitting ? "Submitting..." : `Submit ${requestType === "return" ? "return" : "replacement"} request`}
                </button>
              </div>
            </form>
          )}
        </>
      ) : (
        <p className="od-return-unavailable" role={eligibility ? "status" : undefined}>
          {eligibility?.reason || "Checking return and replacement options..."}
        </p>
      )}
    </section>
  );
}
// ==========================================
// DELIVERY ADDRESS
// ==========================================

function DeliveryAddress({ address }) {
  return (
    <section className="od-panel">
      <h2>Delivery address</h2>

      {!address ? (
        <p className="sub">
          Delivery address is unavailable.
        </p>
      ) : (
        <>
          <div className="od-info-row">
            <span>Full name</span>
            <strong>
              {address.name || "Unavailable"}
            </strong>
          </div>

          <div className="od-info-row">
            <span>Mobile number</span>
            <strong>
              {address.phone || "Unavailable"}
            </strong>
          </div>

          <div className="od-info-row">
            <span>Address</span>
            <strong
              style={{
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere"
              }}
            >
              {address.address || "Unavailable"}
            </strong>
          </div>

          <div className="od-info-row">
            <span>Pincode</span>
            <strong>
              {address.pincode || "Unavailable"}
            </strong>
          </div>
        </>
      )}
    </section>
  );
}
// ==========================================
// PAYMENT INFORMATION
// ==========================================

function PaymentInformation({ order }) {
  const payment = getPaymentInformation(order);

  const methods = {
    online: "Online payment",
    cod: "Cash on delivery",
    unpaid: "Payment not selected"
  };

  return (
    <section className="od-panel">
      <h2>Payment information</h2>

      <div className="od-info-row">
        <span>Payment method</span>
        <strong>
          {methods[order.paymentMethod] || "Unknown"}
        </strong>
      </div>

      <div className="od-info-row">
        <span>Payment status</span>

        <StatusBadge
          status={
            payment.verified
              ? "paid"
              : order.paymentStatus === "paid"
                ? "pending"
                : order.paymentStatus
          }
        >
          {payment.label}
        </StatusBadge>
      </div>

      {payment.verified &&
        payment.collectedAmount !== null && (
          <div className="od-info-row">
            <span>Amount collected</span>
            <strong>
              {inr(payment.collectedAmount)}
            </strong>
          </div>
        )}

      {payment.verified && payment.collectedAt && (
        <div className="od-info-row">
          <span>Payment collected on</span>
          <strong>
            {formatDateTime(payment.collectedAt)}
          </strong>
        </div>
      )}

      {payment.verified && payment.verifiedAt && (
        <div className="od-info-row">
          <span>Payment verified on</span>
          <strong>
            {formatDateTime(payment.verifiedAt)}
          </strong>
        </div>
      )}

      {payment.message && (
        <div className="od-payment-notice">
          {payment.message}
        </div>
      )}
    </section>
  );
}
// ==========================================
// ORDER PRICE BREAKDOWN
// ==========================================

function PriceBreakdown({ order }) {
  const payment = getPaymentInformation(order);

  return (
    <section className="od-panel">
      <h2>Price details</h2>

      <div className="od-info-row">
        <span>Original items before GST</span>
        <strong>{inr(order.subtotal)}</strong>
      </div>

      <div className="od-info-row">
        <span>Original GST</span>
        <strong>{inr(order.gst || 0)}</strong>
      </div>

      <div className="od-info-row">
        <span>Original shipping</span>
        <strong>
          {Number(order.shipping) === 0
            ? "Free"
            : inr(order.shipping)}
        </strong>
      </div>

      {payment.hasCancelledItems && (
        <>
          <div className="od-info-row">
            <span>Original order total</span>
            <strong>
              {payment.originalTotal !== null
                ? inr(payment.originalTotal)
                : "Unavailable"}
            </strong>
          </div>

          <div className="od-info-row">
            <span>Cancellation reduction</span>

            <strong style={{ color: "#166534" }}>
              {payment.cancelledAmount !== null
                ? `−${inr(payment.cancelledAmount)}`
                : "Under review"}
            </strong>
          </div>
        </>
      )}

      <div className="od-total">
        <span>
          {payment.hasCancelledItems
            ? "Revised order total"
            : "Order total"}
        </span>

        <strong>
          {payment.finalTotal !== null
            ? inr(payment.finalTotal)
            : "Under review"}
        </strong>
      </div>

      {payment.adjustmentPending && (
        <p className="sub">
          Cancellation adjustments are awaiting
          confirmation. Please contact support
          for the final payment amount.
        </p>
      )}

      {payment.verified && (
        <div className="od-payment-notice">
          Payment verified successfully.
        </div>
      )}

      {payment.allCancelled &&
        payment.finalTotal === 0 &&
        order.paymentStatus === "pending" && (
          <div className="od-payment-notice">
            Order cancelled. No payment required.
          </div>
        )}
    </section>
  );
}
// ==========================================
// MAIN ORDER DETAILS PAGE
// ==========================================

export default function OrderDetails() {
  const { id } = useParams();

  const {
    customerToken,
    isLoggedIn,
    authLoading,
    logout
  } = useStore();

  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const [refreshing, setRefreshing] =
    useState(false);

  const [refreshError, setRefreshError] =
    useState("");
  const [returnEligibility, setReturnEligibility] = useState({});
  const [returnRefresh, setReturnRefresh] = useState(0);

  const currentResult =
    result?.token === customerToken &&
    result?.id === id;

  const order = currentResult
    ? result.order
    : null;

  const error = currentResult
    ? result.error
    : "";

  const loading =
    authLoading ||
    !currentResult ||
    (
      !order &&
      result?.retry !== retry
    );

  useEffect(() => {
    if (!order?._id || !customerToken || authLoading) {
      setReturnEligibility({});
      return;
    }

    const controller = new AbortController();
    const token = customerToken;

    let requestRunning = false;

    async function refreshEligibility() {
      if (requestRunning || controller.signal.aborted) return;
      requestRunning = true;
      try {
        const data = await getOrderReturnEligibility(token, order._id, controller.signal);
        if (getCustomerToken() !== token) return;
        const next = {};
        (data.items || []).forEach(entry => {
          next[entry.orderItemId] = entry;
        });
        setReturnEligibility(next);
      } catch (err) {
        if (!controller.signal.aborted && getCustomerToken() === token) {
          const unavailable = {};
          (order.items || []).forEach(item => {
            if (item.status === "delivered") {
              unavailable[item._id] = {
                eligible: false,
                reason: err.message || "Return options are temporarily unavailable. Please try again."
              };
            }
          });
          setReturnEligibility(unavailable);
        }
      } finally {
        requestRunning = false;
      }
    }

    refreshEligibility();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refreshEligibility();
    }, 15000);

    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [order?._id, customerToken, authLoading, returnRefresh]);

  // ========================================
  // FETCH AUTHENTICATED CUSTOMER ORDER
  // ========================================

  useEffect(() => {
    if (
      authLoading ||
      !customerToken ||
      !isLoggedIn
    ) {
      setResult(null);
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

    async function loadOrder(silent = false) {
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
        const data = await getCustomerOrder(
          token,
          id,
          controller.signal
        );

        if (!isCurrent()) return;

        if (
          !data ||
          !Array.isArray(data.items)
        ) {
          throw new Error(
            "Invalid order details response."
          );
        }

        setResult({
          token,
          id,
          retry,
          order: data,
          error: "",
          updatedAt: new Date().toISOString()
        });

        setRefreshError("");

      } catch (err) {
        if (!isCurrent()) return;

        if (err.status === 401) {
          setResult(null);
          logout();
          return;
        }

        if (
          err.status === 403 ||
          err.status === 404
        ) {
          setResult({
            token,
            id,
            retry,
            order: null,
            error:
              "Order not found or access denied."
          });

          return;
        }

        const message =
          err.message ||
          "Unable to load order details.";

        setResult((previous) => {
          if (
            previous?.token === token &&
            previous?.id === id &&
            previous?.order
          ) {
            return previous;
          }

          return {
            token,
            id,
            retry,
            order: null,
            error: message
          };
        });

        setRefreshError(message);

      } finally {
        requestRunning = false;

        if (isCurrent()) {
          setRefreshing(false);
        }
      }
    }

    loadOrder();

    // Refresh order progress every 15 seconds.

    const timer = setInterval(() => {
      if (
        document.visibilityState === "visible"
      ) {
        loadOrder(true);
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
    id,
    retry,
    logout
  ]);

  // ========================================
  // AUTHENTICATION LOADING
  // ========================================

  if (authLoading) {
    return (
      <div className="wrap od-page">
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
      <div className="wrap od-page">
        <div className="mo-empty">

          <h2>Sign in to view your order</h2>

          <p>
            Your order details are private.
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
  // LOADING STATE
  // ========================================

  if (loading) {
    return (
      <div className="wrap od-page">
        <div className="mo-empty" role="status">

          <div className="mo-spinner" />

          <h2>Loading order details</h2>

          <p>Please wait a moment...</p>

        </div>
      </div>
    );
  }

  // ========================================
  // ERROR STATE
  // ========================================

  if (error || !order) {
    return (
      <div className="wrap od-page">
        <div className="mo-empty" role="alert">

          <h2>Unable to load order</h2>

          <p>{error || "Order not found."}</p>

          <button
            type="button"
            className="btn"
            onClick={() =>
              setRetry((value) => value + 1)
            }
          >
            Try again
          </button>

          <Link
            to="/account/orders"
            className="btn out"
          >
            Back to My Orders
          </Link>

        </div>
      </div>
    );
  }

  const displayStatus =
    getOrderDisplayStatus(order);
const payment = getPaymentInformation(order);
  // ========================================
  // MAIN PAGE UI
  // ========================================

  return (
    <main className="wrap od-page">

      {/* BREADCRUMB */}

      <nav
        className="mo-breadcrumb"
        aria-label="Breadcrumb"
      >
        <Link to="/">Home</Link>
        <span>/</span>

        <Link to="/account">My Account</Link>
        <span>/</span>

        <Link to="/account/orders">
          My Orders
        </Link>

        <span>/</span>
        <span>Order Details</span>
      </nav>

      {/* PAGE HEADING */}

      <section className="od-heading">

        <div>
          <span className="mo-eyebrow">
            YOUR CRAFT&CO PURCHASE
          </span>

          <h1>Order Details</h1>

          <p>
            Track your products and view
            your purchase information.
          </p>
        </div>

        <Link
          to="/account/orders"
          className="mo-back-button"
        >
          ← Back to orders
        </Link>

      </section>

      {/* ORDER OVERVIEW */}

      <section className="od-overview">

        <div>
          <span className="od-label">
            ORDER NUMBER
          </span>

          <strong>
            #{order.orderNumber}
          </strong>
        </div>

        <div>
          <span className="od-label">
            ORDER PLACED
          </span>

          <strong>
            {formatDate(order.createdAt)}
          </strong>
        </div>

        <div>
          <span className="od-label">
            ORDER TOTAL
          </span>

          <strong>
  {payment.finalTotal !== null
    ? inr(payment.finalTotal)
    : "Under review"}
</strong>
        </div>

        <div>
          <span className="od-label">
            ORDER STATUS
          </span>

          <StatusBadge status={displayStatus} />
        </div>

      </section>

      {/* MAIN LAYOUT */}

      <div className="od-layout">

        {/* PRODUCT SHIPMENTS */}

        <section className="od-shipments">

          <div className="od-section-heading">

            <h2>Products & shipments</h2>

            <button
              type="button"
              className="mo-refresh-button"
              disabled={refreshing}
              onClick={() =>
                {
                  setRetry((value) => value + 1);
                  setReturnRefresh(value => value + 1);
                }
              }
            >
              {refreshing
                ? "Refreshing..."
                : "↻ Refresh"}
            </button>

          </div>

          <p className="od-section-description">
            Products from different sellers may
            arrive separately.
          </p>

          {result?.updatedAt && (
            <p className="sub">
              Last updated:{" "}
              {formatDateTime(result.updatedAt)}
            </p>
          )}

          {refreshError && (
            <p className="sub" role="status">
              Unable to refresh order progress.
              Showing the last available information.
            </p>
          )}

          {order.items.map((item, index) => (
            <ShipmentCard
              key={
                item._id ||
                `${item.productId}-${item.variantId || ""}-${index}`
              }
              item={item}
              createdAt={order.createdAt}
              orderId={order._id}
              customerToken={customerToken}
              returnEligibility={returnEligibility[item._id]}
              onReturnSubmitted={() => setReturnRefresh(value => value + 1)}
            />
          ))}

        </section>

        {/* ORDER INFORMATION SIDEBAR */}

        <aside className="od-sidebar">

          <DeliveryAddress
            address={order.deliveryAddress}
          />

          <PaymentInformation order={order} />

          <PriceBreakdown order={order} />

        </aside>

      </div>

      {/* BOTTOM NAVIGATION */}

      <section className="od-bottom">

        <div>
          <h3>
            Thank you for shopping with Craft&Co
          </h3>

          <p>
            Supporting independent makers and
            handmade craftsmanship.
          </p>
        </div>

        <Link to="/shop" className="btn">
          Continue shopping
        </Link>

      </section>

    </main>
  );
}
