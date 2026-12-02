import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";
import { getCustomerReturnRequests } from "../services/customerApi.js";
import { getCustomerToken } from "../services/customerAuth.js";
import { getImageUrl } from "../services/productApi.js";
import { inr } from "../lib/shop.js";
import "./OrderReturns.css";

const STATUS_LABELS = {
  requested: "Request submitted",
  seller_reviewed: "Seller accepted · awaiting admin review",
  approved: "Request approved",
  rejected: "Request declined",
  pickup_scheduled: "Pickup scheduled",
  picked_up: "Item picked up",
  received: "Item received for inspection",
  inspected: "Item inspection complete",
  refund_initiated: "Refund initiated",
  refunded: "Refund successful",
  replacement_processing: "Replacement being prepared",
  replacement_shipped: "Replacement shipped",
  replacement_delivered: "Replacement delivered",
  cancelled: "Request cancelled"
};

const REASON_LABELS = {
  damaged: "Item arrived damaged",
  defective: "Item is defective",
  wrong_product: "Received a different product",
  not_as_described: "Item is not as described",
  missing_parts: "Parts or accessories are missing",
  other: "Other issue"
};

function formatDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString("en-IN", {
        day: "numeric", month: "short", year: "numeric",
        hour: "numeric", minute: "2-digit"
      });
}

function formatDeliveryDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}

function ReturnRequestCard({ request }) {
  const variant = Object.entries(request.variantAttributes || {})
    .map(([key, value]) => `${key}: ${value}`)
    .join(" · ");

  return (
    <article className="or-card">
      <header className="or-card-heading">
        <div>
          <span className="or-reference">REQUEST {request.returnNumber}</span>
          <h2>{request.requestType === "replacement" ? "Replacement request" : "Return for refund"}</h2>
          <p>Order #{request.orderNumber} · Submitted {formatDate(request.createdAt)}</p>
        </div>
        <span className={`or-status ${request.status === "rejected" ? "declined" : ["refunded", "replacement_delivered", "cancelled"].includes(request.status) ? "complete" : ""}`}>
          {request.status === "inspected"
            ? request.inspectionStatus === "failed"
              ? "Inspection needs review"
              : request.requestType === "replacement" ? "Inspection passed · replacement pending" : "Inspection passed · refund pending"
            : STATUS_LABELS[request.status] || "Request in progress"}
        </span>
      </header>

      <div className="or-product">
        {request.img ? <img src={getImageUrl(request.img)} alt="" /> : <div className="or-image-fallback">Craft&Co</div>}
        <div>
          <strong>{request.productName}</strong>
          {variant && <p>{variant}</p>}
          {request.sku && <p>SKU: {request.sku}</p>}
          <p>Quantity: {request.quantity}</p>
        </div>
      </div>

      <div className="or-details">
        <div><span>Reason</span><strong>{REASON_LABELS[request.reason] || request.reason}</strong></div>
        <div><span>Seller</span><strong>{request.sellerName || "Seller"}</strong></div>
        {request.requestType === "return" && (
          <div><span>{request.refundStatus === "completed" ? "Refund successful" : "Refund amount"}</span><strong>{request.refundStatus === "completed" ? inr(request.refundAmount) : "Under review"}</strong></div>
        )}
        {request.requestType === "replacement" && request.replacementTrackingNumber && (
          <div><span>Replacement tracking</span><strong>{request.replacementTrackingNumber}</strong></div>
        )}
        {request.requestType === "replacement" && request.replacementEstimatedDeliveryAt && (
          <div><span>Estimated delivery</span><strong>{formatDeliveryDate(request.replacementEstimatedDeliveryAt)}</strong></div>
        )}
      </div>

      {request.description && <p className="or-description">Your note: {request.description}</p>}
      {request.sellerNote && <p className="or-update"><strong>Seller update:</strong> {request.sellerNote}</p>}
      {request.inspectionNote && <p className="or-update"><strong>Inspection update:</strong> {request.inspectionNote}</p>}
      {request.adminNote && <p className="or-update"><strong>Admin update:</strong> {request.adminNote}</p>}
      {request.rejectionReason && <p className="or-update or-declined-note"><strong>Decision note:</strong> {request.rejectionReason}</p>}
      {request.refundStatus === "completed" && (
        <p className="or-update or-complete-note"><strong>Refund successful.</strong> {formatDate(request.refundedAt)}{request.refundReference ? ` · Reference ${request.refundReference}` : ""}</p>
      )}
      {request.replacementDeliveredAt && (
        <p className="or-update or-complete-note">Replacement delivered {formatDate(request.replacementDeliveredAt)}</p>
      )}

      {request.history?.length > 0 && (
        <details className="or-history">
          <summary>View request updates ({request.history.length})</summary>
          <ol>
            {[...request.history].reverse().map((entry, index) => (
              <li key={`${entry.status}-${entry.createdAt}-${index}`}>
                <strong>{STATUS_LABELS[entry.status] || entry.status}</strong>
                <span>{entry.role === "seller" ? "Seller" : entry.role === "admin" ? "Admin" : "You"} · {formatDate(entry.createdAt)}</span>
                {entry.message && <p>{entry.message}</p>}
              </li>
            ))}
          </ol>
        </details>
      )}

      <Link className="or-order-link" to={`/account/orders/${request.orderId}`}>View original order</Link>
    </article>
  );
}

export default function OrderReturns() {
  const { customerToken, isLoggedIn, authLoading, logout } = useStore();
  const [requests, setRequests] = useState([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(async (signal) => {
    if (!customerToken || !isLoggedIn) return;
    setError("");
    try {
      const data = await getCustomerReturnRequests(customerToken, signal);
      if (getCustomerToken() !== customerToken) return;
      setRequests(Array.isArray(data.returns) ? data.returns : []);
    } catch (err) {
      if (err.status === 401) logout();
      else if (!signal?.aborted) setError(err.message || "Unable to load order returns.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [customerToken, isLoggedIn, logout]);

  useEffect(() => {
    if (authLoading) return undefined;
    const controller = new AbortController();
    setLoading(true);
    load(controller.signal);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load(controller.signal);
    }, 15000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [authLoading, load, refreshKey]);

  const visible = useMemo(() => requests.filter(request =>
    filter === "all" || request.requestType === filter
  ), [requests, filter]);

  if (authLoading) {
    return <main className="wrap or-page"><div className="mo-empty" role="status"><div className="mo-spinner" /><h2>Loading Order Returns</h2></div></main>;
  }

  return (
    <main className="wrap or-page">
      <nav className="mo-breadcrumb" aria-label="Breadcrumb">
        <Link to="/">Home</Link><span>/</span><Link to="/account">My Account</Link><span>/</span><span>Order Returns</span>
      </nav>
      <header className="or-heading">
        <div>
          <span className="mo-eyebrow">CUSTOMER SERVICE</span>
          <h1>Order Returns</h1>
          <p>Track return, refund and replacement updates from our team.</p>
        </div>
        <button type="button" className="or-refresh" disabled={loading} onClick={() => setRefreshKey(value => value + 1)}>{loading ? "Refreshing…" : "Refresh updates"}</button>
      </header>

      <nav className="or-filters" aria-label="Filter order returns">
        {[["all", "All requests"], ["return", "Refunds"], ["replacement", "Replacements"]].map(([value, label]) => (
          <button type="button" key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{label}</button>
        ))}
      </nav>

      {error && <p className="or-error" role="alert">{error}</p>}
      {loading ? (
        <div className="mo-empty" role="status"><div className="mo-spinner" /><h2>Loading your return requests</h2><p>Please wait a moment…</p></div>
      ) : visible.length ? (
        <section className="or-list" aria-label="Your return requests">
          {visible.map(request => <ReturnRequestCard key={request._id} request={request} />)}
        </section>
      ) : (
        <div className="or-empty">
          <h2>{requests.length ? "No requests in this view" : "No order returns yet"}</h2>
          <p>{requests.length ? "Choose another filter to see your requests." : "After you request a return or replacement, its progress will appear here."}</p>
          <Link to="/account/orders" className="btn">View My Orders</Link>
        </div>
      )}
    </main>
  );
}
