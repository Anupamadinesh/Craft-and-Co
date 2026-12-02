import {
  useCallback,
  useEffect,
  useRef,
  useState
} from "react";

import {
  useNavigate,
  useParams,
  useLocation
} from "react-router-dom";

import { adminApi } from "../../services/api.js";
import "./AdminOrders.css";

const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled"
];

const PAYMENT_STATUSES = [
  "pending",
  "paid",
  "failed",
  "refunded"
];

const PAYMENT_METHODS = [
  "online",
  "cod",
  "unpaid"
];

const API_BASE = (
  import.meta.env.VITE_API_URL ||
  "http://localhost:5001/api"
).replace(/\/api\/?$/, "");

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2
});

function formatStatus(status) {
  return String(status || "pending")
    .replace(/_/g, " ")
    .replace(/\b\w/g, letter => letter.toUpperCase());
}

function formatDate(value) {
  if (!value) return "Date unavailable";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString("en-IN");
}

function formatMoney(value) {
  if (value == null || !Number.isFinite(Number(value))) {
    return "—";
  }

  return currency.format(Number(value));
}

function paymentMethodLabel(method) {
  return {
    cod: "Cash on delivery",
    online: "Online payment",
    unpaid: "Payment not selected"
  }[method] || "Unknown";
}

function paymentStatusLabel(order) {
  if (order.paymentStatus === "paid") {
    return order.paymentVerified
      ? "Paid"
      : "Paid — review required";
  }

  if (
    order.paymentMethod === "cod" &&
    order.paymentStatus === "pending"
  ) {
    if (order.orderStatus === "cancelled") {
      return "Collection not required";
    }

    return order.orderStatus === "delivered"
      ? "Collection confirmation pending"
      : "Pay on delivery";
  }

  return formatStatus(order.paymentStatus);
}

function getImageUrl(image) {
  if (!image) return "";

  if (/^https?:\/\//i.test(image)) {
    return image;
  }

  return image.startsWith("/uploads/")
    ? `${API_BASE}${image}`
    : image;
}

function validTrackingUrl(value) {
  if (!value) return false;

  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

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
    return `Payment is ${order.paymentStatus}.`;
  }

  if (order.paymentMethod === "online") {
    return "Online payment must be verified.";
  }

  if (
    !order.paymentMethod ||
    order.paymentMethod === "unpaid"
  ) {
    return "No valid payment method is recorded.";
  }

  return "Payment is not eligible for fulfillment.";
}

function shipmentsFor(order) {
  const shipments = new Map();

  for (const item of order.items || []) {
    const sellerId = String(
      item.sellerId || "unknown"
    );

    if (!shipments.has(sellerId)) {
      shipments.set(sellerId, {
        sellerId,
        sellerName: item.sellerName || "Seller",
        items: []
      });
    }

    shipments.get(sellerId).items.push(item);
  }

  return [...shipments.values()];
}

function getActiveItems(items) {
  return items.filter(
    item => item.status !== "cancelled"
  );
}

function getFinalPayable(order) {
  if (
    Object.prototype.hasOwnProperty.call(
      order,
      "finalPayableAmount"
    )
  ) {
    return order.finalPayableAmount;
  }

  const hasCancelledItems = (order.items || []).some(
    item => item.status === "cancelled"
  );

  return hasCancelledItems
    ? null
    : order.total;
}

function getItemDisplayStatus(item) {
  const status = item.status || "pending";

  if (status !== "pending") {
    return status;
  }

  if (
    item.sellerConfirmation === "rejected" ||
    item.adminConfirmation === "rejected"
  ) {
    return "rejected";
  }

  if (
    item.sellerConfirmation === "confirmed" &&
    item.adminConfirmation !== "confirmed"
  ) {
    return "awaiting_admin";
  }

  return "pending";
}

function shipmentStatus(items) {
  return [
    ...new Set(items.map(getItemDisplayStatus))
  ]
    .map(status =>
      status === "awaiting_admin"
        ? "Awaiting admin approval"
        : formatStatus(status)
    )
    .join(" / ");
}

function sellerConfirmed(items) {
  const active = getActiveItems(items);

  return (
    active.length > 0 &&
    active.every(
      item => item.sellerConfirmation === "confirmed"
    )
  );
}

function adminConfirmed(items) {
  const active = getActiveItems(items);

  return (
    active.length > 0 &&
    active.every(
      item => item.adminConfirmation === "confirmed"
    )
  );
}

function canApproveShipment(order, shipment) {
  const active = getActiveItems(shipment.items);

  if (
    !canFulfillOrder(order) ||
    !/^[a-f0-9]{24}$/i.test(shipment.sellerId) ||
    !sellerConfirmed(active)
  ) {
    return false;
  }

  const pending = active.filter(
    item => item.adminConfirmation !== "confirmed"
  );

  return (
    pending.length > 0 &&
    pending.every(
      item =>
        (item.status || "pending") === "pending" &&
        (item.adminConfirmation || "pending") ===
          "pending" &&
        Array.isArray(item.availableActions) &&
        item.availableActions.includes("admin_confirm")
    )
  );
}

function isAwaitingAdmin(order) {
  return shipmentsFor(order).some(
    shipment => canApproveShipment(order, shipment)
  );
}

function OrderItemImage({ item }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [item.img]);

  if (!item.img || failed) {
    return (
      <span className="admin-order-image-placeholder">
        No image
      </span>
    );
  }

  return (
    <img
      src={getImageUrl(item.img)}
      alt={item.name || "Product"}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

// ==========================================
// SHARED STYLES
// ==========================================

const panelStyle = {
  marginTop: "16px",
  padding: "16px",
  border: "1px solid #e5e7eb",
  borderRadius: "10px"
};

const primaryButtonStyle = {
  padding: "11px 18px",
  background: "#166534",
  color: "#ffffff",
  border: "none",
  borderRadius: "7px",
  fontWeight: 600
};

// ==========================================
// COD PAYMENT INFORMATION
// READ ONLY
// ==========================================

function CodPaymentInformation({ order }) {
  if (order.paymentMethod !== "cod") {
    return null;
  }

  const payable = getFinalPayable(order);

  const activeItems = getActiveItems(
    order.items || []
  );

  const allDelivered =
    activeItems.length > 0 &&
    activeItems.every(
      item => item.status === "delivered"
    );

  const confirmedItems = activeItems.filter(
    item =>
      item.status === "delivered" &&
      item.codCollectionConfirmedAt
  );

  return (
    <section style={panelStyle}>
      <h3>COD Payment Information</h3>

      <div
        style={{
          display: "grid",
          gap: "8px",
          marginTop: "12px"
        }}
      >
        <p>
          Original order total:{" "}
          <strong>
            {formatMoney(order.total)}
          </strong>
        </p>

        {order.cancelledAmount != null && (
          <p>
            Cancellation reduction:{" "}
            <strong>
              -{formatMoney(order.cancelledAmount)}
            </strong>
          </p>
        )}

        <p>
          Final payable amount:{" "}
          <strong>
            {payable != null
              ? formatMoney(payable)
              : "Requires review"}
          </strong>
        </p>

        <p>
          Payment status:{" "}
          <strong>
            {paymentStatusLabel(order)}
          </strong>
        </p>
      </div>

      {order.pricingBlockReason && (
        <p className="error" role="alert">
          {order.pricingBlockReason}
        </p>
      )}

      {order.paymentStatus === "refunded" ? (
        <p className="shipment-final">
          Payment has been refunded.
        </p>
      ) : order.paymentStatus === "failed" ? (
        <p className="error">
          Payment failed.
        </p>
      ) : order.orderStatus === "cancelled" ? (
        <p className="shipment-final">
          Order cancelled. No COD collection required.
        </p>
      ) : order.paymentVerified === true &&
        order.paymentStatus === "paid" ? (
        <div style={{ marginTop: "12px" }}>
          <span className="admin-order-badge payment-paid">
            Paid
          </span>

          <p>
            Collected amount:{" "}
            <strong>
              {formatMoney(
                order.paymentCollectedAmount
              )}
            </strong>
          </p>

          <p>
            Collection date:{" "}
            {formatDate(
              order.paymentCollectedAt
            )}
          </p>

          {order.paymentVerifiedAt && (
            <p>
              Confirmed at:{" "}
              {formatDate(
                order.paymentVerifiedAt
              )}
            </p>
          )}

          {order.paymentReference && (
            <p>
              Collection reference:{" "}
              {order.paymentReference}
            </p>
          )}

          {order.paymentVerificationNote && (
            <p>
              Note:{" "}
              {order.paymentVerificationNote}
            </p>
          )}

          <p className="shipment-final">
            COD payment collection has been recorded.
            No manual payment verification is required.
          </p>
        </div>
      ) : order.paymentStatus === "paid" ? (
        <p className="error">
          Payment is marked paid, but payment
          records require review.
        </p>
      ) : allDelivered ? (
        <p className="shipment-final">
          All active items are delivered.
          COD collection confirmation is missing
          or incomplete.
        </p>
      ) : (
        <div style={{ marginTop: "12px" }}>
          <span className="admin-order-badge payment-pending">
            Pay on delivery
          </span>

          <p>
            Collection-confirmed items:{" "}
            {confirmedItems.length} /{" "}
            {activeItems.length}
          </p>

          <p className="shipment-final">
            COD payment is confirmed by the seller
            when marking a shipment as delivered.
            The order becomes paid after collection
            is confirmed for all active items.
          </p>
        </div>
      )}
    </section>
  );
}

// ==========================================
// ORDER TIMELINE
// ==========================================

function OrderTimeline({ items }) {
  const active = getActiveItems(items);

  if (!active.length) {
    return <p>All shipment items cancelled.</p>;
  }

  const steps = [
    ["Placed", true],

    [
      "Seller confirmed",
      sellerConfirmed(active)
    ],

    [
      "Admin approved",
      adminConfirmed(active)
    ],

    [
      "Packed",
      active.every(item =>
        ["packed", "shipped", "delivered"].includes(
          item.status
        )
      )
    ],

    [
      "Shipped",
      active.every(item =>
        ["shipped", "delivered"].includes(
          item.status
        )
      )
    ],

    [
      "Delivered",
      active.every(
        item => item.status === "delivered"
      )
    ]
  ];

  const next = steps.findIndex(
    step => !step[1]
  );

  return (
    <div className="ao-timeline">
      {steps.map(([label, done], index) => (
        <div
          key={label}
          className={`ao-timeline-step ${
            done
              ? "completed"
              : index === next
                ? "current"
                : "waiting"
          }`}
        >
          <span className="ao-timeline-dot">
            {done ? "✓" : index + 1}
          </span>

          <strong>{label}</strong>
        </div>
      ))}
    </div>
  );
}

// ==========================================
// SELLER SHIPMENT
// ==========================================

function SellerShipment({
  order,
  shipment,
  pageBusy,
  approvingKey,
  onApprove
}) {
  const key =
    `${order._id}:${shipment.sellerId}`;

  const activeItems = getActiveItems(
    shipment.items
  );

  const sellerAccepted = sellerConfirmed(
    shipment.items
  );

  const adminApproved = adminConfirmed(
    shipment.items
  );

  const approvalEligible = canApproveShipment(
    order,
    shipment
  );

  const allCancelled =
    shipment.items.length > 0 &&
    activeItems.length === 0;

  const allDelivered =
    activeItems.length > 0 &&
    activeItems.every(
      item => item.status === "delivered"
    );

  const legacyApprovalMissing = activeItems.some(
    item =>
      [
        "confirmed",
        "packed",
        "shipped",
        "delivered"
      ].includes(item.status) &&
      (
        item.sellerConfirmation !== "confirmed" ||
        item.adminConfirmation !== "confirmed"
      )
  );

  const sellerTotal = shipment.items.reduce(
    (sum, item) =>
      sum + (Number(item.subtotal) || 0),
    0
  );

  const activeTotal = activeItems.reduce(
    (sum, item) =>
      sum + (Number(item.subtotal) || 0),
    0
  );

  const cancelledTotal =
    sellerTotal - activeTotal;

  const shipmentClass = allCancelled
    ? "cancelled"
    : allDelivered
      ? "delivered"
      : adminApproved
        ? "processing"
        : "pending";

  return (
    <section className="shipment-card">
      <div className="shipment-heading">
        <div>
          <h3>{shipment.sellerName}</h3>

          <small>
            Items total:{" "}
            {formatMoney(sellerTotal)}
          </small>

          {cancelledTotal > 0 && (
            <p>
              <small>
                Cancelled:{" "}
                {formatMoney(cancelledTotal)}
                {" · "}
                Active:{" "}
                {formatMoney(activeTotal)}
              </small>
            </p>
          )}
        </div>

        <span
          className={
            `admin-order-badge shipment-${shipmentClass}`
          }
        >
          {shipmentStatus(shipment.items)}
        </span>
      </div>

      <div
        className="order-info-grid"
        style={{
          marginTop: "12px",
          marginBottom: "12px"
        }}
      >
        <section>
          <h3>Seller confirmation</h3>

          <span
            className={
              `admin-order-badge shipment-${
                sellerAccepted
                  ? "confirmed"
                  : "pending"
              }`
            }
          >
            {allCancelled
              ? "Not applicable"
              : sellerAccepted
                ? "Confirmed"
                : "Not confirmed"}
          </span>
        </section>

        <section>
          <h3>Admin confirmation</h3>

          <span
            className={
              `admin-order-badge shipment-${
                adminApproved
                  ? "confirmed"
                  : "pending"
              }`
            }
          >
            {allCancelled
              ? "Not applicable"
              : adminApproved
                ? "Approved"
                : "Not approved"}
          </span>
        </section>
      </div>

      <OrderTimeline items={shipment.items} />

      <ul className="shipment-items">
        {shipment.items.map((item, index) => (
          <li
            key={
              item._id ||
              `${item.productId}-${item.variantId}-${index}`
            }
          >
            <div className="admin-order-item">
              <OrderItemImage item={item} />

              <span>
                <strong>
                  {item.name} × {item.quantity}
                </strong>

                {Object.keys(
                  item.variantAttributes || {}
                ).length > 0 && (
                  <small>
                    {Object.entries(
                      item.variantAttributes
                    )
                      .map(
                        ([name, value]) =>
                          `${name}: ${value}`
                      )
                      .join(" · ")}
                  </small>
                )}

                {item.sku && (
                  <small>SKU: {item.sku}</small>
                )}

                <small>
                  Seller:{" "}
                  {formatStatus(
                    item.sellerConfirmation
                  )}
                </small>

                {item.sellerConfirmedAt && (
                  <small>
                    Accepted:{" "}
                    {formatDate(
                      item.sellerConfirmedAt
                    )}
                  </small>
                )}

                <small>
                  Admin:{" "}
                  {formatStatus(
                    item.adminConfirmation
                  )}
                </small>

                {item.adminConfirmedAt && (
                  <small>
                    Approved:{" "}
                    {formatDate(
                      item.adminConfirmedAt
                    )}
                  </small>
                )}

                <small>
                  Shipment:{" "}
                  {formatStatus(item.status)}
                </small>

                {item.packedAt && (
                  <small>
                    Packed:{" "}
                    {formatDate(item.packedAt)}
                  </small>
                )}

                {item.shippedAt && (
                  <small>
                    Shipped:{" "}
                    {formatDate(item.shippedAt)}
                  </small>
                )}

                {item.deliveredAt && (
                  <small>
                    Delivered:{" "}
                    {formatDate(item.deliveredAt)}
                  </small>
                )}

                {order.paymentMethod === "cod" &&
                  item.codCollectionConfirmedAt && (
                    <small>
                      COD collection confirmed:{" "}
                      {formatDate(
                        item.codCollectionConfirmedAt
                      )}
                    </small>
                  )}

                {item.cancelledAt && (
                  <small>
                    Cancelled:{" "}
                    {formatDate(item.cancelledAt)}
                  </small>
                )}

                {item.trackingNumber && (
                  <small>
                    Tracking:{" "}
                    {item.trackingNumber}
                  </small>
                )}

                {validTrackingUrl(
                  item.trackingUrl
                ) && (
                  <a
                    href={item.trackingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open tracking page
                  </a>
                )}

                {item.cancellationReason && (
                  <small>
                    Cancellation reason:{" "}
                    {item.cancellationReason}
                  </small>
                )}
              </span>
            </div>

            <strong>
              {formatMoney(item.subtotal)}
            </strong>
          </li>
        ))}
      </ul>

      <div style={panelStyle}>
        <h3>Order approval</h3>

        {allCancelled ? (
          <p className="shipment-final">
            All items belonging to this seller
            have been cancelled.
          </p>
        ) : legacyApprovalMissing ? (
          <p className="error">
            This existing order is missing required
            confirmation records. Review before
            continuing.
          </p>
        ) : allDelivered ? (
          <p className="shipment-final">
            All active seller items have been delivered.
          </p>
        ) : adminApproved ? (
          <>
            <span className="admin-order-badge shipment-confirmed">
              Admin approved
            </span>

            <p className="shipment-final">
              The seller can manage fulfillment
              and tracking.
            </p>
          </>
        ) : !canFulfillOrder(order) ? (
          <>
            <p className="error">
              {paymentBlockReason(order)}
            </p>

            <button type="button" disabled>
              Approval unavailable
            </button>
          </>
        ) : !sellerAccepted ? (
          <>
            <p className="shipment-final">
              Waiting for seller confirmation.
            </p>

            <button type="button" disabled>
              Awaiting seller confirmation
            </button>
          </>
        ) : approvalEligible ? (
          <>
            <p className="shipment-final">
              The seller has accepted this order.
              Approve it to allow packing and shipment.
            </p>

            <button
              type="button"
              disabled={pageBusy}
              onClick={() =>
                onApprove(order, shipment)
              }
              style={{
                ...primaryButtonStyle,
                cursor: pageBusy
                  ? "not-allowed"
                  : "pointer",
                opacity: pageBusy ? 0.65 : 1
              }}
            >
              {approvingKey === key
                ? "Approving..."
                : "Approve Order"}
            </button>
          </>
        ) : (
          <p className="shipment-final">
            This seller order is not currently
            eligible for approval.
          </p>
        )}
      </div>

      <p className="shipment-final">
        Shipment status, tracking and COD collection
        confirmation are managed by the seller.
        Admin manages order approval and monitoring.
      </p>
    </section>
  );
}

// ==========================================
// ORDER DETAILS CARD
// ==========================================

function OrderCard({
  order,
  pageBusy,
  approvingKey,
  onApprove
}) {
  const shipments = shipmentsFor(order);

  const awaitingAdmin = isAwaitingAdmin(order);

  const finalPayable = getFinalPayable(order);

  return (
    <article className="order-card">
      <div className="order-card-heading">
        <div>
          <h2>
            {order.orderNumber || "Order"}
          </h2>

          <p>
            {formatDate(order.createdAt)}
            {" · ID: "}
            {order._id}
          </p>
        </div>

        <div className="order-card-total">
          <strong>
            {finalPayable != null
              ? formatMoney(finalPayable)
              : "Pricing review"}
          </strong>

          <span
            className={
              `admin-order-badge shipment-${
                order.orderStatus || "pending"
              }`
            }
          >
            {formatStatus(order.orderStatus)}
          </span>

          {awaitingAdmin && (
            <span className="admin-order-badge shipment-pending">
              Approval required
            </span>
          )}
        </div>
      </div>

      <div className="order-quick-details">
        <span>
          <strong>Customer:</strong>{" "}
          {order.deliveryAddress?.name ||
            "Not provided"}
        </span>

        <span>
          <strong>Payment method:</strong>{" "}
          {paymentMethodLabel(
            order.paymentMethod
          )}
        </span>

        <span>
          <strong>Payment status:</strong>{" "}

          <span
            className={
              `admin-order-badge payment-${
                order.paymentStatus || "pending"
              }`
            }
          >
            {paymentStatusLabel(order)}
          </span>
        </span>

        <span>
          <strong>Items:</strong>{" "}
          {order.items?.length || 0}
        </span>

        <span>
          <strong>Sellers:</strong>{" "}
          {shipments.length}
        </span>
      </div>

      <div className="ao-detail-content">
        <div className="shipment-list">
          {shipments.map(shipment => (
            <SellerShipment
              key={shipment.sellerId}
              order={order}
              shipment={shipment}
              pageBusy={pageBusy}
              approvingKey={approvingKey}
              onApprove={onApprove}
            />
          ))}
        </div>

        <div className="order-info-grid">
          <section>
            <h3>Delivery address</h3>

            <p>
              {order.deliveryAddress?.name ||
                "Not provided"}
            </p>

            <p>
              {order.deliveryAddress?.phone ||
                "Not provided"}
            </p>

            <p>
              {order.deliveryAddress?.address ||
                "Not provided"}
            </p>

            <p>
              {order.deliveryAddress?.pincode ||
                ""}
            </p>
          </section>

          <section>
            <h3>Payment and totals</h3>

            <p>
              Method:{" "}
              {paymentMethodLabel(
                order.paymentMethod
              )}
            </p>

            <p>
              Status:{" "}
              {paymentStatusLabel(order)}
            </p>

            <p>
              Subtotal:{" "}
              {formatMoney(order.subtotal)}
            </p>

            <p>
              GST:{" "}
              {formatMoney(order.gst)}
            </p>

            <p>
              Shipping:{" "}
              {formatMoney(order.shipping)}
            </p>

            <p>
              Original total:{" "}
              {formatMoney(order.total)}
            </p>

            {order.cancelledAmount != null && (
              <p>
                Cancellation reduction:{" "}
                -{formatMoney(
                  order.cancelledAmount
                )}
              </p>
            )}

            <p>
              <strong>
                Final total:{" "}
                {finalPayable != null
                  ? formatMoney(finalPayable)
                  : "Requires review"}
              </strong>
            </p>

            {order.pricingAdjustedAt && (
              <p>
                Adjusted at:{" "}
                {formatDate(
                  order.pricingAdjustedAt
                )}
              </p>
            )}

            {!canFulfillOrder(order) && (
              <p className="error">
                {paymentBlockReason(order)}
              </p>
            )}
          </section>
        </div>

        <CodPaymentInformation order={order} />
      </div>
    </article>
  );
}

// ==========================================
// ORDERS TABLE
// ==========================================

function OrdersTable({
  orders,
  pageBusy,
  onView
}) {
  return (
    <div className="ao-table-container">
      <table className="ao-table">
        <thead>
          <tr>
            <th>Order ID</th>
            <th>Date</th>
            <th>Customer</th>
            <th>Products</th>
            <th>Amount</th>
            <th>Payment</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>

        <tbody>
          {orders.map(order => {
            const items = order.items || [];

            const finalPayable =
              getFinalPayable(order);

            const paymentClass =
              order.paymentStatus === "paid" &&
              !order.paymentVerified
                ? "review"
                : order.paymentStatus || "pending";

            const statusLabel =
              isAwaitingAdmin(order)
                ? "Awaiting approval"
                : formatStatus(order.orderStatus);

            return (
              <tr
                key={order._id}
                className="ao-order-row"
              >
                <td data-label="Order ID">
                  <strong className="ao-order-number">
                    {order.orderNumber || "Order"}
                  </strong>
                </td>

                <td data-label="Date">
                  {order.createdAt
                    ? new Date(
                        order.createdAt
                      ).toLocaleDateString("en-IN")
                    : "—"}
                </td>

                <td data-label="Customer">
                  <strong>
                    {order.deliveryAddress?.name ||
                      "Not provided"}
                  </strong>
                </td>

                <td data-label="Products">
                  <div className="ao-products-preview">
                    {items
                      .slice(0, 2)
                      .map((item, index) => (
                        <div
                          className="ao-product-preview"
                          key={item._id || index}
                        >
                          <OrderItemImage
                            item={item}
                          />

                          <div className="ao-product-text">
                            <strong>
                              {item.name}
                            </strong>

                            <small>
                              Qty: {item.quantity}

                              {item.status ===
                              "cancelled"
                                ? " · Cancelled"
                                : ""}
                            </small>
                          </div>
                        </div>
                      ))}

                    {items.length > 2 && (
                      <small className="ao-secondary">
                        +{items.length - 2} more
                      </small>
                    )}
                  </div>
                </td>

                <td data-label="Amount">
                  <strong className="ao-amount">
                    {finalPayable != null
                      ? formatMoney(finalPayable)
                      : "Pricing review"}
                  </strong>
                </td>

                <td data-label="Payment">
                  <div className="ao-payment-cell">
                    <strong>
                      {order.paymentMethod === "cod"
                        ? "COD"
                        : paymentMethodLabel(
                            order.paymentMethod
                          )}
                    </strong>

                    <span
                      className={`ao-status ${paymentClass}`}
                    >
                      {paymentStatusLabel(order)}
                    </span>
                  </div>
                </td>

                <td data-label="Status">
                  <span
                    className={`ao-status ${
                      order.orderStatus || "pending"
                    }`}
                  >
                    {statusLabel}
                  </span>
                </td>

                <td
                  data-label="Actions"
                  className="ao-actions"
                >
                  <button
                    type="button"
                    className="ao-view-button"
                    disabled={pageBusy}
                    onClick={() => onView(order)}
                  >
                    View Details
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ==========================================
// ORDER FILTER
// ==========================================

function OrderFilter({
  label,
  value,
  onChange,
  disabled,
  options,
  allLabel,
  format = formatStatus
}) {
  return (
    <label>
      {label}

      <select
        value={value}
        disabled={disabled}
        onChange={event =>
          onChange(event.target.value)
        }
      >
        <option value="all">
          {allLabel}
        </option>

        {options.map(option => (
          <option key={option} value={option}>
            {format(option)}
          </option>
        ))}
      </select>
    </label>
  );
}

// ==========================================
// ADMIN ORDERS PAGE
// ==========================================

export default function Orders() {
  const navigate = useNavigate();
  const location = useLocation();

  const { orderId } = useParams();

  const isDetailsPage = Boolean(orderId);

  const savedFilters =
    location.state?.filters || {};

  const [orders, setOrders] = useState([]);

  const [status, setStatus] = useState(
    savedFilters.status || "all"
  );

  const [paymentStatus, setPaymentStatus] =
    useState(
      savedFilters.paymentStatus || "all"
    );

  const [paymentMethod, setPaymentMethod] =
    useState(
      savedFilters.paymentMethod || "all"
    );

  const [confirmation, setConfirmation] =
    useState(
      savedFilters.confirmation || "all"
    );

  const [searchInput, setSearchInput] =
    useState(
      savedFilters.searchInput || ""
    );

  const [search, setSearch] = useState(
    savedFilters.search || ""
  );

  const [page, setPage] = useState(
    savedFilters.page || 1
  );

  const [total, setTotal] = useState(0);

  const [pages, setPages] = useState(1);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] = useState("");

  const [success, setSuccess] =
    useState("");

  const [approvingKey, setApprovingKey] =
    useState("");

  const requestId = useRef(0);

  const approvalBusy = useRef(false);

  // ========================================
  // LOAD ORDERS
  // ========================================

  const loadOrders = useCallback(
    async (silent = false) => {
      const id = ++requestId.current;

      if (!silent) {
        setLoading(true);
      }

      try {
        if (orderId) {
          const data = await adminApi(
            `/admin/orders/${encodeURIComponent(
              orderId
            )}`
          );

          const order = data?.order || data;

          if (
            String(order?._id) !==
            String(orderId)
          ) {
            throw new Error("Order not found.");
          }

          if (id !== requestId.current) {
            return;
          }

          setOrders([order]);
          setError("");

          return;
        }

        const params = new URLSearchParams({
          page: String(page),
          limit: "20"
        });

        if (status !== "all") {
          params.set("status", status);
        }

        if (paymentStatus !== "all") {
          params.set(
            "paymentStatus",
            paymentStatus
          );
        }

        if (paymentMethod !== "all") {
          params.set(
            "paymentMethod",
            paymentMethod
          );
        }

        if (confirmation !== "all") {
          params.set(
            "confirmation",
            confirmation
          );
        }

        if (search) {
          params.set("q", search);
        }

        const data = await adminApi(
          `/admin/orders?${params.toString()}`
        );

        if (
          !data ||
          !Array.isArray(data.orders)
        ) {
          throw new Error(
            "Invalid orders response"
          );
        }

        if (id !== requestId.current) {
          return;
        }

        const nextPages = Math.max(
          1,
          Number(data.pages) || 1
        );

        setOrders(data.orders);
        setTotal(Number(data.total) || 0);
        setPages(nextPages);
        setError("");

        if (page > nextPages) {
          setPage(nextPages);
        }
      } catch (loadError) {
        if (
          id === requestId.current &&
          !silent
        ) {
          setError(
            loadError.message ||
              "Unable to load orders."
          );

          setOrders([]);
        }
      } finally {
        if (id === requestId.current) {
          setLoading(false);
        }
      }
    },
    [
      page,
      search,
      status,
      paymentStatus,
      paymentMethod,
      confirmation,
      orderId
    ]
  );

  // ========================================
  // INITIAL LOAD
  // ========================================

  useEffect(() => {
    loadOrders();

    return () => {
      requestId.current += 1;
    };
  }, [loadOrders]);

  // ========================================
  // AUTOMATIC REFRESH
  // ========================================

  useEffect(() => {
    if (loading) return;

    const timer = setInterval(() => {
      if (
        approvalBusy.current ||
        document.visibilityState !== "visible"
      ) {
        return;
      }

      loadOrders(true);
    }, 15000);

    return () => clearInterval(timer);
  }, [loadOrders, loading]);

  // ========================================
  // SEARCH AND FILTERS
  // ========================================

  function viewOrder(order) {
    navigate(`/orders/${order._id}`, {
      state: {
        filters: {
          status,
          paymentStatus,
          paymentMethod,
          confirmation,
          searchInput,
          search,
          page
        }
      }
    });
  }

  function backToOrders() {
    navigate("/orders", {
      state: {
        filters: savedFilters
      }
    });
  }

  function applySearch(event) {
    event.preventDefault();

    if (approvalBusy.current) return;

    const nextSearch = searchInput.trim();

    setSuccess("");

    if (
      nextSearch === search &&
      page === 1
    ) {
      loadOrders();
      return;
    }

    setPage(1);
    setSearch(nextSearch);
  }

  function changeFilter(setter, value) {
    if (approvalBusy.current) return;

    setPage(1);
    setter(value);
    setSuccess("");
  }

  function clearFilters() {
    if (approvalBusy.current) return;

    setStatus("all");
    setPaymentStatus("all");
    setPaymentMethod("all");
    setConfirmation("all");
    setSearchInput("");
    setSearch("");
    setPage(1);
    setSuccess("");
  }

  function updateOrder(updatedOrder) {
    if (!updatedOrder?._id) return;

    setOrders(current =>
      current.map(existing =>
        String(existing._id) ===
        String(updatedOrder._id)
          ? updatedOrder
          : existing
      )
    );
  }

  // ========================================
  // ADMIN APPROVE SELLER ORDER
  // ========================================

  async function approveSellerOrder(
    order,
    shipment
  ) {
    if (approvalBusy.current) return;

    if (!canApproveShipment(order, shipment)) {
      setError(
        "This seller order is not eligible for approval."
      );

      return;
    }

    const confirmed = window.confirm(
      `Approve the order for ${shipment.sellerName}? The seller will be allowed to start fulfillment.`
    );

    if (!confirmed) return;

    approvalBusy.current = true;

    requestId.current += 1;

    const key =
      `${order._id}:${shipment.sellerId}`;

    setApprovingKey(key);
    setError("");
    setSuccess("");

    try {
      const result = await adminApi(
        `/admin/orders/${order._id}/sellers/${shipment.sellerId}/confirm`,
        {
          method: "PATCH",
          body: {}
        }
      );

      updateOrder(result?.order);

      setSuccess(
        result?.message ||
          `${shipment.sellerName}'s order approved successfully.`
      );

      await loadOrders(true);
    } catch (approveError) {
      setError(
        approveError.message ||
          "Unable to approve seller order."
      );
    } finally {
      approvalBusy.current = false;

      setApprovingKey("");
    }
  }

  // ========================================
  // PAGE SUMMARY
  // ========================================

  const pageBusy =
    loading || Boolean(approvingKey);

  const awaitingApprovalCount =
    orders.filter(isAwaitingAdmin).length;

  const awaitingPaymentCount =
    orders.filter(
      order =>
        order.paymentStatus === "pending" &&
        order.orderStatus !== "cancelled"
    ).length;

  const paidCount = orders.filter(
    order =>
      order.paymentStatus === "paid" &&
      order.paymentVerified === true
  ).length;

  const codCount = orders.filter(
    order => order.paymentMethod === "cod"
  ).length;

  const collectedCodCount = orders.filter(
    order =>
      order.paymentMethod === "cod" &&
      order.paymentStatus === "paid" &&
      order.paymentVerified === true
  ).length;

  // ========================================
  // ORDER DETAILS PAGE
  // ========================================

  if (isDetailsPage) {
    const selected = orders.find(
      order =>
        String(order._id) === String(orderId)
    );

    return (
      <section className="orders-page ao-page ao-details-page">
        <button
          type="button"
          className="ao-back-button"
          disabled={Boolean(approvingKey)}
          onClick={backToOrders}
        >
          ← Back to Orders
        </button>

        <div className="page-heading">
          <div>
            <h1>Order Details</h1>

            <p>
              Approval, shipments and payment
              information
            </p>
          </div>

          <button
            type="button"
            disabled={pageBusy}
            onClick={() => loadOrders()}
          >
            Refresh
          </button>
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {success && (
          <p
            className="ao-success"
            role="status"
          >
            {success}
          </p>
        )}

        {loading ? (
          <p>Loading order details...</p>
        ) : selected ? (
          <OrderCard
            order={selected}
            pageBusy={pageBusy}
            approvingKey={approvingKey}
            onApprove={approveSellerOrder}
          />
        ) : (
          <p>Order details unavailable.</p>
        )}
      </section>
    );
  }

  // ========================================
  // ORDERS LIST PAGE
  // ========================================

  return (
    <section className="orders-page ao-page">
      <div className="page-heading">
        <div>
          <h1>Orders &amp; Payments</h1>

          <p>
            Review seller-confirmed orders,
            approve fulfillment, monitor payments
            and shipment progress.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadOrders()}
          disabled={pageBusy}
        >
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      {/* FILTERS */}

      <form
        className="orders-filters"
        onSubmit={applySearch}
      >
        <OrderFilter
          label="Order status"
          value={status}
          disabled={Boolean(approvingKey)}
          options={ORDER_STATUSES}
          allLabel="All statuses"
          onChange={value =>
            changeFilter(setStatus, value)
          }
        />

        <OrderFilter
          label="Confirmation"
          value={confirmation}
          disabled={Boolean(approvingKey)}
          options={["awaiting_admin"]}
          allLabel="All confirmations"
          format={() =>
            "Awaiting admin approval"
          }
          onChange={value =>
            changeFilter(
              setConfirmation,
              value
            )
          }
        />

        <OrderFilter
          label="Payment status"
          value={paymentStatus}
          disabled={Boolean(approvingKey)}
          options={PAYMENT_STATUSES}
          allLabel="All payment statuses"
          onChange={value =>
            changeFilter(
              setPaymentStatus,
              value
            )
          }
        />

        <OrderFilter
          label="Payment method"
          value={paymentMethod}
          disabled={Boolean(approvingKey)}
          options={PAYMENT_METHODS}
          allLabel="All payment methods"
          format={paymentMethodLabel}
          onChange={value =>
            changeFilter(
              setPaymentMethod,
              value
            )
          }
        />

        <label className="orders-search">
          Search orders

          <input
            value={searchInput}
            disabled={Boolean(approvingKey)}
            onChange={event =>
              setSearchInput(event.target.value)
            }
            placeholder="Order number, ID, customer, phone or pincode"
          />
        </label>

        <button
          type="submit"
          disabled={pageBusy}
        >
          Search
        </button>

        <button
          type="button"
          disabled={pageBusy}
          onClick={clearFilters}
        >
          Clear filters
        </button>
      </form>

      {/* MESSAGES */}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {success && (
        <p
          className="success"
          role="status"
          style={{
            padding: "12px 16px",
            background: "#ecfdf3",
            color: "#166534",
            border: "1px solid #bbf7d0",
            borderRadius: "8px"
          }}
        >
          {success}
        </p>
      )}

      {/* SUMMARY CARDS */}

      <div
        className="admin-order-summary-grid"
        aria-label="Order summary"
      >
        <article>
          <span>Total matching orders</span>

          <strong>
            {loading ? "—" : total}
          </strong>
        </article>

        <article>
          <span>Awaiting approval (page)</span>

          <strong>
            {loading
              ? "—"
              : awaitingApprovalCount}
          </strong>
        </article>

        <article>
          <span>Awaiting payment (page)</span>

          <strong>
            {loading
              ? "—"
              : awaitingPaymentCount}
          </strong>
        </article>

        <article>
          <span>Paid (page)</span>

          <strong>
            {loading ? "—" : paidCount}
          </strong>
        </article>

        <article>
          <span>COD orders (page)</span>

          <strong>
            {loading ? "—" : codCount}
          </strong>
        </article>

        <article>
          <span>COD collected (page)</span>

          <strong>
            {loading
              ? "—"
              : collectedCodCount}
          </strong>
        </article>
      </div>

      {/* ORDERS LIST */}

      {loading ? (
        <p
          className="orders-empty"
          role="status"
        >
          Loading orders...
        </p>
      ) : orders.length === 0 ? (
        <p className="orders-empty">
          {error
            ? "Unable to load orders."
            : "No orders match these filters."}
        </p>
      ) : (
        <OrdersTable
          orders={orders}
          pageBusy={pageBusy}
          onView={viewOrder}
        />
      )}

      {/* PAGINATION */}

      <div className="orders-pagination">
        <button
          type="button"
          disabled={pageBusy || page <= 1}
          onClick={() =>
            setPage(current => current - 1)
          }
        >
          Previous
        </button>

        <span>
          Page {page} of {pages}
        </span>

        <button
          type="button"
          disabled={pageBusy || page >= pages}
          onClick={() =>
            setPage(current => current + 1)
          }
        >
          Next
        </button>
      </div>
    </section>
  );
}