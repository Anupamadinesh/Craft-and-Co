
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import {
  Link,
  useParams,
  useSearchParams
} from "react-router-dom";

import { useAuth } from "../context/AuthContext.jsx";
import Table from "../components/Table.jsx";
import { getImageUrl } from "../utils/imageURL.JS";

import "./Orders.css";

// ==========================================
// CONSTANTS
// ==========================================

const PAGE_SIZE = 10;

const NEXT_STATUSES = {
  pending: [],
  confirmed: ["packed"],
  packed: ["shipped"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: []
};

const STATUS_LABELS = {
  pending: "New order",
  awaiting_admin: "Awaiting approval",
  confirmed: "Confirmed",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  rejected: "Rejected",
  processing: "Processing",
  mixed: "Mixed status"
};

const STATUS_FILTERS = [
  "pending",
  "awaiting_admin",
  "confirmed",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
  "rejected",
  "mixed"
];

const PAYMENT_STATUSES = [
  "pending",
  "paid",
  "failed",
  "refunded"
];

const ACTION_LABELS = {
  packed: "Mark as packed",
  shipped: "Mark as shipped",
  delivered: "Mark as delivered"
};

// ==========================================
// GENERAL HELPERS
// ==========================================

function getItems(order) {
  return Array.isArray(order?.items)
    ? order.items
    : [];
}

function getActiveItems(items) {
  return items.filter(
    (item) => item.status !== "cancelled"
  );
}

function formatMoney(value) {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(Number(value))
  ) {
    return "—";
  }

  return `₹${Number(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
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
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function variantLabel(item) {
  return Object.entries(
    item.variantAttributes || {}
  )
    .map(([name, value]) => `${name}: ${value}`)
    .join(" · ");
}

function validTrackingUrl(value) {
  const text = String(value || "").trim();

  if (!text) return true;

  try {
    const url = new URL(text);

    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function itemKey(item, index) {
  return (
    item._id ||
    `${item.productId}-${item.variantId}-${index}`
  );
}

// ==========================================
// PAYMENT HELPERS
// ==========================================

function canFulfillOrder(order) {
  if (typeof order.paymentEligible === "boolean") {
    return order.paymentEligible;
  }

  if (order.paymentMethod === "online") {
    return order.paymentStatus === "paid";
  }

  if (order.paymentMethod === "cod") {
    return ["pending", "paid"].includes(
      order.paymentStatus
    );
  }

  return false;
}

function paymentBlockReason(order) {
  if (order.paymentBlockReason) {
    return order.paymentBlockReason;
  }

  if (
    ["failed", "refunded"].includes(
      order.paymentStatus
    )
  ) {
    return `Payment is ${order.paymentStatus}. Fulfillment is blocked.`;
  }

  if (
    order.paymentMethod === "online" &&
    order.paymentStatus !== "paid"
  ) {
    return "Online payment must be verified before processing.";
  }

  if (
    !order.paymentMethod ||
    order.paymentMethod === "unpaid"
  ) {
    return "No valid payment method is recorded.";
  }

  return "Payment is not eligible for fulfillment.";
}

function paymentMethodLabel(method, compact = false) {
  if (method === "cod") {
    return compact ? "COD" : "Cash on delivery";
  }

  if (method === "online") {
    return compact ? "Online" : "Online payment";
  }

  if (method === "unpaid") {
    return "Not selected";
  }

  return "Unknown";
}

function getPaymentDisplay(order) {
  const items = getItems(order);
  const activeItems = getActiveItems(items);

  const allCancelled =
    items.length > 0 &&
    activeItems.length === 0;

  const allDelivered =
    activeItems.length > 0 &&
    activeItems.every(
      (item) => item.status === "delivered"
    );

  if (order.paymentStatus === "refunded") {
    return {
      status: "refunded",
      label: "Refunded",
      message: "Payment has been refunded."
    };
  }

  if (order.paymentStatus === "failed") {
    return {
      status: "failed",
      label: "Failed",
      message: "Payment was unsuccessful."
    };
  }

  if (order.paymentStatus === "paid") {
    const verified =
      order.paymentVerified === true ||
      (
        order.paymentMethod === "online" &&
        order.paymentVerified !== false
      );

    return verified
      ? {
          status: "paid",
          label: "Paid",
          message: "Customer payment is verified."
        }
      : {
          status: "pending",
          label: "Under review",
          message:
            "Payment is recorded but verification is incomplete."
        };
  }

  if (
    allCancelled &&
    order.paymentMethod === "cod" &&
    order.paymentStatus === "pending"
  ) {
    return {
      status: "cancelled",
      label: "Not required",
      message:
        "All your items are cancelled. No collection is required for these items."
    };
  }

  if (
    order.paymentMethod === "cod" &&
    order.paymentStatus === "pending"
  ) {
    return {
      status: "pending",
      label: "Pending",
      message: allDelivered
        ? "Your shipment is delivered. Order payment confirmation is pending."
        : "Payment will be collected on delivery."
    };
  }

  return {
    status: "pending",
    label: "Pending",
    message: "Awaiting payment confirmation."
  };
}

// ==========================================
// ORDER PRICING
// Seller items only, not full customer total
// ==========================================

function getOrderPricing(order) {
  const items = getItems(order);

  const activeItems = getActiveItems(items);

  const cancelledItems = items.filter(
    (item) => item.status === "cancelled"
  );

  const sumItems = (list) => {
    if (
      list.some(
        (item) =>
          item.subtotal === null ||
          item.subtotal === undefined ||
          !Number.isFinite(Number(item.subtotal)) ||
          Number(item.subtotal) < 0
      )
    ) {
      return null;
    }

    return (
      Math.round(
        list.reduce(
          (sum, item) =>
            sum + Number(item.subtotal),
          0
        ) * 100
      ) / 100
    );
  };

  const originalTotal = sumItems(items);
  const activeTotal = sumItems(activeItems);
  const cancelledTotal = sumItems(cancelledItems);

  return {
    originalTotal,
    activeTotal,
    cancelledTotal,
    hasCancelledItems: cancelledItems.length > 0
  };
}

// ==========================================
// ORDER STATUS HELPERS
// ==========================================

function hasRequiredConfirmations(item) {
  return (
    item.sellerConfirmation === "confirmed" &&
    item.adminConfirmation === "confirmed"
  );
}

function getDisplayStatus(item) {
  const status = item.status || "pending";

  if (
    ["cancelled", "shipped", "delivered"].includes(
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

  if (
    status === "pending" &&
    item.sellerConfirmation === "confirmed" &&
    item.adminConfirmation !== "confirmed"
  ) {
    return "awaiting_admin";
  }

  return status;
}

function getOrderDisplayStatus(order) {
  const items = getItems(order);
  const activeItems = getActiveItems(items);

  if (!items.length) {
    return order.orderStatus || "pending";
  }

  if (!activeItems.length) {
    return "cancelled";
  }

  const statuses = [
    ...new Set(activeItems.map(getDisplayStatus))
  ];

  if (statuses.length === 1) {
    return statuses[0];
  }

  return "mixed";
}

function serverAllowsAction(item, action) {
  if (!Array.isArray(item.availableActions)) {
    return true;
  }

  return item.availableActions.includes(action);
}

function canSellerConfirm(order, items) {
  const activeItems = getActiveItems(items);

  if (
    !canFulfillOrder(order) ||
    !activeItems.length
  ) {
    return false;
  }

  const pendingItems = activeItems.filter(
    (item) =>
      item.sellerConfirmation !== "confirmed"
  );

  return (
    pendingItems.length > 0 &&
    pendingItems.every(
      (item) =>
        (item.status || "pending") === "pending" &&
        (item.sellerConfirmation || "pending") ===
          "pending" &&
        (item.adminConfirmation || "pending") ===
          "pending" &&
        serverAllowsAction(item, "seller_confirm")
    )
  );
}

function isAwaitingAdmin(items) {
  return getActiveItems(items).some(
    (item) =>
      item.sellerConfirmation === "confirmed" &&
      (item.adminConfirmation || "pending") ===
        "pending" &&
      (item.status || "pending") === "pending"
  );
}

function allowedStatuses(order, items) {
  const activeItems = getActiveItems(items);

  if (
    !activeItems.length ||
    !canFulfillOrder(order)
  ) {
    return [];
  }

  return ["packed", "shipped", "delivered"].filter(
    (target) => {
      const changingItems = activeItems.filter(
        (item) => item.status !== target
      );

      if (!changingItems.length) {
        return false;
      }

      return changingItems.every((item) => {
        const current = item.status || "pending";

        return (
          hasRequiredConfirmations(item) &&
          NEXT_STATUSES[current]?.includes(target) &&
          serverAllowsAction(item, target)
        );
      });
    }
  );
}

function canCancelOrder(order, items) {
  const activeItems = getActiveItems(items);

  if (
    order.paymentStatus === "paid" ||
    order.paymentStatus === "refunded" ||
    order.paymentVerified === true
  ) {
    return false;
  }

  return (
    activeItems.length > 0 &&
    activeItems.every(
      (item) =>
        ["pending", "confirmed", "packed"].includes(
          item.status || "pending"
        ) &&
        serverAllowsAction(item, "cancelled")
    )
  );
}

function canEditTracking(order, items) {
  return (
    canFulfillOrder(order) &&
    items.some(
      (item) =>
        ["packed", "shipped"].includes(item.status) &&
        hasRequiredConfirmations(item)
    )
  );
}

function canShipOrder(items) {
  const activeItems = getActiveItems(items);

  return (
    activeItems.length > 0 &&
    activeItems.every(
      (item) =>
        item.status === "shipped" ||
        (
          item.status === "packed" &&
          hasRequiredConfirmations(item) &&
          Boolean(
            String(item.trackingNumber || "").trim()
          )
        )
    )
  );
}

// ==========================================
// STATUS BADGE
// ==========================================

function StatusBadge({ status, children }) {
  const cssStatus =
    status === "awaiting_admin"
      ? "pending"
      : status;

  return (
    <span
      className={`order-status order-status-${cssStatus}`}
    >
      {children || STATUS_LABELS[status] || status}
    </span>
  );
}

// ==========================================
// PRODUCT IMAGE
// ==========================================

function OrderProductImage({
  item,
  detail = false
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [item.img]);

  const extraClass = detail
    ? " order-detail-image"
    : "";

  if (!item.img || failed) {
    return (
      <span
        className={`order-product-placeholder${extraClass}`}
        aria-hidden="true"
      >
        No image
      </span>
    );
  }

  return (
    <img
      className={`order-product-image${extraClass}`}
      src={getImageUrl(item.img)}
      alt={item.name || "Product"}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

// ==========================================
// PRODUCT PREVIEW — ORDERS LIST
// ==========================================

function ProductPreview({ items }) {
  if (!items.length) {
    return <span className="muted">No products</span>;
  }

  const item = items[0];

  const quantity = items.reduce(
    (sum, product) =>
      sum + (Number(product.quantity) || 0),
    0
  );

  return (
    <div className="order-product-list">
      <div className="order-product-entry">
        <OrderProductImage item={item} />

        <span className="order-product-copy">
          <strong>{item.name}</strong>

          <small>
            {quantity} {quantity === 1 ? "unit" : "units"}
          </small>

          {items.length > 1 && (
            <small className="order-more-products">
              +{items.length - 1} more{" "}
              {items.length === 2
                ? "product"
                : "products"}
            </small>
          )}
        </span>
      </div>
    </div>
  );
}

// ==========================================
// ORDER PROGRESS
// ==========================================

function OrderProgress({ order }) {
  const items = getItems(order);
  const activeItems = getActiveItems(items);

  const status = getOrderDisplayStatus(order);

  if (status === "cancelled") {
    return (
      <section className="seller-detail-section">
        <h2>Order progress</h2>

        <StatusBadge status="cancelled" />

        <p>All items belonging to your shop are cancelled.</p>
      </section>
    );
  }

  if (status === "rejected") {
    return (
      <section className="seller-detail-section">
        <h2>Order progress</h2>

        <StatusBadge status="rejected" />

        <p>
          This order requires administrative review.
        </p>
      </section>
    );
  }

  const every = (predicate) =>
    activeItems.length > 0 &&
    activeItems.every(predicate);

  const sellerConfirmed = every(
    (item) =>
      item.sellerConfirmation === "confirmed"
  );

  const adminConfirmed = every(
    hasRequiredConfirmations
  );

  const packed = every(
    (item) =>
      ["packed", "shipped", "delivered"].includes(
        item.status
      )
  );

  const shipped = every(
    (item) =>
      ["shipped", "delivered"].includes(item.status)
  );

  const delivered = every(
    (item) => item.status === "delivered"
  );

  const steps = [
    {
      label: "Order placed",
      done: Boolean(order.createdAt)
    },
    {
      label: "Seller confirmed",
      done: sellerConfirmed
    },
    {
      label: "Admin approved",
      done: adminConfirmed
    },
    {
      label: "Packed",
      done: packed
    },
    {
      label: "Shipped",
      done: shipped
    },
    {
      label: "Delivered",
      done: delivered
    }
  ];

  const currentIndex = steps.findIndex(
    (step) => !step.done
  );

  return (
    <section className="seller-detail-section">
      <h2>Order progress</h2>

      <div className="seller-order-progress">
        {steps.map((step, index) => (
          <div
            key={step.label}
            className={[
              "seller-progress-step",
              step.done ? "completed" : "",
              index === currentIndex
                ? "current"
                : ""
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <span className="seller-progress-dot">
              {step.done ? "✓" : index + 1}
            </span>

            <span>{step.label}</span>
          </div>
        ))}
      </div>

      {status === "mixed" && (
        <p>
          Products are at different stages.
          Progress represents completed stages
          across your active items.
        </p>
      )}
    </section>
  );
}

// ==========================================
// ORDERED PRODUCTS — DETAIL PAGE
// ==========================================

function OrderProducts({ order }) {
  const items = getItems(order);

  return (
    <section className="seller-detail-section">
      <h2>Your ordered products ({items.length})</h2>

      {!items.length && (
        <p>No products are available.</p>
      )}

      {items.map((item, index) => {
        const cancelled =
          item.status === "cancelled";

        return (
          <div
            className="seller-detail-product"
            key={itemKey(item, index)}
          >
            <OrderProductImage item={item} detail />

            <div className="seller-detail-product-copy">
              <strong>{item.name}</strong>

              {variantLabel(item) && (
                <small>{variantLabel(item)}</small>
              )}

              {item.sku && (
                <small>SKU: {item.sku}</small>
              )}

              <small>
                Quantity: {item.quantity}
                {" · "}
                Unit price: {formatMoney(item.price)}
              </small>

              <StatusBadge
                status={getDisplayStatus(item)}
              />

              {!cancelled && (
                <>
                  <small>
                    Seller confirmation:{" "}
                    {item.sellerConfirmation || "pending"}
                  </small>

                  <small>
                    Admin confirmation:{" "}
                    {item.adminConfirmation || "pending"}
                  </small>
                </>
              )}

              {item.sellerConfirmedAt && (
                <small>
                  Accepted:{" "}
                  {formatDateTime(item.sellerConfirmedAt)}
                </small>
              )}

              {item.adminConfirmedAt && (
                <small>
                  Approved:{" "}
                  {formatDateTime(item.adminConfirmedAt)}
                </small>
              )}

              {item.packedAt && (
                <small>
                  Packed:{" "}
                  {formatDateTime(item.packedAt)}
                </small>
              )}

              {item.shippedAt && (
                <small>
                  Shipped:{" "}
                  {formatDateTime(item.shippedAt)}
                </small>
              )}

              {item.deliveredAt && (
                <small>
                  Delivered:{" "}
                  {formatDateTime(item.deliveredAt)}
                </small>
              )}

              {cancelled && (
                <>
                  {item.cancelledAt && (
                    <small>
                      Cancelled:{" "}
                      {formatDateTime(item.cancelledAt)}
                    </small>
                  )}

                  <small>
                    Reason:{" "}
                    {item.cancellationReason ||
                      "Not specified"}
                  </small>
                </>
              )}
            </div>

            <div className="seller-detail-product-price">
              {cancelled ? (
                <del>{formatMoney(item.subtotal)}</del>
              ) : (
                formatMoney(item.subtotal)
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}

// ==========================================
// DELIVERY ADDRESS
// ==========================================

function DeliveryInformation({ order }) {
  const address = order.deliveryAddress || {};

  return (
    <section className="seller-detail-section">
      <h2>Customer & delivery</h2>

      <p>
        <strong>Customer</strong>
        <br />
        {address.name || "Not available"}
      </p>

      <p>
        <strong>Contact number</strong>
        <br />
        {address.phone || "Not available"}
      </p>

      <p>
        <strong>Delivery address</strong>
        <br />
        {address.address || "Not available"}
      </p>

      <p>
        <strong>Pincode</strong>
        <br />
        {address.pincode || "Not available"}
      </p>
    </section>
  );
}

// ==========================================
// PAYMENT INFORMATION
// ==========================================

function PaymentInformation({ order }) {
  const payment = getPaymentDisplay(order);
  const pricing = getOrderPricing(order);

  return (
    <section className="seller-detail-section">
      <h2>Payment summary</h2>

      <p>
        <strong>Payment method</strong>
        <br />
        {paymentMethodLabel(order.paymentMethod)}
      </p>

      <StatusBadge status={payment.status}>
        {payment.label}
      </StatusBadge>

      <p>{payment.message}</p>

      {order.paymentVerifiedAt &&
        order.paymentVerified === true && (
          <p>
            Verified:{" "}
            {formatDateTime(order.paymentVerifiedAt)}
          </p>
        )}

      <div
        style={{
          borderTop: "1px solid #e4ebe6",
          marginTop: 16,
          paddingTop: 12
        }}
      >
        {pricing.hasCancelledItems && (
          <>
            <p>
              Original items total:{" "}
              <strong>
                {formatMoney(pricing.originalTotal)}
              </strong>
            </p>

            <p>
              Cancelled items:{" "}
              <strong>
                {formatMoney(pricing.cancelledTotal)}
              </strong>
            </p>
          </>
        )}

        <p
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: 12
          }}
        >
          <strong>Your items total</strong>

          <strong>
            {formatMoney(pricing.activeTotal)}
          </strong>
        </p>

        <small className="muted">
          Includes your active products only.
          Seller payout is calculated separately.
        </small>
      </div>
    </section>
  );
}

// ==========================================
// TRACKING INFORMATION
// ==========================================

function TrackingInformation({
  order,
  pageBusy,
  onSave
}) {
  const items = getItems(order);

  const trackingItem =
    items.find(
      (item) =>
        ["packed", "shipped"].includes(item.status) &&
        hasRequiredConfirmations(item)
    ) ||
    items.find((item) => item.trackingNumber) ||
    {};

  const [draft, setDraft] = useState(null);

  const editable = canEditTracking(order, items);

  const tracking = draft || {
    trackingNumber:
      trackingItem.trackingNumber || "",
    trackingUrl:
      trackingItem.trackingUrl || ""
  };

  const numberValid =
    Boolean(tracking.trackingNumber.trim()) &&
    tracking.trackingNumber.trim().length <= 100;

  const urlValid =
    tracking.trackingUrl.trim().length <= 2048 &&
    validTrackingUrl(tracking.trackingUrl);

  async function saveTracking(event) {
    event.preventDefault();

    if (
      pageBusy ||
      !editable ||
      !numberValid ||
      !urlValid
    ) {
      return;
    }

    const saved = await onSave(
      order,
      tracking.trackingNumber,
      tracking.trackingUrl
    );

    if (saved) {
      setDraft(null);
    }
  }

  const recordedTracking = items.filter(
    (item) => item.trackingNumber
  );

  return (
    <section className="seller-detail-section">
      <h2>Shipment & tracking</h2>

      {recordedTracking.length > 0 ? (
        recordedTracking.map((item, index) => (
          <div key={itemKey(item, index)}>
            <p>
              <strong>{item.name}</strong>
              <br />
              Tracking number: {item.trackingNumber}
            </p>

            {item.trackingUrl &&
              validTrackingUrl(item.trackingUrl) && (
                <a
                  href={item.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="seller-order-back"
                >
                  Track shipment ↗
                </a>
              )}
          </div>
        ))
      ) : (
        <p>
          No tracking information recorded.
        </p>
      )}

      {editable ? (
        <form
          className="seller-tracking-controls"
          onSubmit={saveTracking}
        >
          <label>
            Tracking number

            <input
              className="field"
              value={tracking.trackingNumber}
              maxLength={100}
              disabled={pageBusy}
              placeholder="Enter tracking number"
              onChange={(event) =>
                setDraft({
                  ...tracking,
                  trackingNumber: event.target.value
                })
              }
            />
          </label>

          <label>
            Tracking URL (optional)

            <input
              className="field"
              type="url"
              value={tracking.trackingUrl}
              maxLength={2048}
              disabled={pageBusy}
              placeholder="https://..."
              onChange={(event) =>
                setDraft({
                  ...tracking,
                  trackingUrl: event.target.value
                })
              }
            />
          </label>

          {!urlValid && (
            <small className="seller-order-warning">
              Enter a valid HTTPS tracking URL.
            </small>
          )}

          <button
            type="submit"
            className="btn sm"
            disabled={
              pageBusy ||
              !numberValid ||
              !urlValid
            }
          >
            {pageBusy ? "Please wait..." : "Save tracking"}
          </button>
        </form>
      ) : (
        !recordedTracking.length && (
          <small className="muted">
            Tracking can be added after the order
            is packed and approved.
          </small>
        )
      )}
    </section>
  );
}

// ==========================================
// ORDER ACTIONS
// ==========================================

function OrderActions({
  order,
  pageBusy,
  onConfirm,
  onUpdateStatus
}) {
  const items = getItems(order);
  const activeItems = getActiveItems(items);

  const status = getOrderDisplayStatus(order);

  const confirmEligible =
    canSellerConfirm(order, items);

  const awaitingAdmin =
    isAwaitingAdmin(items);

  const shipmentStatuses =
    allowedStatuses(order, items);

  const fulfillable =
    canFulfillOrder(order);

  const legacyApprovalMissing =
    activeItems.some(
      (item) =>
        ["confirmed", "packed", "shipped"].includes(
          item.status
        ) &&
        !hasRequiredConfirmations(item)
    );

  if (
    ["delivered", "cancelled"].includes(status)
  ) {
    return null;
  }

  return (
    <section className="seller-detail-section">
      <h2>Order management</h2>

      <div className="seller-order-actions">
        {!fulfillable && (
          <p className="seller-order-warning">
            {paymentBlockReason(order)}
          </p>
        )}

        {legacyApprovalMissing && (
          <p className="seller-order-warning">
            Required confirmation records are missing.
            Contact admin before continuing.
          </p>
        )}

        {confirmEligible && (
          <>
            <strong>Awaiting your confirmation</strong>

            <p>
              Review the ordered products and confirm
              their availability before accepting.
            </p>

            <button
              type="button"
              className="btn sm"
              disabled={pageBusy}
              onClick={() => onConfirm(order)}
            >
              {pageBusy
                ? "Please wait..."
                : "Confirm order"}
            </button>
          </>
        )}

        {awaitingAdmin && (
          <>
            <StatusBadge status="awaiting_admin">
              Awaiting admin approval
            </StatusBadge>

            <p>
              You have accepted this order.
              Packing and shipping will become
              available after admin approval.
            </p>
          </>
        )}

        {shipmentStatuses.map((nextStatus) => {
          const shippingBlocked =
            nextStatus === "shipped" &&
            !canShipOrder(items);

          return (
            <div
              key={nextStatus}
              style={{
                display: "grid",
                gap: 8
              }}
            >
              {shippingBlocked && (
                <small className="seller-order-warning">
                  Save a tracking number in the
                  Shipment & tracking section before
                  marking this order as shipped.
                </small>
              )}

              <button
                type="button"
                className="btn sm"
                disabled={
                  pageBusy || shippingBlocked
                }
                onClick={() =>
                  onUpdateStatus(order, nextStatus)
                }
              >
                {pageBusy
                  ? "Please wait..."
                  : ACTION_LABELS[nextStatus] ||
                    nextStatus}
              </button>
            </div>
          );
        })}

        {!confirmEligible &&
          !awaitingAdmin &&
          !shipmentStatuses.length &&
          fulfillable &&
          !legacyApprovalMissing && (
            <p>
              No order action is currently available.
            </p>
          )}
      </div>
    </section>
  );
}

// ==========================================
// CANCELLATION SECTION
// ==========================================

function CancellationSection({
  order,
  pageBusy,
  onCancel
}) {
  const items = getItems(order);

  const [expanded, setExpanded] = useState(false);
  const [reason, setReason] = useState("");

  const eligible = canCancelOrder(order, items);

  if (!eligible) return null;

  async function submit(event) {
    event.preventDefault();

    if (pageBusy || !eligible) return;

    const confirmed = window.confirm(
      "Cancel all eligible items belonging to your shop in this order?"
    );

    if (!confirmed) return;

    const cancelled = await onCancel(
      order,
      "cancelled",
      reason.trim()
    );

    if (cancelled) {
      setExpanded(false);
      setReason("");
    }
  }

  return (
    <section className="seller-detail-section">
      <h2>Cancellation</h2>

      {!expanded ? (
        <>
          <p>
            Cancel your items only if you cannot
            fulfill this order.
          </p>

          <button
            type="button"
            className="seller-cancel-button"
            disabled={pageBusy}
            onClick={() => setExpanded(true)}
          >
            Cancel order
          </button>
        </>
      ) : (
        <form
          className="seller-order-actions"
          onSubmit={submit}
        >
          <label>
            Cancellation reason (optional)

            <textarea
              className="field"
              rows={3}
              maxLength={500}
              value={reason}
              disabled={pageBusy}
              placeholder="Enter cancellation reason"
              onChange={(event) =>
                setReason(event.target.value)
              }
            />
          </label>

          <small className="muted">
            {reason.length}/500 characters
          </small>

          <p className="seller-order-warning">
            This will cancel all eligible items
            belonging to your shop in this order.
          </p>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 10
            }}
          >
            <button
              type="submit"
              className="seller-cancel-button"
              disabled={pageBusy}
            >
              Confirm cancellation
            </button>

            <button
              type="button"
              className="refresh-button"
              disabled={pageBusy}
              onClick={() => setExpanded(false)}
            >
              Keep order
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

// ==========================================
// MESSAGE COMPONENT
// ==========================================

function OrderMessage({ message }) {
  if (!message.text) return null;

  return (
    <p
      className={`orders-message ${message.type}`}
      role={
        message.type === "error"
          ? "alert"
          : "status"
      }
    >
      {message.text}
    </p>
  );
}

// ==========================================
// FULL PAGE ORDER DETAILS
// ==========================================

function OrderDetailView({
  order,
  listUrl,
  pageBusy,
  refreshing,
  message,
  onRefresh,
  onConfirm,
  onUpdateStatus,
  onSaveTracking
}) {
  const status = getOrderDisplayStatus(order);

  return (
    <div className="seller-order-detail-page">
      <Link
        to={listUrl}
        className="seller-order-back"
      >
        ← Back to orders
      </Link>

      <div className="seller-detail-heading">
        <div>
          <h1>
            Order {order.orderNumber || order._id}
          </h1>

          <p>
            Placed on {formatDateTime(order.createdAt)}
          </p>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12
          }}
        >
          <StatusBadge status={status} />

          <button
            type="button"
            className="refresh-button"
            onClick={onRefresh}
            disabled={pageBusy}
          >
            {refreshing
              ? "Refreshing..."
              : "Refresh"}
          </button>
        </div>
      </div>

      <OrderMessage message={message} />

      <OrderActions
        order={order}
        pageBusy={pageBusy}
        onConfirm={onConfirm}
        onUpdateStatus={onUpdateStatus}
      />

      <OrderProgress order={order} />

      <OrderProducts order={order} />

      <div className="seller-detail-grid">
        <DeliveryInformation order={order} />
        <PaymentInformation order={order} />
      </div>

      <TrackingInformation
        key={order._id}
        order={order}
        pageBusy={pageBusy}
        onSave={onSaveTracking}
      />

      <CancellationSection
        key={order._id}
        order={order}
        pageBusy={pageBusy}
        onCancel={onUpdateStatus}
      />

      <small className="muted">
        Order ID: {order._id}
        {" · "}
        Last updated:{" "}
        {formatDateTime(order.updatedAt) || "—"}
      </small>
    </div>
  );
}

// ==========================================
// MAIN SELLER ORDERS PAGE
// ==========================================

export default function Orders() {
  const { call } = useAuth();

  const { id } = useParams();

  const [searchParams, setSearchParams] =
    useSearchParams();

  const [orders, setOrders] = useState(null);

  const [savingId, setSavingId] = useState("");

  const [refreshing, setRefreshing] =
    useState(false);

  const [message, setMessage] = useState({
    type: "",
    text: ""
  });

  const requestId = useRef(0);
  const busyRef = useRef(false);
  const pollingRef = useRef(false);

  const search = searchParams.get("q") || "";

  const statusFilter =
    searchParams.get("status") || "all";

  const paymentFilter =
    searchParams.get("payment") || "all";

  const requestedPage = Number(
    searchParams.get("page") || 1
  );

  const page =
    Number.isSafeInteger(requestedPage) &&
    requestedPage > 0
      ? requestedPage
      : 1;

  const isDetailView = Boolean(id);

  const queryString = searchParams.toString();

  const listUrl = `/orders${
    queryString ? `?${queryString}` : ""
  }`;

  const pageBusy =
    Boolean(savingId) || refreshing;

  // ========================================
  // URL FILTERS
  // ========================================

  function updateFilter(key, value) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);

        if (!value || value === "all") {
          next.delete(key);
        } else {
          next.set(key, value);
        }

        next.delete("page");

        return next;
      },
      { replace: true }
    );
  }

  function clearFilters() {
    setSearchParams({}, { replace: true });
  }

  // ========================================
  // FETCH ORDERS
  // ========================================

  const fetchOrders = useCallback(async () => {
    const data = await call("/seller/orders");

    if (!Array.isArray(data)) {
      throw new Error("Invalid order response.");
    }

    return data;
  }, [call]);

  // ========================================
  // INITIAL LOAD
  // ========================================

  useEffect(() => {
    let active = true;

    const currentRequest = ++requestId.current;

    fetchOrders()
      .then((data) => {
        if (
          active &&
          currentRequest === requestId.current
        ) {
          setOrders(data);
        }
      })
      .catch((error) => {
        if (
          active &&
          currentRequest === requestId.current
        ) {
          setOrders([]);

          setMessage({
            type: "error",
            text:
              error.message ||
              "Unable to load orders."
          });
        }
      });

    return () => {
      active = false;
      requestId.current += 1;
    };
  }, [fetchOrders]);

  // ========================================
  // MANUAL REFRESH
  // ========================================

  const load = useCallback(async () => {
    if (busyRef.current) return;

    busyRef.current = true;

    const currentRequest = ++requestId.current;

    setRefreshing(true);

    try {
      const data = await fetchOrders();

      if (currentRequest === requestId.current) {
        setOrders(data);

        setMessage({
          type: "",
          text: ""
        });
      }
    } catch (error) {
      if (currentRequest === requestId.current) {
        setMessage({
          type: "error",
          text:
            error.message ||
            "Unable to refresh orders."
        });
      }
    } finally {
      busyRef.current = false;
      setRefreshing(false);
    }
  }, [fetchOrders]);

  // ========================================
  // AUTOMATIC REFRESH
  // ========================================

  useEffect(() => {
    const timer = setInterval(async () => {
      if (
        busyRef.current ||
        pollingRef.current ||
        document.visibilityState !== "visible"
      ) {
        return;
      }

      pollingRef.current = true;

      const currentRequest = ++requestId.current;

      try {
        const data = await fetchOrders();

        if (
          currentRequest === requestId.current &&
          !busyRef.current
        ) {
          setOrders(data);
        }
      } catch {
        // Preserve existing orders on temporary errors.
      } finally {
        pollingRef.current = false;
      }
    }, 15000);

    return () => {
      clearInterval(timer);
      requestId.current += 1;
    };
  }, [fetchOrders]);

  // ========================================
  // SHARED ORDER MUTATION
  // ========================================

  async function mutateOrder({
    order,
    endpoint,
    body,
    successMessage
  }) {
    if (busyRef.current) return false;

    busyRef.current = true;
    requestId.current += 1;

    setSavingId(order._id);

    setMessage({
      type: "",
      text: ""
    });

    try {
      const response = await call(
        `/seller/orders/${order._id}/${endpoint}`,
        {
          method: "PATCH",
          body
        }
      );

      const updated = response?.order || response;

      if (
        !updated?._id ||
        String(updated._id) !== String(order._id)
      ) {
        throw new Error(
          "Invalid updated order response. Refresh before retrying."
        );
      }

      setOrders((current) =>
        (current || []).map((existing) =>
          String(existing._id) === String(updated._id)
            ? updated
            : existing
        )
      );

      setMessage({
        type: "success",
        text: successMessage
      });

      return true;
    } catch (error) {
      setMessage({
        type: "error",
        text:
          error.message ||
          "Unable to update order."
      });

      return false;
    } finally {
      busyRef.current = false;
      setSavingId("");
    }
  }

  // ========================================
  // SELLER CONFIRMATION
  // ========================================

  async function confirmOrder(order) {
    if (
      busyRef.current ||
      !canSellerConfirm(order, getItems(order))
    ) {
      return false;
    }

    return mutateOrder({
      order,
      endpoint: "confirm",
      body: {},
      successMessage:
        "Order accepted successfully. Awaiting admin approval."
    });
  }

  // ========================================
  // SHIPMENT STATUS / CANCELLATION
  // ========================================

  async function updateStatus(
  order,
  status,
  cancellationReason = ""
) {
  if (!status || busyRef.current) {
    return false;
  }

  const items = getItems(order);

  const isCodDelivery =
    status === "delivered" &&
    order.paymentMethod === "cod" &&
    order.paymentStatus === "pending";

  if (status === "cancelled") {
    if (!canCancelOrder(order, items)) {
      return false;
    }
  } else {
    if (
      !allowedStatuses(order, items).includes(status)
    ) {
      return false;
    }

    if (
      status === "shipped" &&
      !canShipOrder(items)
    ) {
      setMessage({
        type: "error",
        text: "Save a tracking number before shipping."
      });

      return false;
    }

    if (status === "delivered") {
      const confirmed = window.confirm(
        isCodDelivery
          ? "Confirm that your shipment has been delivered and the full COD amount due for your shipment has been collected."
          : "Confirm that your shipment has been delivered to the customer."
      );

      if (!confirmed) {
        return false;
      }
    }
  }

  return mutateOrder({
    order,
    endpoint: "status",

    body: {
      status,

      ...(isCodDelivery
        ? { collectionConfirmed: true }
        : {}),

      ...(status === "cancelled"
        ? {
            cancellationReason:
              cancellationReason.trim().slice(0, 500)
          }
        : {})
    },

    successMessage:
      status === "cancelled"
        ? "Order cancelled successfully."
        : isCodDelivery
          ? "Delivery and COD collection confirmed successfully."
          : `Order marked as ${status}.`
  });
}
  // ========================================
  // SAVE TRACKING
  // ========================================

  async function updateTracking(
    order,
    trackingNumber,
    trackingUrl
  ) {
    if (
      busyRef.current ||
      !canEditTracking(order, getItems(order))
    ) {
      return false;
    }

    const number = trackingNumber.trim();
    const url = trackingUrl.trim();

    if (
      !number ||
      number.length > 100 ||
      url.length > 2048 ||
      !validTrackingUrl(url)
    ) {
      setMessage({
        type: "error",
        text: "Enter valid tracking details."
      });

      return false;
    }

    return mutateOrder({
      order,
      endpoint: "tracking",
      body: {
        trackingNumber: number,
        trackingUrl: url
      },
      successMessage: "Tracking details saved."
    });
  }

  // ========================================
  // SEARCH AND FILTERS
  // ========================================

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();

    return (orders || [])
      .filter((order) => {
        const items = getItems(order);

        const matchesSearch =
          !query ||
          [
            order.orderNumber,
            order._id
          ].some((value) =>
            String(value || "")
              .toLowerCase()
              .includes(query)
          ) ||
          items.some((item) =>
            [
              item.name,
              item.sku,
              item.sellerName
            ].some((value) =>
              String(value || "")
                .toLowerCase()
                .includes(query)
            )
          );

        const matchesStatus =
          statusFilter === "all" ||
          getOrderDisplayStatus(order) === statusFilter;

        const matchesPayment =
          paymentFilter === "all" ||
          order.paymentStatus === paymentFilter;

        return (
          matchesSearch &&
          matchesStatus &&
          matchesPayment
        );
      })
      .sort(
        (a, b) =>
          (Date.parse(b.createdAt) || 0) -
          (Date.parse(a.createdAt) || 0)
      );
  }, [
    orders,
    search,
    statusFilter,
    paymentFilter
  ]);

  // ========================================
  // SUMMARY CARDS
  // ========================================

  const summary = useMemo(() => {
    const list = orders || [];

    return {
      total: list.length,

      awaitingSeller: list.filter(
        (order) =>
          getOrderDisplayStatus(order) === "pending"
      ).length,

      awaitingAdmin: list.filter(
        (order) =>
          isAwaitingAdmin(getItems(order))
      ).length,

      eligible: list.filter((order) => {
        const items = getActiveItems(getItems(order));

        return (
          canFulfillOrder(order) &&
          items.length > 0 &&
          items.every(hasRequiredConfirmations) &&
          items.some((item) =>
            ["confirmed", "packed"].includes(
              item.status
            )
          )
        );
      }).length,

      shipped: list.filter(
        (order) =>
          getOrderDisplayStatus(order) === "shipped"
      ).length,

      delivered: list.filter(
        (order) =>
          getOrderDisplayStatus(order) === "delivered"
      ).length
    };
  }, [orders]);

  const summaryCards = [
    ["Total orders", summary.total],
    ["New orders", summary.awaitingSeller],
    ["Awaiting approval", summary.awaitingAdmin],
    ["Ready to fulfill", summary.eligible],
    ["Shipped", summary.shipped],
    ["Delivered", summary.delivered]
  ];

  // ========================================
  // PAGINATION
  // ========================================

  const totalPages = Math.max(
    1,
    Math.ceil(filteredOrders.length / PAGE_SIZE)
  );

  const currentPage = Math.min(page, totalPages);

  const startIndex =
    (currentPage - 1) * PAGE_SIZE;

  const visibleOrders = filteredOrders.slice(
    startIndex,
    startIndex + PAGE_SIZE
  );

  function changePage(nextPage) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);

      const target = Math.max(
        1,
        Math.min(totalPages, nextPage)
      );

      if (target === 1) {
        next.delete("page");
      } else {
        next.set("page", String(target));
      }

      return next;
    });
  }

  // ========================================
  // SELECTED ORDER
  // ========================================

  const selectedOrder = (orders || []).find(
    (order) => String(order._id) === String(id)
  );

  // ========================================
  // DETAIL PAGE
  // ========================================

  if (isDetailView) {
    return (
      <div className="orders-page">
        {orders === null ? (
          <section className="seller-detail-section">
            <Link
              to={listUrl}
              className="seller-order-back"
            >
              ← Back to orders
            </Link>

            <p>Loading order details...</p>
          </section>
        ) : !selectedOrder ? (
          <section className="seller-detail-section">
            <Link
              to={listUrl}
              className="seller-order-back"
            >
              ← Back to orders
            </Link>

            <h2>Order unavailable</h2>

            <OrderMessage message={message} />

            <p>
              This order could not be loaded or
              does not belong to your shop.
            </p>

            <button
              type="button"
              className="refresh-button"
              onClick={load}
              disabled={pageBusy}
            >
              {refreshing
                ? "Refreshing..."
                : "Try again"}
            </button>
          </section>
        ) : (
          <OrderDetailView
            key={selectedOrder._id}
            order={selectedOrder}
            listUrl={listUrl}
            pageBusy={pageBusy}
            refreshing={refreshing}
            message={message}
            onRefresh={load}
            onConfirm={confirmOrder}
            onUpdateStatus={updateStatus}
            onSaveTracking={updateTracking}
          />
        )}
      </div>
    );
  }

  // ========================================
  // ORDERS LIST PAGE
  // ========================================

  return (
    <div className="orders-page">
      <div className="orders-heading">
        <div>
          <h1>My Orders</h1>

          <p className="muted">
            Manage and track your customer orders.
          </p>
        </div>

        <button
          type="button"
          className="refresh-button"
          onClick={load}
          disabled={orders === null || pageBusy}
        >
          {refreshing
            ? "Refreshing..."
            : "Refresh"}
        </button>
      </div>

      <OrderMessage message={message} />

      {/* SUMMARY CARDS */}

      <div className="seller-order-summary">
        {summaryCards.map(([label, value]) => (
          <article key={label}>
            <span>{label}</span>

            <strong>
              {orders === null ? "—" : value}
            </strong>
          </article>
        ))}
      </div>

      {/* SEARCH AND FILTERS */}

      <div className="seller-order-filters">
        <label>
          Search orders

          <input
            className="field"
            value={search}
            onChange={(event) =>
              updateFilter("q", event.target.value)
            }
            placeholder="Order ID, product or SKU"
          />
        </label>

        <label>
          Order status

          <select
            className="field"
            value={statusFilter}
            onChange={(event) =>
              updateFilter("status", event.target.value)
            }
          >
            <option value="all">
              All order statuses
            </option>

            {STATUS_FILTERS.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>

        <label>
          Payment status

          <select
            className="field"
            value={paymentFilter}
            onChange={(event) =>
              updateFilter("payment", event.target.value)
            }
          >
            <option value="all">
              All payment statuses
            </option>

            {PAYMENT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status.charAt(0).toUpperCase() +
                  status.slice(1)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {(search ||
        statusFilter !== "all" ||
        paymentFilter !== "all") && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              marginBottom: 14
            }}
          >
            <small className="muted">
              {filteredOrders.length} matching orders
            </small>

            <button
              type="button"
              className="refresh-button"
              onClick={clearFilters}
            >
              Clear filters
            </button>
          </div>
        )}

      {/* ORDERS TABLE */}

      <Table
        cols={[
          "Order",
          "Products",
          "Items total",
          "Payment",
          "Status",
          "Actions"
        ]}
        empty={
          orders === null
            ? "Loading orders..."
            : message.type === "error" &&
                orders.length === 0
              ? "Unable to load orders."
              : orders.length === 0
                ? "No customer orders yet."
                : "No orders match these filters."
        }
      >
        {visibleOrders.map((order) => {
          const items = getItems(order);

          const pricing = getOrderPricing(order);

          const payment = getPaymentDisplay(order);

          const status =
            getOrderDisplayStatus(order);

          const detailsUrl =
            `/orders/${encodeURIComponent(order._id)}` +
            (queryString ? `?${queryString}` : "");

          return (
            <tr key={order._id}>
              {/* ORDER NUMBER AND DATE */}

              <td>
                <div className="order-product-copy">
                  <strong className="seller-order-number">
                    {order.orderNumber || order._id}
                  </strong>

                  <small>
                    {formatDate(order.createdAt)}
                  </small>
                </div>
              </td>

              {/* PRODUCT PREVIEW */}

              <td>
                <ProductPreview items={items} />
              </td>

              {/* SELLER ITEMS TOTAL */}

              <td>
                <div className="order-product-copy">
                  <strong>
                    {formatMoney(pricing.activeTotal)}
                  </strong>

                  {pricing.hasCancelledItems && (
                    <small>Adjusted total</small>
                  )}
                </div>
              </td>

              {/* PAYMENT */}

              <td>
                <div className="seller-order-payment">
                  <strong>
                    {paymentMethodLabel(
                      order.paymentMethod,
                      true
                    )}
                  </strong>

                  <StatusBadge status={payment.status}>
                    {payment.label}
                  </StatusBadge>
                </div>
              </td>

              {/* ORDER STATUS */}

              <td>
                <StatusBadge status={status} />
              </td>

              {/* VIEW DETAILS */}

              <td>
                <Link
                  to={detailsUrl}
                  className="seller-order-details-button"
                  aria-label={`View order ${order.orderNumber || order._id}`}
                >
                  View Details
                </Link>
              </td>
            </tr>
          );
        })}
      </Table>

      {/* PAGINATION */}

      {orders !== null &&
        filteredOrders.length > 0 && (
          <div className="seller-orders-pagination">
            <span>
              Showing {startIndex + 1}–
              {Math.min(
                startIndex + PAGE_SIZE,
                filteredOrders.length
              )}{" "}
              of {filteredOrders.length} orders
            </span>

            <div className="seller-orders-pagination-controls">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() =>
                  changePage(currentPage - 1)
                }
              >
                Previous
              </button>

              <span>
                {currentPage} / {totalPages}
              </span>

              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() =>
                  changePage(currentPage + 1)
                }
              >
                Next
              </button>
            </div>
          </div>
        )}
    </div>
  );
}
