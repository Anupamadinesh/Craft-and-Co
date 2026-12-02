
import { Link } from "react-router-dom";

import { useStore } from "../context/StoreContext.jsx";

import {
  inr,
  delivery,
  summarize,
  validPin,
  cartProduct
} from "../lib/shop.js";

export default function Cart() {
  const {
    lines,
    pin,
    setQty,
    setLocOpen,
    productsLoading,
    productsError,
    refreshProducts,
    accountStateLoading,
    accountStateNotice,
    accountSyncError
  } = useStore();

  // Loading state
  if (productsLoading || accountStateLoading) {
    return (
      <div
        className="wrap"
        style={{
          padding: "80px 20px",
          textAlign: "center"
        }}
      >
        <h1>Loading your cart...</h1>
      </div>
    );
  }

  // Product loading error
  if (productsError) {
    return (
      <div
        className="wrap"
        style={{
          padding: "80px 20px",
          textAlign: "center"
        }}
      >
        <h1>Unable to load your cart</h1>

        <p className="err">{productsError}</p>

        <button
          className="btn"
          onClick={refreshProducts}
        >
          Try again
        </button>
      </div>
    );
  }

  // Empty cart
  if (!lines.length) {
    return (
      <div
        className="wrap"
        style={{
          padding: "80px 20px",
          textAlign: "center"
        }}
      >
        <h1>Your cart is empty</h1>

        {accountSyncError && (
          <p className="err" role="alert">
            Couldn’t sync your saved cart: {accountSyncError}
          </p>
        )}
        {accountStateNotice && (
          <p className="sub" role="status">{accountStateNotice}</p>
        )}

        <p className="sub">
          Add something handmade to get started.
        </p>

        <Link to="/shop" className="btn">
          Continue shopping
        </Link>
      </div>
    );
  }

  // Calculate order summary
  const pricedLines = lines.map((line) => ({
    ...line,
    p: cartProduct(line)
  }));
  const s = summarize(pricedLines, pin);

  // Check unavailable products
  const blocked = lines.some(({ p, variant, qty }) => {
    const item = cartProduct({ p, variant });
    const stock = Number(item.stock) || 0;

    return (
      stock <= 0 ||
      qty > stock ||
      delivery(item, pin).status === "no"
    );
  });

  return (
    <div className="wrap two">
      {accountSyncError && (
        <p className="err" role="alert">
          Couldn’t sync your saved cart: {accountSyncError}
        </p>
      )}
      {accountStateNotice && (
        <p className="sub" role="status">{accountStateNotice}</p>
      )}
      {/* CART PRODUCTS */}
      <div>
        <h1 style={{ fontSize: 40 }}>
          Your cart
        </h1>

        {lines.map(({ p, variant, cartKey, qty }) => {
          const item = cartProduct({ p, variant });
          const d = delivery(item, pin);
          const stock = variant
            ? Math.max(0, Number(variant.stock) || 0)
            : Math.max(0, Number(p.stock) || 0);
          const linePrice = item.price;
          const lineImage = item.img;
          const variantText = variant
            ? Object.entries(variant.attributes || {}).map(([name, value]) => `${name}: ${value}`).join(" · ")
            : "";

          return (
            <div className="cl" key={cartKey}>
              {/* Dynamic product image */}
              <Link
                to={`/product/${p.id}`}
                className="cth"
              >
                <img
                  src={lineImage}
                  alt={p.name}
                  style={{
                    objectPosition:
                      p.pos || "50% 50%"
                  }}
                />
              </Link>

              {/* Product information */}
              <div className="nm">
                <Link to={`/product/${p.id}`}>
                  {p.name}
                </Link>

                <div className="sub">
                  {inr(linePrice)} each
                  {" · "}
                  {p.seller ||
                    p.sellerName ||
                    "Seller"}
                </div>
                {variantText && <div className="sub">{variantText}</div>}
                {variant?.sku && <div className="sub">SKU: {variant.sku}</div>}

                <div className="sub">
                  {stock > 0
                    ? `${stock} available in stock`
                    : "Out of stock"}
                </div>

                <div
                  className={`badge ${d.status}`}
                  style={{
                    display: "inline-block"
                  }}
                >
                  {d.text}
                </div>

                {qty > stock && stock > 0 && (
                  <p className="err">
                    Only {stock} items are available.
                    Please reduce the quantity.
                  </p>
                )}
              </div>

              {/* Quantity controls */}
              <div className="qty">
                <button
                  onClick={() =>
                    setQty(cartKey, qty - 1)
                  }
                  disabled={qty <= 1}
                  aria-label="Decrease quantity"
                >
                  −
                </button>

                <span>{qty}</span>

                <button
                  onClick={() =>
                    setQty(cartKey, qty + 1)
                  }
                  disabled={qty >= stock}
                  aria-label="Increase quantity"
                >
                  +
                </button>
              </div>

              {/* Product total */}
              <b className="lt">
                {inr(Number(linePrice) * qty)}
              </b>

              {/* Remove product */}
              <button
                className="rm"
                onClick={() => setQty(cartKey, 0)}
              >
                Remove
              </button>
            </div>
          );
        })}
      </div>

      {/* ORDER SUMMARY */}
      <aside className="sum">
        <h3
          style={{
            fontSize: 26,
            marginBottom: 8
          }}
        >
          Order summary
        </h3>

        <table>
          <tbody>
            <tr>
              <td>Items (before GST)</td>
              <td>{inr(s.net)}</td>
            </tr>

            {s.cgst > 0 && (
              <>
                <tr>
                  <td>CGST</td>
                  <td>{inr(s.cgst)}</td>
                </tr>

                <tr>
                  <td>SGST</td>
                  <td>{inr(s.sgst)}</td>
                </tr>
              </>
            )}

            {s.igst > 0 && (
              <tr>
                <td>IGST</td>
                <td>{inr(s.igst)}</td>
              </tr>
            )}

            {s.unclassifiedGst > 0 && (
              <tr>
                <td>GST (included in prices)</td>
                <td>
                  {inr(s.unclassifiedGst)}
                </td>
              </tr>
            )}

            {s.gst === 0 && (
              <tr>
                <td>GST</td>
                <td>{inr(0)}</td>
              </tr>
            )}

            <tr>
              <td>Estimated shipping</td>
              <td>
                {s.ship ? inr(s.ship) : "Free"}
              </td>
            </tr>

            {s.save > 0 && (
              <tr>
                <td>You save on MRP</td>
                <td>−{inr(s.save)}</td>
              </tr>
            )}

            <tr className="tot">
              <td>Estimated total</td>
              <td>{inr(s.total)}</td>
            </tr>
          </tbody>
        </table>

        {/* Pincode */}
        {!validPin(pin) ? (
          <p className="sub">
            Add your pincode for delivery.
            {" "}
            <button
              className="linkb"
              onClick={() => setLocOpen(true)}
            >
              Set pincode
            </button>
          </p>
        ) : (
          <p className="sub">
            Delivery pincode: {pin}
            {" "}
            <button
              className="linkb"
              onClick={() => setLocOpen(true)}
            >
              Change
            </button>
          </p>
        )}

        {/* Delivery notice */}
        <p className="sub">
          Final delivery availability and shipping
          charges must be confirmed before placing
          your order.
        </p>

        {/* Stock warning */}
        {blocked && (
          <p className="err">
            Some items are unavailable or exceed
            the available stock. Please update
            your cart to continue.
          </p>
        )}

        {/* Checkout button */}
        {blocked ? (
          <button
            className="btn"
            disabled
            style={{ width: "100%" }}
          >
            Proceed to checkout
          </button>
        ) : (
          <Link
            to="/checkout"
            className="btn"
            style={{
              width: "100%",
              display: "block",
              textAlign: "center"
            }}
          >
            Proceed to checkout
          </Link>
        )}
      </aside>
    </div>
  );
}
