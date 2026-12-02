
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import "./Dashboard.css";

export default function Dashboard() {
  const { user, call } = useAuth();

  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadStats() {
      try {
        setLoading(true);
        setError("");

        const data = await call("/seller/stats");

        if (active) {
          setStats(data);
        }
      } catch (err) {
        if (active) {
          setError(err.message);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadStats();

    return () => {
      active = false;
    };
  }, [call]);

  const cards = [
    { label: "Total products", value: stats?.products ?? 0, icon: "01" },
    { label: "Live in shop", value: stats?.active ?? 0, icon: "02" },
    { label: "Low stock", value: stats?.lowStock ?? 0, icon: "03" },
    { label: "Out of stock", value: stats?.outOfStock ?? 0, icon: "04" }
  ];

  return (
    <div className="dashboard">
      <div className="dashboard-heading">
        <div>
          <h1>Good to see you, {user?.shopName || user?.name || "Seller"}</h1>
          <p className="muted">Here is your shop’s latest overview.</p>
        </div>
        <Link className="btn" to="/products">Add a product</Link>
      </div>

      {error && (
        <p className="err" role="alert">
          Dashboard could not be loaded: {error}
        </p>
      )}

      <div className="stats" aria-busy={loading}>
        {cards.map(({ label, value, icon }) => (
          <div className="card stat" key={label}>
            <div className="stat-top">
              <span className="muted">{label}</span>
              <span className="stat-icon" aria-hidden="true">{icon}</span>
            </div>
            <b>{loading ? "—" : value}</b>
          </div>
        ))}
      </div>

      <div className="dashboard-bottom">
        <section className="card recent-products">
          <div className="section-heading">
            <div>
              <h2>Recently added</h2>
              <p className="muted">Your latest product listings</p>
            </div>
            <Link to="/products">View products</Link>
          </div>
          {loading ? (
            <p className="muted dashboard-empty">Loading products...</p>
          ) : stats?.recentProducts?.length ? (
            <div className="recent-list">
              {stats.recentProducts.map((product) => (
                <div className="recent-row" key={product._id}>
                  <div className="product-initial" aria-hidden="true">
                    {product.name?.charAt(0)?.toUpperCase() || "P"}
                  </div>
                  <div className="recent-info">
                    <strong>{product.name}</strong>
                    <span>₹{Number(product.price || 0).toLocaleString("en-IN")}</span>
                  </div>
                  <span className={`product-status status-${product.status || "pending"}`}>
                    {product.status || "pending"}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="dashboard-empty">
              <p className="muted">No products yet. Add your first listing to get started.</p>
              <Link className="btn" to="/products">Create product</Link>
            </div>
          )}
        </section>

        <section className="card dash-tip">
          <span className="tip-label">SELLER CHECKLIST</span>
          <h2>Keep your shop ready</h2>
          <p className="muted">
            Complete your seller details, keep stock accurate, and submit
            quality product photos for approval.
          </p>
          <Link className="tip-link" to="/profile">Review your profile <span aria-hidden="true">→</span></Link>
          <Link className="tip-link" to="/inventory">Update inventory <span aria-hidden="true">→</span></Link>
        </section>
      </div>
    </div>
  );
}
