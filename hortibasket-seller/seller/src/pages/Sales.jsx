import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import "./Sales.css";

const RANGES = [
  { value: 7, label: "Last 7 days" },
  { value: 30, label: "Last 30 days" },
  { value: 90, label: "Last 90 days" }
];

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2
});

function dateKey(date) {
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0")
  ].join("-");
}

function formatDay(key, range) {
  const date = new Date(`${key}T00:00:00Z`);
  return date.toLocaleDateString("en-IN", {
    timeZone: "UTC",
    ...(range === 7
      ? { weekday: "short" }
      : { day: "numeric", month: "short" })
  });
}

function buildDailyData(timeline = [], range) {
  const valuesByDate = new Map(
    timeline.map((entry) => [entry.date, entry])
  );
  const today = new Date();
  const days = [];

  for (let offset = range - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate() - offset
    ));
    const key = dateKey(date);
    const entry = valuesByDate.get(key);

    days.push({
      date: key,
      label: formatDay(key, range),
      orderValue: Number(entry?.orderValue) || 0,
      deliveredValue: Number(entry?.deliveredValue) || 0
    });
  }

  return days;
}

function formatCount(value) {
  return (Number(value) || 0).toLocaleString("en-IN");
}

function formatOrderDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString("en-IN");
}

function SalesChart({ days, range }) {
  const maxValue = Math.max(
    1,
    ...days.map((day) => Math.max(day.orderValue, day.deliveredValue))
  );
  const labelInterval = range === 90 ? 14 : range === 30 ? 5 : 1;

  return (
    <div
      className="sales-chart"
      role="img"
      aria-label={`Daily order value for the last ${range} days. Green bars show all non-cancelled product value; dark green bars show delivered value.`}
    >
      {days.map((day, index) => (
        <div className="sales-chart-day" key={day.date}>
          <div
            className="sales-chart-bars"
            title={`${day.date}: order value ${currency.format(day.orderValue)}, delivered ${currency.format(day.deliveredValue)}`}
          >
            <span
              className="sales-bar sales-bar-orders"
              style={{
                height: day.orderValue
                  ? `${Math.max(3, (day.orderValue / maxValue) * 100)}%`
                  : "0%"
              }}
            />
            <span
              className="sales-bar sales-bar-delivered"
              style={{
                height: day.deliveredValue
                  ? `${Math.max(3, (day.deliveredValue / maxValue) * 100)}%`
                  : "0%"
              }}
            />
          </div>
          {index % labelInterval === 0 || index === days.length - 1 ? (
            <span className="sales-chart-label">{day.label}</span>
          ) : (
            <span className="sales-chart-label" aria-hidden="true">&nbsp;</span>
          )}
        </div>
      ))}
    </div>
  );
}

export default function Sales() {
  const { call } = useAuth();
  const [range, setRange] = useState(30);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const fetchReport = useCallback(async () => {
    const data = await call(`/seller/sales?range=${range}`);

    if (
      !data?.summary ||
      !Array.isArray(data.timeline) ||
      !Array.isArray(data.topProducts) ||
      !Array.isArray(data.recentOrders)
    ) {
      throw new Error("Invalid sales report response");
    }

    return data;
  }, [call, range]);

  useEffect(() => {
    let active = true;

    fetchReport()
      .then((data) => {
        if (active) {
          setReport(data);
          setError("");
        }
      })
      .catch((loadError) => {
        if (active) {
          setError(loadError.message);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [fetchReport]);

  const days = useMemo(
    () => buildDailyData(report?.timeline, range),
    [report?.timeline, range]
  );

  async function refresh() {
    setRefreshing(true);
    setError("");

    try {
      setReport(await fetchReport());
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  const summary = report?.summary || {};

  return (
    <section className="sales-page">
      <div className="sales-heading">
        <div>
          <h1>Sales overview</h1>
          <p className="muted">
            Track order value, delivered sales, and your best-selling products.
          </p>
        </div>

        <div className="sales-toolbar">
          <label>
            Date range
            <select
              className="field"
              value={range}
              onChange={(event) => {
                setLoading(true);
                setError("");
                setReport(null);
                setRange(Number(event.target.value));
              }}
            >
              {RANGES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn"
            onClick={refresh}
            disabled={loading || refreshing}
          >
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      <p className="sales-definition">
        Order value includes GST and non-cancelled items, even if payment is
        pending. Delivered sales count only items marked delivered. These are
        order metrics, not payout totals.
      </p>

      {error && (
        <div className="sales-error" role="alert">
          <span>Sales report could not be loaded: {error}</span>
          <button type="button" className="btn sm" onClick={refresh}>
            Try again
          </button>
        </div>
      )}

      <div className="sales-summary" aria-busy={loading}>
        <article className="card sales-stat">
          <span className="muted">Order value</span>
          <strong>
            {loading || !report ? "—" : currency.format(summary.orderValue)}
          </strong>
          <small>Excludes cancelled items</small>
        </article>
        <article className="card sales-stat">
          <span className="muted">Delivered sales</span>
          <strong>
            {loading || !report ? "—" : currency.format(summary.deliveredValue)}
          </strong>
          <small>Items marked delivered</small>
        </article>
        <article className="card sales-stat">
          <span className="muted">Orders</span>
          <strong>
            {loading || !report ? "—" : formatCount(summary.orderCount)}
          </strong>
          <small>With non-cancelled items</small>
        </article>
        <article className="card sales-stat">
          <span className="muted">Active orders</span>
          <strong>
            {loading || !report ? "—" : formatCount(summary.activeOrders)}
          </strong>
          <small>Not delivered or cancelled</small>
        </article>
      </div>

      <section className="card sales-panel">
        <div className="sales-section-heading">
          <div>
            <h2>Order value over time</h2>
            <p className="muted">
              Daily product value by order date for the selected period.
            </p>
          </div>
          <div className="sales-legend">
            <span><i className="legend-order" /> Order value</span>
            <span><i className="legend-delivered" /> Delivered</span>
          </div>
        </div>

        {loading ? (
          <p className="sales-chart-empty">Loading sales activity...</p>
        ) : !report ? (
          <p className="sales-chart-empty">Sales activity is unavailable.</p>
        ) : Number(summary.orderCount) > 0 ? (
          <SalesChart days={days} range={range} />
        ) : (
          <p className="sales-chart-empty">
            No orders in this period yet. New customer orders will appear here.
          </p>
        )}
      </section>

      <section className="card sales-panel">
        <div className="sales-section-heading">
          <div>
            <h2>Recent orders</h2>
            <p className="muted">
              Customer names and products from your latest orders in this period.
            </p>
          </div>
        </div>

        {loading ? (
          <p className="sales-chart-empty">Loading recent orders...</p>
        ) : !report ? (
          <p className="sales-chart-empty">Recent orders are unavailable.</p>
        ) : report.recentOrders.length ? (
          <div className="sales-order-list">
            {report.recentOrders.map((order) => (
              <article className="sales-order" key={order._id}>
                <div className="sales-order-heading">
                  <div>
                    <strong>{order.customerName || "Customer"}</strong>
                    <span>
                      {order.orderNumber} · {formatOrderDate(order.createdAt)}
                    </span>
                  </div>
                  <strong>{currency.format(order.orderValue)}</strong>
                </div>
                <ul>
                  {order.items.map((item, index) => (
                    <li key={`${item.productId}-${index}`}>
                      <span>{item.name}</span>
                      <span>× {formatCount(item.quantity)}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        ) : (
          <p className="sales-chart-empty">
            No orders in this period yet.
          </p>
        )}
      </section>

      <section className="card sales-panel sales-products">
        <div className="sales-section-heading">
          <div>
            <h2>Top products</h2>
            <p className="muted">Ranked by non-cancelled order value.</p>
          </div>
          <span className="sales-units">
            {loading || !report
              ? "—"
              : `${formatCount(summary.unitsOrdered)} units ordered`}
          </span>
        </div>

        {loading ? (
          <p className="sales-chart-empty">Loading products...</p>
        ) : !report ? (
          <p className="sales-chart-empty">Product sales are unavailable.</p>
        ) : report?.topProducts.length ? (
          <div className="sales-product-list">
            {report.topProducts.map((product, index) => (
              <div className="sales-product-row" key={product.productId}>
                <span className="sales-product-rank">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="sales-product-info">
                  <strong>{product.name}</strong>
                  <span>{formatCount(product.unitsOrdered)} units</span>
                </div>
                <strong>{currency.format(product.orderValue)}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p className="sales-chart-empty">
            No product sales to rank in this period.
          </p>
        )}
      </section>
    </section>
  );
}
