import {
  useCallback,
  useEffect,
  useRef,
  useState
} from "react";

import { useAuth } from "../context/AuthContext.jsx";
import "./Payouts.css";

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const STATUS_CONFIG = {
  pending: {
    label: "Ready for payout",
    color: "#166534",
    background: "#dcfce7",
    description: "Awaiting settlement by admin."
  },

  paid: {
    label: "Paid",
    color: "#166534",
    background: "#dcfce7",
    description: "Seller settlement recorded."
  },

  awaiting_delivery: {
    label: "Awaiting delivery",
    color: "#1d4ed8",
    background: "#dbeafe",
    description: "Complete delivery of all active items."
  },

  awaiting_payment: {
    label: "Awaiting payment verification",
    color: "#92400e",
    background: "#fef3c7",
    description: "Customer payment must be verified."
  },

  blocked: {
    label: "On hold",
    color: "#991b1b",
    background: "#fee2e2",
    description: "This payout requires review."
  }
};

const SETTLEMENT_METHODS = {
  bank_transfer: "Bank transfer",
  upi: "UPI",
  other: "Other"
};

function formatMoney(value) {
  if (
    value == null ||
    !Number.isFinite(Number(value))
  ) {
    return "Unavailable";
  }

  return currency.format(Number(value));
}

function formatDate(value) {
  if (!value) return "Date unavailable";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString("en-IN");
}

function formatCount(value) {
  return (Number(value) || 0).toLocaleString("en-IN");
}

function paymentMethodLabel(method) {
  return {
    cod: "Cash on delivery",
    online: "Online payment",
    unpaid: "Payment not selected"
  }[method] || "Unknown";
}

function paymentStatusLabel(payout) {
  if (payout.paymentVerified === true) {
    return "Verified";
  }

  if (payout.paymentStatus === "paid") {
    return payout.status === "paid"
      ? "Paid"
      : "Awaiting verification";
  }

  if (payout.paymentStatus === "failed") {
    return "Failed";
  }

  if (payout.paymentStatus === "refunded") {
    return "Refunded";
  }

  if (payout.paymentStatus === "pending") {
    return "Pending";
  }

  return "Not recorded";
}

function StatusBadge({ status }) {
  const config = STATUS_CONFIG[status] || {
    label: "Unknown",
    color: "#374151",
    background: "#f3f4f6"
  };

  return (
    <span
      className={`payout-status payout-status-${status}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "6px 12px",
        borderRadius: "20px",
        fontSize: "12px",
        fontWeight: 600,
        color: config.color,
        background: config.background
      }}
    >
      {config.label}
    </span>
  );
}

// ==========================================
// SUMMARY CARD
// ==========================================

function SummaryCard({
  label,
  value,
  description,
  color
}) {
  return (
    <article className="card payout-stat">
      <span className="muted">
        {label}
      </span>

      <strong style={{ color }}>
        {value}
      </strong>

      <small>
        {description}
      </small>
    </article>
  );
}

// ==========================================
// PAYOUT RECORD
// ==========================================

function PayoutRecord({ payout }) {
  const paid = payout.status === "paid";

  const config =
    STATUS_CONFIG[payout.status];

  const items = Array.isArray(payout.items)
    ? payout.items
    : [];

  return (
    <article className="payout-record">
      <div className="payout-record-heading">
        <div>
          <strong>
            {payout.orderNumber || "Order"}
          </strong>

          <span>
            {payout.customerName || "Customer"}
            {" · "}
            {formatDate(payout.createdAt)}
          </span>
        </div>

        <StatusBadge status={payout.status} />
      </div>

      {/* CUSTOMER PAYMENT */}

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "16px",
          padding: "12px",
          margin: "14px 0",
          background: "#f8fafc",
          border: "1px solid #e5e7eb",
          borderRadius: "8px",
          fontSize: "13px"
        }}
      >
        <div>
          <span className="muted">
            Payment method
          </span>

          <strong
            style={{
              display: "block",
              marginTop: "4px"
            }}
          >
            {paymentMethodLabel(
              payout.paymentMethod
            )}
          </strong>
        </div>

        <div>
          <span className="muted">
            Customer payment
          </span>

          <strong
            style={{
              display: "block",
              marginTop: "4px"
            }}
          >
            {paymentStatusLabel(payout)}
          </strong>
        </div>
      </div>

      {/* ORDER ITEMS */}

      <ul className="payout-items">
        {items.map((item, index) => (
          <li
            key={
              `${item.productId}-${item.variantId || ""}-${index}`
            }
          >
            <div>
              <span>
                {item.name} ×{" "}
                {formatCount(item.quantity)}
              </span>

              {Object.keys(
                item.variantAttributes || {}
              ).length > 0 && (
                <small
                  className="muted"
                  style={{
                    display: "block",
                    marginTop: "4px"
                  }}
                >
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
                <small
                  className="muted"
                  style={{
                    display: "block",
                    marginTop: "4px"
                  }}
                >
                  SKU: {item.sku}
                </small>
              )}
            </div>

            <span>
              {formatMoney(item.subtotal)}
            </span>
          </li>
        ))}
      </ul>

      {items.length === 0 && (
        <p className="muted">
          Product details are unavailable
          for this historical record.
        </p>
      )}

      {/* FINANCIAL BREAKDOWN */}

      <dl className="payout-breakdown">
        <div>
          <dt>Product value</dt>

          <dd>
            {formatMoney(payout.grossAmount)}
          </dd>
        </div>

        <div>
          <dt>GST included</dt>

          <dd>
            {formatMoney(payout.taxAmount)}
          </dd>
        </div>

        <div>
          <dt>Commission base (before GST)</dt>

          <dd>
            {formatMoney(payout.commissionBase)}
          </dd>
        </div>

        <div>
          <dt>
            Commission ({payout.commissionRate}%)
          </dt>

          <dd>
            −{formatMoney(payout.commissionAmount)}
          </dd>
        </div>

        <div className="payout-net">
          <dt>
            {paid
              ? "Amount paid"
              : payout.status === "pending"
                ? "Eligible payable"
                : "Estimated earnings"}
          </dt>

          <dd>
            {formatMoney(payout.payableAmount)}
          </dd>
        </div>
      </dl>

      {/* PAYOUT STATUS INFORMATION */}

      {!paid && (
        <div
          style={{
            padding: "12px 14px",
            marginTop: "14px",
            borderRadius: "8px",
            background:
              config?.background || "#f3f4f6",
            color:
              config?.color || "#374151",
            fontSize: "13px"
          }}
        >
          <strong>
            {config?.label || "Status unavailable"}
          </strong>

          <p style={{ margin: "5px 0 0" }}>
            {payout.blockReason ||
              config?.description ||
              "Contact admin for more information."}
          </p>
        </div>
      )}

      {/* PAID SETTLEMENT DETAILS */}

      {paid && (
        <div
          className="payout-payment-reference"
          style={{
            padding: "14px",
            marginTop: "14px",
            background: "#f0fdf4",
            border: "1px solid #bbf7d0",
            borderRadius: "8px"
          }}
        >
          <strong>
            Settlement recorded
          </strong>

          <p>
            Paid amount:{" "}
            <strong>
              {formatMoney(payout.payableAmount)}
            </strong>
          </p>

          <p>
            Paid at:{" "}
            {formatDate(payout.paidAt)}
          </p>

          <p>
            Method:{" "}
            {SETTLEMENT_METHODS[
              payout.settlementMethod
            ] || "Not recorded"}
          </p>

          <p>
            Reference:{" "}
            <strong>
              {payout.paymentReference ||
                "Not recorded"}
            </strong>
          </p>
        </div>
      )}
    </article>
  );
}

// ==========================================
// SELLER PAYOUTS PAGE
// ==========================================

export default function Payouts() {
  const { call } = useAuth();

  const [data, setData] = useState(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const [status, setStatus] = useState("all");

  const [search, setSearch] = useState("");

  const [lastUpdated, setLastUpdated] =
    useState(null);

  const requestId = useRef(0);

  const requestBusy = useRef(false);

  // ========================================
  // FETCH PAYOUTS
  // ========================================

  const fetchPayouts = useCallback(
    async (silent = false) => {
      if (requestBusy.current) return;

      requestBusy.current = true;

      const id = ++requestId.current;

      if (!silent) {
        setLoading(true);
        setError("");
      }

      try {
        const response = await call(
          "/seller/payouts"
        );

        if (
          !response?.summary ||
          !Array.isArray(response.payouts)
        ) {
          throw new Error(
            "Invalid payouts response."
          );
        }

        if (id !== requestId.current) {
          return;
        }

        setData(response);

        setLastUpdated(new Date());

        setError("");

      } catch (loadError) {
        if (id !== requestId.current) {
          return;
        }

        setError(
          loadError.message ||
          "Unable to load payout records."
        );

      } finally {
        if (id === requestId.current) {
          requestBusy.current = false;
          setLoading(false);
        }
      }
    },
    [call]
  );

  // ========================================
  // INITIAL LOAD
  // ========================================

  useEffect(() => {
    fetchPayouts();

    return () => {
      requestId.current += 1;
      requestBusy.current = false;
    };
  }, [fetchPayouts]);

  // ========================================
  // AUTO REFRESH
  // ========================================

  useEffect(() => {
    const timer = setInterval(() => {
      if (
        requestBusy.current ||
        document.visibilityState !== "visible"
      ) {
        return;
      }

      fetchPayouts(true);
    }, 15000);

    return () => clearInterval(timer);
  }, [fetchPayouts]);

  // ========================================
  // SUMMARY
  // ========================================

  const summary = data?.summary || {};

  const payouts = data?.payouts || [];

  const commissionRate =
    data?.commissionRate ?? 8.5;

  const eligibleCount = payouts.filter(
    payout =>
      payout.status === "pending" &&
      payout.eligible === true
  ).length;

  const paidCount = payouts.filter(
    payout => payout.status === "paid"
  ).length;

  function summaryMoney(value) {
    return !data
      ? "—"
      : formatMoney(value);
  }

  // ========================================
  // SEARCH AND FILTERS
  // ========================================

  const searchQuery =
    search.trim().toLowerCase();

  const filteredPayouts = payouts.filter(
    payout => {
      if (
        status !== "all" &&
        payout.status !== status
      ) {
        return false;
      }

      if (!searchQuery) {
        return true;
      }

      const items = Array.isArray(payout.items)
        ? payout.items
        : [];

      const searchable = [
        payout.orderNumber,
        payout.customerName,
        payout.paymentReference,
        payout.orderId,

        ...items.map(item => item.name),

        ...items.map(item => item.sku)
      ];

      return searchable.some(value =>
        String(value || "")
          .toLowerCase()
          .includes(searchQuery)
      );
    }
  );

  // ========================================
  // PAGE UI
  // ========================================

  return (
    <section className="payouts-page">
      <div className="payouts-heading">
        <div>
          <h1>Payouts</h1>

          <p className="muted">
            Track your earnings, payment
            verification and seller settlements.
          </p>

          {lastUpdated && (
            <small className="muted">
              Last updated:{" "}
              {formatDate(lastUpdated)}
            </small>
          )}
        </div>

        <button
          type="button"
          className="btn"
          onClick={() => fetchPayouts()}
          disabled={loading}
        >
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      {/* PAYOUT POLICY */}

      <p className="payouts-note">
        Seller payouts require completed delivery,
        seller and admin confirmations, and verified
        customer payment.

        {" "}

        Platform commission is {commissionRate}%
        of product value before GST. GST is included
        in the seller payable amount.

        {" "}

        TCS, GST on commission and transfer charges
        are excluded from this estimate.

        {" "}

        Settlements are recorded manually by
        the admin after the actual transfer.
      </p>

      {/* ERROR MESSAGE */}

      {error && (
        <p
          className="payouts-error"
          role="alert"
        >
          {data
            ? "Showing last loaded records. Refresh failed: "
            : "Payouts could not be loaded: "}

          {error}
        </p>
      )}

      {/* SUMMARY CARDS */}

      <div
        className="payouts-summary"
        aria-busy={loading}
      >
        <SummaryCard
          label="Ready for payout"
          value={summaryMoney(
            summary.pendingAmount
          )}
          description="Verified and eligible earnings"
          color="#166534"
        />

        <SummaryCard
          label="Total paid"
          value={summaryMoney(
            summary.paidAmount
          )}
          description="Settlements recorded by admin"
          color="#166534"
        />

        <SummaryCard
          label="Awaiting payment"
          value={summaryMoney(
            summary.awaitingPaymentAmount
          )}
          description="Customer payment verification pending"
          color="#b45309"
        />

        <SummaryCard
          label="Awaiting delivery"
          value={summaryMoney(
            summary.awaitingDeliveryAmount
          )}
          description="Estimated earnings from incomplete deliveries"
          color="#1d4ed8"
        />

        <SummaryCard
          label="On hold"
          value={summaryMoney(
            summary.blockedAmount
          )}
          description="Orders requiring review"
          color="#b91c1c"
        />

        <SummaryCard
          label="Eligible orders"
          value={
            data
              ? formatCount(eligibleCount)
              : "—"
          }
          description="Ready for seller settlement"
        />

        <SummaryCard
          label="Completed payouts"
          value={
            data
              ? formatCount(paidCount)
              : "—"
          }
          description="Previously recorded settlements"
        />
      </div>

      {/* PAYOUT LEDGER */}

      <section className="card payout-ledger">
        <div className="payout-ledger-heading">
          <div>
            <h2>Payout ledger</h2>

            <p className="muted">
              View estimated earnings,
              eligible payouts and settlement history.
            </p>
          </div>
        </div>

        {/* STATUS FILTERS */}

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "8px",
            margin: "16px 0"
          }}
        >
          {[
            ["all", "All payouts"],
            ["pending", "Ready to pay"],
            ["awaiting_payment", "Awaiting payment"],
            ["awaiting_delivery", "Awaiting delivery"],
            ["blocked", "On hold"],
            ["paid", "Paid"]
          ].map(([value, label]) => (
            <button
              type="button"
              key={value}
              onClick={() => setStatus(value)}
              aria-pressed={status === value}
              style={{
                padding: "9px 14px",
                borderRadius: "8px",
                border: "1px solid #d1d5db",
                background:
                  status === value
                    ? "#166534"
                    : "#ffffff",
                color:
                  status === value
                    ? "#ffffff"
                    : "#374151",
                fontWeight: 500,
                cursor: "pointer"
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* SEARCH */}

        <div
          style={{
            display: "flex",
            gap: "10px",
            marginBottom: "16px"
          }}
        >
          <input
            type="search"
            value={search}
            onChange={event =>
              setSearch(event.target.value)
            }
            placeholder="Search order, product, SKU or reference"
            aria-label="Search payout records"
            style={{
              width: "100%",
              padding: "11px 13px",
              border: "1px solid #d1d5db",
              borderRadius: "8px",
              fontSize: "14px",
              boxSizing: "border-box"
            }}
          />

          {search && (
            <button
              type="button"
              className="btn"
              onClick={() => setSearch("")}
            >
              Clear
            </button>
          )}
        </div>

        {data && (
          <p className="muted">
            Showing {formatCount(
              filteredPayouts.length
            )} of {formatCount(
              payouts.length
            )} records
          </p>
        )}

        {/* PAYOUT RECORDS */}

        {loading && !data ? (
          <p
            className="payouts-empty"
            role="status"
          >
            Loading payout records...
          </p>
        ) : !data ? (
          <p className="payouts-empty">
            Payout records are unavailable.
          </p>
        ) : filteredPayouts.length === 0 ? (
          <div
            className="payouts-empty"
            style={{
              padding: "28px 16px",
              textAlign: "center"
            }}
          >
            <h3>
              No payout records found
            </h3>

            <p className="muted">
              {status !== "all" || search
                ? "No records match the selected filters."
                : "Your order earnings will appear here when active orders are available."}
            </p>

            {(status !== "all" || search) && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setStatus("all");
                  setSearch("");
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="payout-records">
            {filteredPayouts.map(payout => (
              <PayoutRecord
                key={payout.orderId}
                payout={payout}
              />
            ))}
          </div>
        )}
      </section>
    </section>
  );
}