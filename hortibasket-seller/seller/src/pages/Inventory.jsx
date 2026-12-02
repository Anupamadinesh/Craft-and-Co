import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import "./Inventory.css";

const API_BASE = (
  import.meta.env.VITE_API_URL || "http://localhost:5001/api"
).replace(/\/api\/?$/, "");

const EMPTY_SUMMARY = {
  totalProducts: 0,
  totalAvailableUnits: 0,
  inStockProducts: 0,
  lowStockProducts: 0,
  outOfStockProducts: 0
};

const currency = (amount) =>
  `₹${Number(amount || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2
  })}`;

function getImageUrl(image) {
  if (!image) return "";
  if (/^https?:\/\//i.test(image)) return image;
  return image.startsWith("/uploads/") ? `${API_BASE}${image}` : image;
}

function stockStatus(stock) {
  if (stock === 0) return { label: "Out of stock", className: "out" };
  if (stock < 5) return { label: "Low stock", className: "low" };
  return { label: "In stock", className: "in" };
}

function approvalLabel(status) {
  return String(status || "pending")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value) {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Not available"
    : date.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
      });
}

export default function Inventory() {
  const { call } = useAuth();
  const [items, setItems] = useState(null);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [categories, setCategories] = useState([]);
  const [categoryError, setCategoryError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [expanded, setExpanded] = useState({});
  const closeAdjustmentModal = useCallback(() => {
    setSelectedProduct(null);
  }, []);

  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const [inventory, inventorySummary] = await Promise.all([
        call("/seller/inventory"),
        call("/seller/inventory/summary")
      ]);

      if (!Array.isArray(inventory)) {
        throw new Error("Invalid inventory response");
      }

      setItems(inventory);
      setSummary({ ...EMPTY_SUMMARY, ...inventorySummary });
      setError("");
    } catch (requestError) {
      setError(requestError.message || "Unable to load inventory");
    } finally {
      setLoading(false);
    }
  }, [call]);

  useEffect(() => {
    load(false);
  }, [load]);

  useEffect(() => {
    let active = true;

    call("/seller/categories")
      .then((data) => {
        if (!Array.isArray(data)) {
          throw new Error("Invalid category response");
        }
        if (active) setCategories(data);
      })
      .catch((requestError) => {
        if (active) {
          setCategoryError(
            requestError.message || "Unable to load category names"
          );
        }
      });

    return () => {
      active = false;
    };
  }, [call]);

  const categoryNames = useMemo(() => {
    const names = new Map(
      categories.map((category) => [category.id, category.name])
    );
    return [...new Set((items || []).map((product) => product.cat).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right))
      .map((id) => ({ id, name: names.get(id) || id }));
  }, [categories, items]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();

    return (items || []).filter((product) => {
      const stock = Number(product.stock) || 0;
      const attributeText = (product.variants || []).flatMap((variant) => [
        variant.sku,
        ...Object.entries(variant.attributes || {}).flatMap(([name, value]) => [name, value])
      ]).join(" ").toLocaleLowerCase();
      const matchesName = !query ||
        product.name?.toLocaleLowerCase().includes(query) ||
        attributeText.includes(query);
      const matchesCategory = !categoryFilter || product.cat === categoryFilter;
      const matchesStatus =
        !statusFilter || stockStatus(stock).className === statusFilter;
      return matchesName && matchesCategory && matchesStatus;
    });
  }, [items, search, categoryFilter, statusFilter]);

  const adjustStock = async (product, action, quantity, variantId) => {
    const data = await call(`/seller/inventory/${product._id}/stock`, {
      method: "PATCH",
      body: { action, quantity, ...(variantId ? { variantId } : {}) }
    });

    setSuccess(data.message || "Inventory updated successfully");
    await load();
  };

  return (
    <section className="inventory-page">
      <header className="inventory-heading">
        <div>
          <h1>Inventory</h1>
          <p>Monitor availability and make safe stock adjustments.</p>
        </div>
        <button
          type="button"
          className="inventory-refresh"
          onClick={() => {
            setSuccess("");
            load();
          }}
          disabled={loading}
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </header>

      {error && (
        <p className="inventory-message inventory-message-error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="inventory-message inventory-message-success" role="status">
          {success}
        </p>
      )}
      {categoryError && (
        <p className="inventory-message inventory-message-info" role="status">
          {categoryError} Showing category IDs instead.
        </p>
      )}

      <div className="inventory-summary" aria-label="Inventory summary">
        <SummaryCard label="Total products" value={summary.totalProducts} />
        <SummaryCard
          label="Available units"
          value={summary.totalAvailableUnits}
        />
        <SummaryCard
          label="In stock"
          value={summary.inStockProducts}
          tone="in"
        />
        <SummaryCard
          label="Low stock"
          value={summary.lowStockProducts}
          tone="low"
        />
        <SummaryCard
          label="Out of stock"
          value={summary.outOfStockProducts}
          tone="out"
        />
      </div>

      <section className="inventory-panel" aria-labelledby="inventory-list-title">
        <div className="inventory-list-heading">
          <div>
            <h2 id="inventory-list-title">Product stock</h2>
            <p>
              {filteredItems.length} of {items?.length ?? 0} products
            </p>
          </div>
        </div>

        <div className="inventory-filters">
          <label>
            <span>Search products</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by name"
            />
          </label>
          <label>
            <span>Category</span>
            <select
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
            >
              <option value="">All categories</option>
              {categoryNames.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Stock status</span>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">All stock levels</option>
              <option value="in">In stock</option>
              <option value="low">Low stock</option>
              <option value="out">Out of stock</option>
            </select>
          </label>
        </div>

        {loading && items === null ? (
          <p className="inventory-empty" role="status">Loading inventory...</p>
        ) : !items?.length ? (
          <p className="inventory-empty">
            {error ? "Inventory could not be loaded." : "No products yet."}
          </p>
        ) : !filteredItems.length ? (
          <p className="inventory-empty">No products match these filters.</p>
        ) : (
          <div className="inventory-product-list">
            {filteredItems.map((product) => {
              const stock = Number(product.stock) || 0;
              const status = stockStatus(stock);
              const image = getImageUrl(product.img);

              return (
                <article className="inventory-product" key={product._id}>
                  <div className="inventory-product-main">
                    {image ? (
                      <img
                        className="inventory-thumbnail"
                        src={image}
                        alt=""
                      />
                    ) : (
                      <span className="inventory-thumbnail inventory-placeholder" aria-hidden="true">
                        {product.name?.charAt(0)?.toUpperCase() || "P"}
                      </span>
                    )}
                    <div className="inventory-product-name">
                      <h3>{product.name}</h3>
                      <span>{categoryNames.find((category) => category.id === product.cat)?.name || product.cat || "Uncategorized"}</span>
                    </div>
                  </div>

                  <dl className="inventory-product-details">
                    <div>
                      <dt>Selling price</dt>
                      <dd>{currency(product.price)}</dd>
                    </div>
                    <div>
                      <dt>Available stock</dt>
                      <dd className="inventory-stock-quantity">{stock}</dd>
                    </div>
                    <div>
                      <dt>Stock status</dt>
                      <dd><span className={`inventory-badge stock-${status.className}`}>{status.label}</span></dd>
                    </div>
                    <div>
                      <dt>Approval</dt>
                      <dd><span className={`inventory-badge approval-${product.status || "pending"}`}>{approvalLabel(product.status)}</span></dd>
                    </div>
                    <div>
                      <dt>Last updated</dt>
                      <dd>{formatDate(product.updatedAt || product.createdAt)}</dd>
                    </div>
                  </dl>

                  {!product.hasVariants && (
                    <button
                      type="button"
                      className="inventory-adjust"
                      onClick={() => {
                        setSuccess("");
                        setSelectedProduct(product);
                      }}
                      aria-label={`Adjust stock for ${product.name}`}
                    >
                      Adjust stock
                    </button>
                  )}
                  {product.hasVariants && (
                    <button
                      type="button"
                      className="inventory-refresh"
                      onClick={() => setExpanded((current) => ({
                        ...current,
                        [product._id]: !current[product._id]
                      }))}
                    >
                      {expanded[product._id] ? "Hide variants" : `Show ${product.variants?.length || 0} variants`}
                    </button>
                  )}
                  {product.hasVariants && expanded[product._id] && (
                    <div className="inventory-variant-list">
                      {(product.variants || []).map((variant) => {
                        const variantStock = Number(variant.stock) || 0;
                        const variantStatus = stockStatus(variantStock);
                        const variantImage = getImageUrl((variant.images || [])[0] || product.img);
                        return (
                          <article className="inventory-variant" key={variant.variantId}>
                            {variantImage && <img src={variantImage} alt="" />}
                            <div>
                              <strong>{variant.sku}</strong>
                              <span>{Object.entries(variant.attributes || {}).map(([key, value]) => `${key}: ${value}`).join(" · ")}</span>
                              <span className={`inventory-badge stock-${variantStatus.className}`}>{variantStatus.label}</span>
                            </div>
                            <div>
                              <span>Stock</span>
                              <strong>{variantStock}</strong>
                            </div>
                            <button
                              type="button"
                              className="inventory-adjust"
                              onClick={() => setSelectedProduct({
                                ...product,
                                stock: variantStock,
                                _variant: variant
                              })}
                            >
                              Adjust variant
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {selectedProduct && (
        <StockAdjustmentModal
          product={selectedProduct}
          onClose={closeAdjustmentModal}
          onSave={adjustStock}
        />
      )}
    </section>
  );
}

function SummaryCard({ label, value, tone = "" }) {
  return (
    <article className={`inventory-summary-card ${tone ? `summary-${tone}` : ""}`}>
      <span>{label}</span>
      <strong>{Number(value || 0).toLocaleString("en-IN")}</strong>
    </article>
  );
}

function StockAdjustmentModal({ product, onClose, onSave }) {
  const dialogRef = useRef(null);
  const [action, setAction] = useState("add");
  const [quantity, setQuantity] = useState("1");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const currentStock = Number(product.stock) || 0;
  const parsedQuantity = Number(quantity);
  const validQuantity = Number.isSafeInteger(parsedQuantity) && parsedQuantity > 0;
  const projectedStock = action === "add"
    ? currentStock + parsedQuantity
    : currentStock - parsedQuantity;
  const validProjection = validQuantity &&
    Number.isSafeInteger(projectedStock) &&
    projectedStock >= 0;

  useEffect(() => {
    const previousFocus = document.activeElement;
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !saving) onClose();
      if (event.key === "Tab") {
        const focusable = dialogRef.current?.querySelectorAll(
          "button:not(:disabled), input:not(:disabled), select:not(:disabled)"
        );
        if (!focusable?.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus?.();
    };
  }, [onClose, saving]);

  const submit = async (event) => {
    event.preventDefault();
    if (!validProjection) {
      setError("Enter a quantity that keeps stock within the supported range.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      await onSave(product, action, parsedQuantity, product._variant?.variantId);
      onClose();
    } catch (requestError) {
      setError(requestError.message || "Unable to adjust stock");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="inventory-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        ref={dialogRef}
        className="inventory-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="stock-modal-title"
        aria-describedby="stock-modal-description"
      >
        <div className="inventory-modal-heading">
          <div>
            <h2 id="stock-modal-title">Adjust stock</h2>
            <p id="stock-modal-description">{product.name}</p>
          </div>
          <button
            type="button"
            className="inventory-modal-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close stock adjustment"
          >
            ×
          </button>
        </div>

        <form onSubmit={submit}>
          <label className="inventory-modal-field">
            Adjustment
            <select
              autoFocus
              value={action}
              onChange={(event) => setAction(event.target.value)}
              disabled={saving}
            >
              <option value="add">Add stock</option>
              <option value="remove">Remove stock</option>
            </select>
          </label>

          <label className="inventory-modal-field">
            Quantity
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              disabled={saving}
              required
            />
          </label>

          <div className="inventory-projection" aria-live="polite">
            <span>Current stock <strong>{currentStock}</strong></span>
            <span aria-hidden="true">→</span>
            <span>Projected stock <strong>{validProjection ? projectedStock : "—"}</strong></span>
          </div>

          {error && <p className="inventory-message inventory-message-error" role="alert">{error}</p>}

          <div className="inventory-modal-actions">
            <button type="button" className="inventory-cancel" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="inventory-adjust" disabled={saving || !validProjection}>
              {saving ? "Updating..." : "Confirm adjustment"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
