
import { useCallback, useEffect, useState } from "react";
import { adminApi } from "../../services/api.js";

export default function SellerApplications() {
  const [sellers, setSellers] = useState([]);
  const [filter, setFilter] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadSellers = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await adminApi(
        `/admin/sellers?status=${filter}`
      );

      setSellers(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadSellers();
  }, [loadSellers]);

  async function updateStatus(id, status) {
    setBusyId(id);
    setError("");
    setMessage("");

    try {
      await adminApi(`/admin/sellers/${id}/status`, {
        method: "PATCH",
        body: { status }
      });

      setMessage(`Seller ${status} successfully`);
      await loadSellers();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section>
      <div className="page-heading">
        <div>
          <h1>Seller Applications</h1>
          <p>Review and manage seller registrations.</p>
        </div>

        <button onClick={loadSellers}>
          Refresh
        </button>
      </div>

      <div className="filters">
        {["pending", "approved", "rejected"].map(
          (status) => (
            <button
              key={status}
              className={
                filter === status ? "active" : ""
              }
              onClick={() => setFilter(status)}
            >
              {status.charAt(0).toUpperCase() +
                status.slice(1)}
            </button>
          )
        )}
      </div>

      {error && (
        <p className="error" role="alert">{error}</p>
      )}

      {message && (
        <p className="success" role="status">{message}</p>
      )}

      {loading ? (
        <p>Loading seller applications...</p>
      ) : sellers.length === 0 ? (
        <p>No {filter} sellers found.</p>
      ) : (
        <div className="seller-grid">
          {sellers.map((seller) => (
            <article
              className="seller-card"
              key={seller._id}
            >
              <h3>{seller.shopName}</h3>

              <p>
                <strong>Owner:</strong>{" "}
                {seller.ownerName}
              </p>

              <p>
                <strong>Mobile:</strong>{" "}
                {seller.mobile}
              </p>

              <p>
                <strong>Email:</strong>{" "}
                {seller.email || "Not provided"}
              </p>

              <p>
                <strong>Status:</strong>{" "}
                {seller.status}
              </p>

              {seller.status === "pending" && (
                <div className="actions">
                  <button
                    disabled={busyId === seller._id}
                    onClick={() =>
                      updateStatus(
                        seller._id,
                        "approved"
                      )
                    }
                  >
                    Approve
                  </button>

                  <button
                    className="danger"
                    disabled={busyId === seller._id}
                    onClick={() =>
                      updateStatus(
                        seller._id,
                        "rejected"
                      )
                    }
                  >
                    Reject
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
