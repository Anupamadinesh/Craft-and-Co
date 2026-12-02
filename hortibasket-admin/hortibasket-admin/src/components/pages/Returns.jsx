import { useCallback, useEffect, useMemo, useState } from "react";
import { adminApi } from "../../services/api.js";
import "./AdminReturns.css";

const STATUS_LABELS = {
  requested: "Needs seller review",
  seller_reviewed: "Awaiting admin review",
  approved: "Approved",
  rejected: "Declined",
  pickup_scheduled: "Pickup scheduled",
  picked_up: "Picked up",
  received: "Received for inspection",
  inspected: "Inspection complete",
  refund_initiated: "Refund initiated",
  refunded: "Refund completed",
  replacement_processing: "Replacement processing",
  replacement_shipped: "Replacement shipped",
  replacement_delivered: "Replacement delivered",
  cancelled: "Cancelled"
};

const REASONS = {
  damaged: "Item arrived damaged",
  defective: "Item is defective",
  wrong_product: "Wrong product received",
  not_as_described: "Not as described",
  missing_parts: "Parts or accessories missing",
  other: "Other issue"
};

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2
});

function date(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleString("en-IN");
}

function ReturnCard({ request, note, onNote, busy, onReview, onCompleteRefund }) {
  const [refundAmount, setRefundAmount] = useState(String(request.maxRefundAmount || ""));
  const [refundMethod, setRefundMethod] = useState("upi");
  const [refundReference, setRefundReference] = useState("");
  const [refundNote, setRefundNote] = useState("");
  const canReview = request.status === "seller_reviewed" &&
    request.sellerDecision === "accepted" &&
    request.adminDecision === "pending";
  const canResolveFailedInspection = request.status === "inspected" &&
    request.inspectionStatus === "failed" &&
    request.adminDecision === "approved";

  return (
    <article className="admin-return-card">
      <header className="admin-return-card-header">
        <div>
          <span className="admin-return-reference">{request.returnNumber} · Order #{request.orderNumber}</span>
          <h2>{request.requestType === "replacement" ? "Replacement request" : "Return for refund"}</h2>
          <p>{request.sellerName || "Seller"} · {request.productName} · Qty {request.quantity}</p>
        </div>
        <span className={`admin-return-status ${request.status === "rejected" ? "rejected" : request.status === "refunded" || request.status === "replacement_delivered" ? "complete" : ""}`}>
          {STATUS_LABELS[request.status] || request.status}
        </span>
      </header>

      <div className="admin-return-grid">
        <div><span>Customer reason</span><strong>{REASONS[request.reason] || request.reason}</strong></div>
        <div><span>Seller decision</span><strong>{request.sellerDecision || "pending"}</strong></div>
        <div><span>Admin decision</span><strong>{request.adminDecision || "pending"}</strong></div>
        <div><span>Refund limit</span><strong>{currency.format(Number(request.maxRefundAmount || 0))}</strong></div>
        <div><span>Requested</span><strong>{date(request.createdAt)}</strong></div>
        <div><span>Last updated</span><strong>{date(request.updatedAt)}</strong></div>
      </div>

      {request.description && <p className="admin-return-description">Customer details: {request.description}</p>}
      {request.sellerNote && <p className="admin-return-note"><strong>Seller note:</strong> {request.sellerNote}</p>}
      {request.adminNote && <p className="admin-return-note"><strong>Admin note:</strong> {request.adminNote}</p>}
      {request.inspectionNote && <p className="admin-return-note"><strong>Inspection:</strong> {request.inspectionNote} · {request.inspectionStatus}</p>}
      {request.pickupAddress && (
        <details className="admin-return-address">
          <summary>Pickup address</summary>
          <p>{request.pickupAddress.name} · {request.pickupAddress.phone}</p>
          <p>{request.pickupAddress.address}, {request.pickupAddress.pincode}</p>
        </details>
      )}

      {request.history?.length > 0 && (
        <details className="admin-return-history">
          <summary>Request activity ({request.history.length})</summary>
          <ol>
            {[...request.history].reverse().map((entry, index) => (
              <li key={`${entry.status}-${entry.createdAt}-${index}`}>
                <strong>{STATUS_LABELS[entry.status] || entry.status}</strong>
                <span>{entry.role} · {date(entry.createdAt)}</span>
                {entry.message && <p>{entry.message}</p>}
              </li>
            ))}
          </ol>
        </details>
      )}

      {(request.status === "refunded" || request.refundStatus === "completed") && (
        <p className="admin-return-completion">Refund sent: {currency.format(Number(request.refundAmount || 0))} · {request.refundReference || "Reference unavailable"}</p>
      )}
      {request.requestType === "replacement" && request.replacementTrackingNumber && (
        <p className="admin-return-completion">Replacement tracking: {request.replacementTrackingNumber}{request.replacementEstimatedDeliveryAt ? ` · Estimated delivery ${date(request.replacementEstimatedDeliveryAt)}` : ""}{request.replacementDeliveredAt ? ` · Delivered ${date(request.replacementDeliveredAt)}` : ""}</p>
      )}

      {request.requestType === "return" && request.status === "inspected" && request.inspectionStatus === "passed" && (
        <div className="admin-return-review">
          <strong>Inspection passed · confirm the completed refund</strong>
          <label>Refund amount (max {currency.format(Number(request.maxRefundAmount || 0))})
            <input type="number" min="0.01" max={request.maxRefundAmount} step="0.01" value={refundAmount} onChange={event => setRefundAmount(event.target.value)} />
          </label>
          <label>Refund method
            <select value={refundMethod} onChange={event => setRefundMethod(event.target.value)}>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="original_payment_method">Original payment method</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label>Refund transaction reference
            <input value={refundReference} onChange={event => setRefundReference(event.target.value)} maxLength={100} required />
          </label>
          <label>Customer update (optional)
            <textarea value={refundNote} onChange={event => setRefundNote(event.target.value)} rows={2} maxLength={500} placeholder="Add a short note" />
          </label>
          <div>
            <button className="admin-return-approve" type="button" disabled={busy || !refundReference.trim() || !refundAmount || Number(refundAmount) > Number(request.maxRefundAmount)} onClick={() => onCompleteRefund(request, { refundAmount: Number(refundAmount), refundMethod, refundReference, note: refundNote })}>{busy ? "Saving…" : "Confirm refund sent"}</button>
          </div>
        </div>
      )}

      {(canReview || canResolveFailedInspection) && (
        <div className="admin-return-review">
          <label>
            {canResolveFailedInspection ? "Inspection resolution note" : "Admin review note"}
            <textarea value={note} onChange={event => onNote(request._id, event.target.value)} rows={2} maxLength={500} placeholder="Add a note visible to the customer and seller" />
          </label>
          <div>
            <button className="admin-return-reject" type="button" disabled={busy} onClick={() => onReview(request, "rejected")}>{busy ? "Saving…" : canResolveFailedInspection ? "Close request" : "Reject request"}</button>
            {canReview && <button className="admin-return-approve" type="button" disabled={busy} onClick={() => onReview(request, "approved")}>{busy ? "Saving…" : "Approve request"}</button>}
          </div>
        </div>
      )}
    </article>
  );
}

export default function Returns() {
  const [requests, setRequests] = useState([]);
  const [filter, setFilter] = useState("all");
  const [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminApi("/admin/returns");
      setRequests(Array.isArray(data.returns) ? data.returns : []);
    } catch (err) {
      setError(err.message || "Unable to load return requests.");
    } finally {
      setLoading(false);
    }
  }, [refreshKey]);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => ({
    all: requests.length,
    review: requests.filter(request => request.status === "seller_reviewed" && request.adminDecision === "pending").length,
    refund: requests.filter(request => request.requestType === "return").length,
    replacement: requests.filter(request => request.requestType === "replacement").length
  }), [requests]);

  const visible = useMemo(() => requests.filter(request => {
    if (filter === "review") return request.status === "seller_reviewed" && request.adminDecision === "pending";
    if (filter === "refund") return request.requestType === "return";
    if (filter === "replacement") return request.requestType === "replacement";
    if (filter === "completed") return ["refunded", "replacement_delivered", "rejected", "cancelled"].includes(request.status);
    return true;
  }), [requests, filter]);

  async function review(request, decision) {
    setBusyId(request._id);
    setError("");
    try {
      await adminApi(`/admin/returns/${encodeURIComponent(request._id)}/review`, {
        method: "PATCH",
        body: { decision, note: notes[request._id] || "" }
      });
      setRefreshKey(key => key + 1);
    } catch (err) {
      setError(err.message || "Unable to update this request.");
    } finally {
      setBusyId("");
    }
  }

  async function completeRefund(request, details) {
    setBusyId(request._id);
    setError("");
    try {
      await adminApi(`/admin/returns/${encodeURIComponent(request._id)}/refund`, {
        method: "PATCH",
        body: details
      });
      setRefreshKey(key => key + 1);
    } catch (err) {
      setError(err.message || "Unable to record refund completion.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="admin-returns-page">
      <header className="admin-returns-heading">
        <div>
          <span>ORDER SUPPORT</span>
          <h1>Order Returns</h1>
          <p>Review requests from sellers and track customer resolutions.</p>
        </div>
        <button type="button" onClick={() => setRefreshKey(key => key + 1)} disabled={loading}>Refresh</button>
      </header>

      <div className="admin-returns-summary">
        <div><span>Total requests</span><strong>{counts.all}</strong></div>
        <div><span>Needs admin review</span><strong>{counts.review}</strong></div>
        <div><span>Refund requests</span><strong>{counts.refund}</strong></div>
        <div><span>Replacements</span><strong>{counts.replacement}</strong></div>
      </div>

      <nav className="admin-returns-filters" aria-label="Filter return requests">
        {[["all", "All requests"], ["review", "Needs review"], ["refund", "Refunds"], ["replacement", "Replacements"], ["completed", "Completed / closed"]].map(([value, label]) => (
          <button type="button" key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{label}</button>
        ))}
      </nav>

      {error && <p className="admin-returns-alert" role="alert">{error}</p>}
      {loading ? <div className="admin-returns-empty">Loading return requests…</div> : visible.length ? (
        <div className="admin-returns-list">
          {visible.map(request => (
            <ReturnCard key={request._id} request={request} note={notes[request._id] || ""} onNote={(id, value) => setNotes(current => ({ ...current, [id]: value }))} busy={busyId === request._id} onReview={review} onCompleteRefund={completeRefund} />
          ))}
        </div>
      ) : (
        <div className="admin-returns-empty">No requests match this view.</div>
      )}
    </section>
  );
}
