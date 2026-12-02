import { useCallback, useEffect, useMemo, useState } from "react";
import { getReturnRequests, reviewReturnRequest, updateReturnProgress } from "../services/orderService.js";
import { getImageUrl } from "../utils/imageURL.JS";
import "./Returns.css";

const STATUS_LABELS = {
  requested: "Needs your review",
  seller_reviewed: "Awaiting admin review",
  approved: "Approved by admin",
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

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-IN");
}

function money(value) {
  return Number.isFinite(Number(value))
    ? `₹${Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
    : "—";
}

function ReturnCard({ request, busy, note, onNote, onReview, onProgress }) {
  const [productCondition, setProductCondition] = useState("resellable");
  const [inspectionNote, setInspectionNote] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [estimatedDeliveryAt, setEstimatedDeliveryAt] = useState("");
  const [deliveredAt, setDeliveredAt] = useState(new Date().toISOString().slice(0, 10));
  const canReview = request.status === "requested" && request.sellerDecision === "pending";
  const variant = Object.entries(request.variantAttributes || {})
    .map(([key, value]) => `${key}: ${value}`)
    .join(" · ");

  return (
    <article className="seller-return-card">
      <div className="seller-return-topline">
        <div>
          <span className="seller-return-kicker">RETURN REQUEST · {request.returnNumber}</span>
          <h2>{request.requestType === "replacement" ? "Replacement" : "Return for refund"}</h2>
        </div>
        <span className={`seller-return-status ${request.status === "rejected" ? "is-rejected" : request.status === "refunded" || request.status === "replacement_delivered" ? "is-done" : ""}`}>
          {STATUS_LABELS[request.status] || request.status}
        </span>
      </div>

      <div className="seller-return-product">
        {request.img ? <img src={getImageUrl(request.img)} alt="" /> : <div className="seller-return-image-fallback">HB</div>}
        <div>
          <strong>{request.productName}</strong>
          {variant && <p>{variant}</p>}
          {request.sku && <p>SKU: {request.sku}</p>}
          <p>Order #{request.orderNumber} · Qty {request.quantity}</p>
          <p>Delivered {formatDate(request.deliveredAt)}</p>
        </div>
      </div>

      <div className="seller-return-details">
        <div><span>Customer reason</span><strong>{REASONS[request.reason] || request.reason}</strong></div>
        {request.description && <div><span>Details</span><strong>{request.description}</strong></div>}
        <div><span>Refund limit</span><strong>{money(request.maxRefundAmount)}</strong></div>
        <div><span>Seller decision</span><strong>{request.sellerDecision || "pending"}</strong></div>
        <div><span>Admin decision</span><strong>{request.adminDecision || "pending"}</strong></div>
      </div>

      {request.pickupAddress && (
        <details className="seller-return-address">
          <summary>Pickup address</summary>
          <p>{request.pickupAddress.name} · {request.pickupAddress.phone}</p>
          <p>{request.pickupAddress.address}, {request.pickupAddress.pincode}</p>
        </details>
      )}

      {(request.sellerNote || request.adminNote) && (
        <div className="seller-return-notes">
          {request.sellerNote && <p><strong>Your note:</strong> {request.sellerNote}</p>}
          {request.adminNote && <p><strong>Admin update:</strong> {request.adminNote}</p>}
        </div>
      )}

      {(request.refundStatus === "completed" || request.status === "refunded") && (
        <div className="seller-return-completion">
          Refund completed · {money(request.refundAmount)} · {formatDate(request.refundedAt)}
        </div>
      )}
      {request.requestType === "replacement" && request.replacementTrackingNumber && (
        <div className="seller-return-completion">
          Replacement tracking: {request.replacementTrackingNumber}
          {request.replacementEstimatedDeliveryAt && ` · Estimated delivery ${formatDate(request.replacementEstimatedDeliveryAt)}`}
          {request.replacementDeliveredAt && ` · Delivered ${formatDate(request.replacementDeliveredAt)}`}
        </div>
      )}

      {request.status === "approved" && (
        <div className="seller-return-progress-form">
          <strong>Request approved · record receipt and inspection</strong>
          <label>
            Returned product condition
            <select value={productCondition} onChange={event => setProductCondition(event.target.value)}>
              <option value="resellable">Passed inspection · resellable</option>
              <option value="damaged">Failed inspection · damaged</option>
              <option value="unusable">Failed inspection · unusable</option>
            </select>
          </label>
          <label>Inspection note<textarea value={inspectionNote} onChange={event => setInspectionNote(event.target.value)} rows={2} maxLength={500} placeholder="Optional inspection details" /></label>
          <button type="button" disabled={busy} onClick={() => onProgress(request, { action: "inspect_return", productCondition, note: inspectionNote })}>{busy ? "Saving…" : "Record received & inspection"}</button>
        </div>
      )}

      {request.status === "inspected" && request.inspectionStatus === "passed" && request.requestType === "replacement" && (
        <div className="seller-return-progress-form">
          <strong>Replacement approved · dispatch the replacement</strong>
          <p>Dispatching reserves the original quantity from your available inventory.</p>
          <label>Tracking number<input value={trackingNumber} onChange={event => setTrackingNumber(event.target.value)} maxLength={100} required /></label>
          <label>Tracking link (optional)<input type="url" value={trackingUrl} onChange={event => setTrackingUrl(event.target.value)} placeholder="https://…" /></label>
          <label>Estimated delivery date<input type="date" value={estimatedDeliveryAt} min={new Date().toISOString().slice(0, 10)} onChange={event => setEstimatedDeliveryAt(event.target.value)} required /></label>
          <button type="button" disabled={busy || !trackingNumber.trim() || !estimatedDeliveryAt} onClick={() => onProgress(request, { action: "dispatch_replacement", trackingNumber, trackingUrl, estimatedDeliveryAt })}>{busy ? "Saving…" : "Dispatch replacement"}</button>
        </div>
      )}

      {request.status === "replacement_shipped" && (
        <div className="seller-return-progress-form">
          <strong>Replacement is on the way</strong>
          <label>Actual delivery date<input type="date" value={deliveredAt} min={request.replacementShippedAt ? new Date(request.replacementShippedAt).toISOString().slice(0, 10) : undefined} max={new Date().toISOString().slice(0, 10)} onChange={event => setDeliveredAt(event.target.value)} required /></label>
          <button type="button" disabled={busy || !deliveredAt} onClick={() => onProgress(request, { action: "deliver_replacement", deliveredAt })}>{busy ? "Saving…" : "Mark replacement delivered"}</button>
        </div>
      )}

      {canReview && (
        <div className="seller-return-review">
          <label>
            Note for the customer and admin
            <textarea value={note} onChange={event => onNote(request._id, event.target.value)} maxLength={500} rows={2} placeholder="Add a short note (optional)" />
          </label>
          <div>
            <button type="button" className="seller-return-reject" disabled={busy} onClick={() => onReview(request, "rejected")}>{busy ? "Saving…" : "Reject request"}</button>
            <button type="button" className="seller-return-accept" disabled={busy} onClick={() => onReview(request, "accepted")}>{busy ? "Saving…" : "Accept for admin review"}</button>
          </div>
          <small>Accepted requests go to the admin for final review.</small>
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
      const data = await getReturnRequests();
      setRequests(Array.isArray(data.returns) ? data.returns : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load return requests.");
    } finally {
      setLoading(false);
    }
  }, [refreshKey]);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => ({
    all: requests.length,
    review: requests.filter(request => request.status === "requested" && request.sellerDecision === "pending").length,
    refund: requests.filter(request => request.requestType === "return").length,
    replacement: requests.filter(request => request.requestType === "replacement").length
  }), [requests]);

  const visible = useMemo(() => requests.filter(request => {
    if (filter === "review") return request.status === "requested" && request.sellerDecision === "pending";
    if (filter === "refund") return request.requestType === "return";
    if (filter === "replacement") return request.requestType === "replacement";
    return true;
  }), [requests, filter]);

  async function review(request, decision) {
    setBusyId(request._id);
    setError("");
    try {
      await reviewReturnRequest(request._id, decision, notes[request._id] || "");
      setRefreshKey(key => key + 1);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to update this request.");
    } finally {
      setBusyId("");
    }
  }

  async function progress(request, update) {
    setBusyId(request._id);
    setError("");
    try {
      await updateReturnProgress(request._id, update);
      setRefreshKey(key => key + 1);
    } catch (err) {
      setError(err.message || "Unable to update this request.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="seller-returns-page">
      <header className="seller-returns-heading">
        <div>
          <span>ORDER SUPPORT</span>
          <h1>Order Returns</h1>
          <p>Review customer requests and follow refund or replacement progress.</p>
        </div>
        <button type="button" className="seller-returns-refresh" onClick={() => setRefreshKey(key => key + 1)} disabled={loading}>Refresh</button>
      </header>

      <div className="seller-returns-summary">
        <div><span>Total requests</span><strong>{counts.all}</strong></div>
        <div><span>Needs your review</span><strong>{counts.review}</strong></div>
        <div><span>Refund requests</span><strong>{counts.refund}</strong></div>
        <div><span>Replacement requests</span><strong>{counts.replacement}</strong></div>
      </div>

      <nav className="seller-returns-filters" aria-label="Filter return requests">
        {[["all", "All requests"], ["review", "Needs review"], ["refund", "Refunds"], ["replacement", "Replacements"]].map(([value, label]) => (
          <button type="button" key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{label}</button>
        ))}
      </nav>

      {error && <p className="seller-returns-alert" role="alert">{error}</p>}
      {loading ? <div className="seller-returns-empty">Loading return requests…</div> : visible.length ? (
        <div className="seller-returns-list">
          {visible.map(request => (
            <ReturnCard key={request._id} request={request} busy={busyId === request._id} note={notes[request._id] || ""} onNote={(id, value) => setNotes(current => ({ ...current, [id]: value }))} onReview={review} onProgress={progress} />
          ))}
        </div>
      ) : (
        <div className="seller-returns-empty">No requests match this view.</div>
      )}
    </section>
  );
}
