
import { useCallback, useEffect, useState } from "react";
import { getAdminToken } from "../../services/api.js";

const API_BASE = (
  import.meta.env.VITE_API_URL ||
  "http://localhost:5001/api"
).replace(/\/+$/, "");

const SERVER_URL = API_BASE.replace(/\/api$/, "");

const STATUSES = ["pending", "approved", "rejected"];

function imageUrl(img) {
  if (!img) return "";

  if (/^https?:\/\//i.test(img)) {
    return img;
  }

  if (img.startsWith("/uploads/")) {
    return `${SERVER_URL}${img}`;
  }

  return img;
}

async function adminRequest(path, options = {}) {
  const token = getAdminToken();

  const response = await fetch(
    `${API_BASE}${path}`,
    {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...options.headers
      }
    }
  );

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      data?.message ||
      `Request failed (${response.status})`
    );
  }

  return data;
}

export default function ProductApprovals() {
  const [status, setStatus] = useState("pending");
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await adminRequest(
        `/admin/products?status=${status}`
      );

      if (!Array.isArray(data)) {
        throw new Error("Invalid products response");
      }

      setProducts(data);
    } catch (err) {
      setProducts([]);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const updateStatus = async (product, newStatus) => {
    const confirmed = window.confirm(
      `Are you sure you want to ${newStatus} "${product.name}"?`
    );

    if (!confirmed) return;
    let rejectionReason = "";
    if (newStatus === "rejected") {
      rejectionReason = window.prompt(
        `Reason for rejecting "${product.name}"`,
        ""
      )?.trim() || "";
      if (!rejectionReason) return;
    }

    setBusyId(product._id);
    setError("");
    setMessage("");

    try {
      const data = await adminRequest(
        `/admin/products/${product._id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({
            status: newStatus,
            ...(rejectionReason ? { rejectionReason } : {})
          })
        }
      );

      setMessage(
        data.message || `Product ${newStatus} successfully`
      );

      setProducts((current) =>
        current.filter((p) => p._id !== product._id)
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ padding: "20px 0" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
          flexWrap: "wrap"
        }}
      >
        <div>
          <h1>Product Approvals</h1>
          <p>Review and manage seller product listings.</p>
        </div>

        <button
          onClick={loadProducts}
          disabled={loading}
          style={buttonStyle}
        >
          Refresh
        </button>
      </div>

      <div
        style={{
          display: "flex",
          gap: 12,
          margin: "25px 0",
          flexWrap: "wrap"
        }}
      >
        {STATUSES.map((value) => (
          <button
            key={value}
            onClick={() => {
              setStatus(value);
              setMessage("");
            }}
            style={{
              ...buttonStyle,
              background:
                status === value ? "#198754" : "#dce8df",
              color:
                status === value ? "#fff" : "#173c29",
              textTransform: "capitalize"
            }}
          >
            {value}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" style={{ color: "#b42318" }}>
          {error}
        </p>
      )}

      {message && (
        <p role="status" style={{ color: "#198754" }}>
          {message}
        </p>
      )}

      {loading ? (
        <p>Loading products...</p>
      ) : products.length === 0 ? (
        <p style={{ textAlign: "center", marginTop: 35 }}>
          No {status} products found.
        </p>
      ) : (
        <div
          style={{
            display: "grid",
            gap: 18
          }}
        >
          {products.map((product) => (
            <article
              key={product._id}
              style={{
                background: "#fff",
                border: "1px solid #e0e7e0",
                borderRadius: 12,
                padding: 18,
                display: "flex",
                gap: 20,
                flexWrap: "wrap"
              }}
            >
              {product.img ? (
                <img
                  src={imageUrl(product.img)}
                  alt={product.name}
                  style={{
                    width: 120,
                    height: 120,
                    objectFit: "cover",
                    borderRadius: 10
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 120,
                    height: 120,
                    background: "#eef2ee",
                    borderRadius: 10,
                    display: "grid",
                    placeItems: "center"
                  }}
                >
                  No image
                </div>
              )}

              <div style={{ flex: "1 1 250px" }}>
                <h2 style={{ marginTop: 0 }}>
                  {product.name}
                </h2>

                <p>
                  <strong>Seller:</strong>{" "}
                  {product.sellerName || "Unknown"}
                </p>

                <p>
                  <strong>Category:</strong> {product.cat}
                </p>

                <p>
                  <strong>Product type:</strong>{" "}
                  {product.hasVariants ? "Variable" : "Simple"}
                </p>

                {product.hasVariants && (
                  <div style={{ marginTop: 12 }}>
                    <strong>Variants ({product.variants?.length || 0})</strong>
                    <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                      {(product.variants || []).map((variant) => (
                        <div
                          key={variant.variantId}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(2, minmax(140px, 1fr))",
                            gap: 8,
                            padding: 10,
                            border: "1px solid #e0e7e0",
                            borderRadius: 8,
                            background: "#f8faf8"
                          }}
                        >
                          <span><strong>SKU:</strong> {variant.sku}</span>
                          <span><strong>Status:</strong> {variant.active === false ? "Inactive" : "Active"}</span>
                          <span>
                            <strong>Attributes:</strong>{" "}
                            {Object.entries(variant.attributes || {}).map(([name, value]) => `${name}: ${value}`).join(" · ") || "None"}
                          </span>
                          <span><strong>Stock:</strong> {variant.stock}</span>
                          <span><strong>Price:</strong> ₹{Number(variant.price || 0).toLocaleString("en-IN")}</span>
                          <span><strong>MRP:</strong> ₹{Number(variant.mrp || 0).toLocaleString("en-IN")}</span>
                          {(variant.images || []).slice(0, 4).map((image) => (
                            <img
                              key={image}
                              src={imageUrl(image)}
                              alt={`${variant.sku} variant`}
                              style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 6 }}
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <p>
                  <strong>Price:</strong>{" "}
                  ₹{Number(product.price).toLocaleString("en-IN")}
                </p>

                <p>
                  <strong>Stock:</strong> {product.stock}
                </p>

                <p>
                  <strong>Description:</strong>{" "}
                  {product.description}
                </p>

                <p>
                  <strong>Status:</strong>{" "}
                  <span style={{ textTransform: "capitalize" }}>
                    {product.status}
                  </span>
                </p>

                {product.status === "pending" && (
                  <div
                    style={{
                      display: "flex",
                      gap: 12,
                      marginTop: 15
                    }}
                  >
                    <button
                      disabled={busyId !== null}
                      onClick={() =>
                        updateStatus(product, "approved")
                      }
                      style={buttonStyle}
                    >
                      {busyId === product._id
                        ? "Processing..."
                        : "Approve"}
                    </button>

                    <button
                      disabled={busyId !== null}
                      onClick={() =>
                        updateStatus(product, "rejected")
                      }
                      style={{
                        ...buttonStyle,
                        background: "#b93535"
                      }}
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

const buttonStyle = {
  padding: "12px 20px",
  border: "none",
  borderRadius: 9,
  background: "#198754",
  color: "#fff",
  cursor: "pointer",
  fontSize: 16
};
