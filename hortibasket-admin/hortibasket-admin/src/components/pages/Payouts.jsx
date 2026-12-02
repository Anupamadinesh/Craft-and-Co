import {
  useCallback,
  useEffect,
  useRef,
  useState
} from "react";

import { adminApi } from "../../services/api.js";

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const SETTLEMENT_METHODS = {
  bank_transfer: "Bank transfer",
  upi: "UPI",
  other: "Other"
};

const EMPTY_DRAFT = {
  paymentReference: "",
  settlementMethod: "bank_transfer",
  settlementNote: "",
  settlementConfirmed: false
};

function formatMoney(value) {
  if (value == null || !Number.isFinite(Number(value))) {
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

function paymentMethodLabel(method) {
  return {
    cod: "Cash on delivery",
    online: "Online payment",
    unpaid: "Payment not selected"
  }[method] || "Unknown";
}

function payoutKey(payout) {
  return `${payout.orderId}:${payout.sellerId}`;
}

const inputStyle = {
  display: "block",
  width: "100%",
  boxSizing: "border-box",
  padding: "11px 12px",
  marginTop: "6px",
  border: "1px solid #d1d5db",
  borderRadius: "8px",
  background: "#ffffff",
  color: "#111827",
  fontSize: "14px"
};

const panelStyle = {
  display: "grid",
  gap: "12px",
  padding: "16px",
  marginTop: "16px",
  border: "1px solid #e5e7eb",
  borderRadius: "10px"
};

// ==========================================
// PAYOUT CARD
// ==========================================

function PayoutCard({
  payout,
  draft,
  busy,
  saving,
  onChange,
  onRecord
}) {
  const paid = payout.status === "paid";

  const eligible =
    payout.status === "pending" &&
    payout.eligible === true &&
    payout.paymentVerified === true;

  const items = Array.isArray(payout.items)
    ? payout.items
    : [];

  const canRecord =
    eligible &&
    !busy &&
    draft.paymentReference.trim().length > 0 &&
    Object.prototype.hasOwnProperty.call(
      SETTLEMENT_METHODS,
      draft.settlementMethod
    ) &&
    draft.settlementConfirmed === true;

  return (
    <article className="admin-payout-card">
      <div className="admin-payout-heading">
        <div>
          <h2>
            {payout.orderNumber || "Order"}
          </h2>

          <p>
            {payout.sellerName || "Seller"}
            {" · Customer: "}
            {payout.customerName || "Customer"}
          </p>

          <p>
            {formatDate(payout.createdAt)}
          </p>
        </div>

        <span
          className={
            `payout-chip payout-chip-${payout.status}`
          }
        >
          {paid
            ? "Paid"
            : eligible
              ? "Ready to pay"
              : "Not eligible"}
        </span>
      </div>

      {/* CUSTOMER PAYMENT DETAILS */}

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "12px",
          padding: "12px",
          marginTop: "12px",
          background: "#f3f4f6",
          borderRadius: "8px"
        }}
      >
        <span>
          <strong>Customer payment:</strong>{" "}
          {paymentMethodLabel(payout.paymentMethod)}
        </span>

        <span>
          <strong>Payment status:</strong>{" "}
          {paid
            ? payout.paymentStatus === "paid"
              ? "Paid"
              : "Historical record"
            : payout.paymentVerified
              ? "Verified"
              : "Not verified"}
        </span>
      </div>

      {/* ORDER ITEMS */}

      <ul className="admin-payout-items">
        {items.map((item, index) => (
          <li
            key={
              `${item.productId}-${item.variantId || ""}-${index}`
            }
          >
            <div>
              <span>
                {item.name} × {item.quantity}
              </span>

              {Object.keys(
                item.variantAttributes || {}
              ).length > 0 && (
                <small
                  style={{
                    display: "block",
                    marginTop: "4px",
                    color: "#6b7280"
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
                  style={{
                    display: "block",
                    color: "#6b7280"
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
        <p>
          Product details are unavailable for this record.
        </p>
      )}

      {/* PAYOUT BREAKDOWN */}

      <div className="admin-payout-breakdown">
        <span>
          Product total:{" "}
          {formatMoney(payout.grossAmount)}
        </span>

        <span>
          Included GST:{" "}
          {formatMoney(payout.taxAmount)}
        </span>

        <span>
          Commission base:{" "}
          {formatMoney(payout.commissionBase)}
        </span>

        <span>
          Commission ({payout.commissionRate}%):{" "}
          −{formatMoney(payout.commissionAmount)}
        </span>

        <strong>
          {paid ? "Amount paid" : "Estimated payable"}:{" "}
          {formatMoney(payout.payableAmount)}
        </strong>
      </div>

      {/* RECORD SETTLEMENT */}

      {!paid && eligible && (
        <form
          className="admin-payout-action"
          style={panelStyle}
          onSubmit={(event) => {
            event.preventDefault();

            if (canRecord) {
              onRecord(payout);
            }
          }}
        >
          <h3>Record seller settlement</h3>

          <p
            style={{
              margin: 0,
              color: "#6b7280",
              fontSize: "13px"
            }}
          >
            Record only a completed transfer.
            This form does not send money.
          </p>

          <label>
            Settlement method

            <select
              value={draft.settlementMethod}
              onChange={(event) =>
                onChange(
                  "settlementMethod",
                  event.target.value
                )
              }
              style={inputStyle}
              disabled={busy}
              required
            >
              {Object.entries(
                SETTLEMENT_METHODS
              ).map(([value, label]) => (
                <option
                  key={value}
                  value={value}
                >
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label>
            Transfer reference

            <input
              value={draft.paymentReference}
              maxLength={100}
              onChange={(event) =>
                onChange(
                  "paymentReference",
                  event.target.value
                )
              }
              placeholder={
                draft.settlementMethod === "upi"
                  ? "UPI transaction reference"
                  : "Bank UTR / settlement reference"
              }
              style={inputStyle}
              disabled={busy}
              required
            />
          </label>

          <label>
            Settlement note (optional)

            <textarea
              value={draft.settlementNote}
              maxLength={500}
              rows={3}
              placeholder="Additional settlement details"
              onChange={(event) =>
                onChange(
                  "settlementNote",
                  event.target.value
                )
              }
              style={inputStyle}
              disabled={busy}
            />
          </label>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              padding: "12px",
              background: "#f3f4f6",
              borderRadius: "8px"
            }}
          >
            <input
              type="checkbox"
              checked={draft.settlementConfirmed}
              onChange={(event) =>
                onChange(
                  "settlementConfirmed",
                  event.target.checked
                )
              }
              style={{
                width: "17px",
                height: "17px",
                flexShrink: 0
              }}
              disabled={busy}
              required
            />

            <span>
              I confirm that{" "}
              <strong>
                {formatMoney(payout.payableAmount)}
              </strong>{" "}
              has actually been transferred
              to this seller.
            </span>
          </label>

          <button
            type="submit"
            disabled={!canRecord}
            style={{
              padding: "12px 18px",
              background: "#166534",
              color: "#ffffff",
              border: "none",
              borderRadius: "8px",
              fontWeight: 600,
              opacity: canRecord ? 1 : 0.5,
              cursor: canRecord
                ? "pointer"
                : "not-allowed"
            }}
          >
            {saving
              ? "Recording payout..."
              : "Record as paid"}
          </button>
        </form>
      )}

      {!paid && !eligible && (
        <p className="error">
          {payout.blockReason ||
            "This payout is not eligible for settlement."}
        </p>
      )}

      {/* PAID HISTORY */}

      {paid && (
        <div
          className="admin-payout-paid"
          style={panelStyle}
        >
          <h3>Settlement details</h3>

          <p>
            <strong>Paid amount:</strong>{" "}
            {formatMoney(payout.payableAmount)}
          </p>

          <p>
            <strong>Paid at:</strong>{" "}
            {formatDate(payout.paidAt)}
          </p>

          <p>
            <strong>Settlement method:</strong>{" "}
            {SETTLEMENT_METHODS[
              payout.settlementMethod
            ] || "Not recorded"}
          </p>

          <p>
            <strong>Transfer reference:</strong>{" "}
            {payout.paymentReference || "Not recorded"}
          </p>

          {payout.settlementNote && (
            <p>
              <strong>Note:</strong>{" "}
              {payout.settlementNote}
            </p>
          )}

          <span className="payout-chip payout-chip-paid">
            Settlement recorded
          </span>
        </div>
      )}
    </article>
  );
}

// ==========================================
// ADMIN PAYOUTS PAGE
// ==========================================

export default function Payouts() {
  const [status, setStatus] = useState("pending");

  const [payouts, setPayouts] = useState([]);

  const [drafts, setDrafts] = useState({});

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [commissionRate, setCommissionRate] =
    useState(8.5);

  const [loading, setLoading] = useState(true);

  const [busyKey, setBusyKey] = useState("");

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const requestId = useRef(0);
  const recordingBusy = useRef(false);

  // ========================================
  // LOAD PAYOUTS
  // ========================================

  const loadPayouts = useCallback(
    async (silent = false) => {
      const id = ++requestId.current;

      if (!silent) {
        setLoading(true);
      }

      try {
        const params = new URLSearchParams({
          status,
          page: String(page),
          limit: "20"
        });

        if (search) {
          params.set("q", search);
        }

        const data = await adminApi(
          `/admin/payouts?${params.toString()}`
        );

        if (
          !data ||
          !Array.isArray(data.payouts)
        ) {
          throw new Error(
            "Invalid payouts response."
          );
        }

        if (id !== requestId.current) {
          return;
        }

        const nextPages = Math.max(
          1,
          Number(data.pages) || 1
        );

        setPayouts(data.payouts);
        setPages(nextPages);
        setTotal(Number(data.total) || 0);

        if (
          typeof data.commissionRate === "number" &&
          Number.isFinite(data.commissionRate)
        ) {
          setCommissionRate(data.commissionRate);
        }

        if (page > nextPages) {
          setPage(nextPages);
        }

        if (!silent) {
          setError("");
        }

      } catch (loadError) {
        if (id !== requestId.current) {
          return;
        }

        if (!silent) {
          setPayouts([]);

          setError(
            loadError.message ||
            "Unable to load payouts."
          );
        }

      } finally {
        if (id === requestId.current) {
          setLoading(false);
        }
      }
    },
    [page, search, status]
  );

  // ========================================
  // INITIAL LOAD
  // ========================================

  useEffect(() => {
    loadPayouts();

    return () => {
      requestId.current += 1;
    };
  }, [loadPayouts]);

  // ========================================
  // AUTO REFRESH
  // ========================================

  useEffect(() => {
    if (loading) return;

    const timer = setInterval(() => {
      if (
        recordingBusy.current ||
        document.visibilityState !== "visible"
      ) {
        return;
      }

      loadPayouts(true);
    }, 15000);

    return () => clearInterval(timer);
  }, [loadPayouts, loading]);

  // ========================================
  // UPDATE SETTLEMENT FORM
  // ========================================

  function updateDraft(key, field, value) {
    if (recordingBusy.current) return;

    setDrafts((current) => {
      const previous = current[key] || EMPTY_DRAFT;

      return {
        ...current,

        [key]: {
          ...previous,

          ...(field !== "settlementConfirmed"
            ? { settlementConfirmed: false }
            : {}),

          [field]: value
        }
      };
    });
  }

  // ========================================
  // RECORD COMPLETED PAYOUT
  // ========================================

  async function recordPaid(payout) {
    if (recordingBusy.current) return;

    const key = payoutKey(payout);

    const draft = drafts[key] || EMPTY_DRAFT;

    const paymentReference =
      draft.paymentReference.trim();

    const settlementNote =
      draft.settlementNote.trim();

    if (
      payout.status !== "pending" ||
      payout.eligible !== true ||
      payout.paymentVerified !== true
    ) {
      setError(
        "This payout is not eligible for settlement."
      );
      return;
    }

    if (
      typeof payout.payableAmount !== "number" ||
      !Number.isFinite(payout.payableAmount) ||
      payout.payableAmount < 0
    ) {
      setError("Invalid payout amount.");
      return;
    }

    if (
      !paymentReference ||
      paymentReference.length > 100
    ) {
      setError(
        "Enter a valid transfer reference."
      );
      return;
    }

    if (
      !Object.prototype.hasOwnProperty.call(
        SETTLEMENT_METHODS,
        draft.settlementMethod
      )
    ) {
      setError(
        "Select a valid settlement method."
      );
      return;
    }

    if (settlementNote.length > 500) {
      setError(
        "Settlement note must not exceed 500 characters."
      );
      return;
    }

    if (draft.settlementConfirmed !== true) {
      setError(
        "Confirm that the actual transfer is complete."
      );
      return;
    }

    const confirmed = window.confirm(
      `Record completed settlement of ${formatMoney(
        payout.payableAmount
      )} for ${payout.sellerName}?`
    );

    if (!confirmed) return;

    recordingBusy.current = true;

    requestId.current += 1;

    setBusyKey(key);
    setError("");
    setMessage("");

    try {
      await adminApi(
        `/admin/payouts/${payout.orderId}/sellers/${payout.sellerId}`,
        {
          method: "PATCH",

          body: {
            paymentReference,

            settlementMethod:
              draft.settlementMethod,

            settlementNote,

            settlementConfirmed: true
          }
        }
      );

      setMessage(
        `Payout recorded successfully for ${payout.sellerName} (${payout.orderNumber}).`
      );

      setDrafts((current) => {
        const next = { ...current };

        delete next[key];

        return next;
      });

      // Remove the completed payout immediately.

      setPayouts((current) =>
        current.filter(
          (item) => payoutKey(item) !== key
        )
      );

      setTotal((current) =>
        Math.max(0, current - 1)
      );

      await loadPayouts();

    } catch (requestError) {
      setError(
        requestError.message ||
        "Unable to record payout. Refresh before retrying."
      );

    } finally {
      recordingBusy.current = false;
      setBusyKey("");
    }
  }

  // ========================================
  // FILTERS AND SEARCH
  // ========================================

  function changeStatus(value) {
    if (recordingBusy.current) return;

    if (status === value && page === 1) {
      return;
    }

    setLoading(true);
    setError("");
    setMessage("");
    setDrafts({});
    setPage(1);
    setStatus(value);
  }

  function applySearch(event) {
    event.preventDefault();

    if (recordingBusy.current) return;

    const nextSearch = searchInput.trim();

    setMessage("");

    if (
      nextSearch === search &&
      page === 1
    ) {
      loadPayouts();
      return;
    }

    setLoading(true);
    setPage(1);
    setSearch(nextSearch);
  }

  function clearSearch() {
    if (recordingBusy.current) return;

    setSearchInput("");
    setMessage("");

    if (!search && page === 1) {
      loadPayouts();
      return;
    }

    setLoading(true);
    setSearch("");
    setPage(1);
  }

  const pageBusy =
    loading || Boolean(busyKey);

  const pageGross = payouts.reduce(
    (sum, payout) =>
      sum + (Number(payout.grossAmount) || 0),
    0
  );

  const pageCommission = payouts.reduce(
    (sum, payout) =>
      sum + (Number(payout.commissionAmount) || 0),
    0
  );

  const pagePayable = payouts.reduce(
    (sum, payout) =>
      sum + (Number(payout.payableAmount) || 0),
    0
  );

  // ========================================
  // PAGE UI
  // ========================================

  return (
    <section className="admin-payouts">
      <div className="page-heading">
        <div>
          <h1>Seller payouts</h1>

          <p>
            Manage eligible seller settlements
            and review completed payout history.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadPayouts()}
          disabled={pageBusy}
        >
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      {/* PAYOUT POLICY */}

      <p className="admin-payout-note">
        Payouts require verified customer payment,
        completed seller delivery and the required
        order confirmations.

        {" "}

        Platform commission is {commissionRate}%
        of product value before GST.

        {" "}

        TCS, GST on commission and transfer charges
        are excluded from this estimate.

        {" "}

        Record settlement only after the actual
        transfer has been completed.
      </p>

      {/* STATUS TABS */}

      <div className="filters">
        {["pending", "paid"].map((value) => (
          <button
            type="button"
            key={value}
            className={
              status === value ? "active" : ""
            }
            onClick={() => changeStatus(value)}
            disabled={pageBusy}
          >
            {value === "pending"
              ? "Ready to pay"
              : "Paid history"}
          </button>
        ))}
      </div>

      {/* SEARCH */}

      <form
        className="admin-payout-search"
        onSubmit={applySearch}
      >
        <input
          value={searchInput}
          onChange={(event) =>
            setSearchInput(event.target.value)
          }
          placeholder="Search order, seller, customer or reference"
          aria-label="Search payouts"
          disabled={pageBusy}
        />

        <button
          type="submit"
          disabled={pageBusy}
        >
          Search
        </button>

        <button
          type="button"
          onClick={clearSearch}
          disabled={pageBusy}
        >
          Clear
        </button>
      </form>

      {/* MESSAGES */}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {message && (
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
          {message}
        </p>
      )}

      {/* SUMMARY CARDS */}

      <div
        className="admin-order-summary-grid"
        style={{ margin: "18px 0" }}
      >
        <article>
          <span>
            {status === "pending"
              ? "Eligible payouts"
              : "Completed payouts"}
          </span>

          <strong>
            {loading ? "—" : total}
          </strong>
        </article>

        <article>
          <span>Product value (page)</span>

          <strong>
            {loading
              ? "—"
              : formatMoney(pageGross)}
          </strong>
        </article>

        <article>
          <span>Commission (page)</span>

          <strong>
            {loading
              ? "—"
              : formatMoney(pageCommission)}
          </strong>
        </article>

        <article>
          <span>
            {status === "pending"
              ? "Payable (page)"
              : "Paid amount (page)"}
          </span>

          <strong>
            {loading
              ? "—"
              : formatMoney(pagePayable)}
          </strong>
        </article>
      </div>

      {/* PAYOUT COUNT */}

      <p className="admin-payout-count">
        {loading
          ? "Loading payouts..."
          : `${total} ${
              status === "pending"
                ? "eligible"
                : "completed"
            } payout${total === 1 ? "" : "s"}`}
      </p>

      {/* PAYOUT LIST */}

      {loading ? (
        <p
          className="orders-empty"
          role="status"
        >
          Loading payouts...
        </p>
      ) : payouts.length === 0 ? (
        <div
          className="orders-empty"
          style={{
            padding: "30px 20px",
            textAlign: "center"
          }}
        >
          <h3>
            {error
              ? "Unable to load payouts"
              : status === "pending"
                ? "No eligible payouts"
                : "No completed payouts"}
          </h3>

          <p>
            {error
              ? "Refresh the page to try again."
              : status === "pending"
                ? "Orders will appear here after delivery and customer payment verification."
                : "Completed seller settlements will appear here."}
          </p>
        </div>
      ) : (
        <div className="admin-payout-list">
          {payouts.map((payout) => {
            const key = payoutKey(payout);

            return (
              <PayoutCard
                key={key}
                payout={payout}
                draft={drafts[key] || EMPTY_DRAFT}
                busy={pageBusy}
                saving={busyKey === key}
                onChange={(field, value) =>
                  updateDraft(key, field, value)
                }
                onRecord={recordPaid}
              />
            );
          })}
        </div>
      )}

      {/* PAGINATION */}

      <div className="orders-pagination">
        <button
          type="button"
          disabled={pageBusy || page <= 1}
          onClick={() => {
            setLoading(true);

            setPage((current) => current - 1);
          }}
        >
          Previous
        </button>

        <span>
          Page {page} of {pages}
        </span>

        <button
          type="button"
          disabled={pageBusy || page >= pages}
          onClick={() => {
            setLoading(true);

            setPage((current) => current + 1);
          }}
        >
          Next
        </button>
      </div>
    </section>
  );
}