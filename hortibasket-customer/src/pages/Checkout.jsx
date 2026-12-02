import { useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";
import { checkCustomerServices,createCustomerOrder} from "../services/customerApi.js";

import {
  inr,
  delivery,
  summarize,
  validPin,
  checkCartDelivery,
  cartProduct
} from "../lib/shop.js";

import { getCustomerToken } from "../services/customerAuth.js";

export default function Checkout() {
  const { customerToken, isLoggedIn, authLoading } = useStore();
  if (authLoading) return <div className="wrap" role="status">Verifying your account...</div>;
  if (!isLoggedIn || !customerToken) {
    return <Navigate to="/login" state={{ from: "/checkout" }} replace />;
  }
  return <CheckoutForm key={customerToken} />;
}

function CheckoutForm() {
  const { lines, pin, clearCart, customerToken, customer } = useStore();
  const active = useRef(false);
  const submitting = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const [f, setF] = useState({
    name: customer?.name || "",
    phone: customer?.mobile || "",
    address: "",
    pincode: pin || ""
  });

  const [errs, setErrs] = useState({});
  const [banner, setBanner] = useState("");
  const [placingOrder, setPlacingOrder] = useState(false);
  const [order, setOrder] = useState(null);

  const [deliveryResults, setDeliveryResults] =
    useState({});

  const [checking, setChecking] = useState(false);
  const [servicesAvailable, setServicesAvailable] = useState(false);

  const [checkedKey, setCheckedKey] = useState("");

  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const checkServices = () => {
      checkCustomerServices(controller.signal)
        .then(() => {
          if (active) setServicesAvailable(true);
        })
        .catch(() => {
          if (active) setServicesAvailable(false);
        });
    };

    checkServices();
    const interval = window.setInterval(checkServices, 15000);

    return () => {
      active = false;
      controller.abort();
      window.clearInterval(interval);
    };
  }, []);

  const cartKey = JSON.stringify(
    lines.map(({ p, variant, qty }) => [
      String(p.id || p._id),
      variant?.variantId || "",
      qty,
      variant ? variant.stock : p.stock
    ])
  );

  const currentKey =
    `${f.pincode.trim()}:${cartKey}`;

  const results =
    checkedKey === currentKey
      ? deliveryResults
      : {};

  const checkoutLines = lines.map((line) => ({
    ...line,
    p: cartProduct(line)
  }));
  const s = summarize(
    checkoutLines,
    f.pincode,
    results
  );

  // Automatically check delivery
  useEffect(() => {
    let active = true;

    setDeliveryResults({});
    setCheckedKey("");

    if (!validPin(f.pincode) || !lines.length) {
      setChecking(false);
      return;
    }

    setChecking(true);

    const timer = setTimeout(async () => {
      try {
        const data = await checkCartDelivery(
          checkoutLines,
          f.pincode
        );

        if (active) {
          setDeliveryResults(data);
          setCheckedKey(currentKey);
        }
      } catch (error) {
        if (active) {
          setBanner(
            "Unable to verify delivery. Please try again."
          );
        }
      } finally {
        if (active) {
          setChecking(false);
        }
      }
    }, 400);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [currentKey, retry]);

  // Update checkout fields
  const set = (k) => (e) => {
    const value = e.target.value;

    setF((prev) => ({
      ...prev,
      [k]: value
    }));

    setErrs((prev) => ({
      ...prev,
      [k]: ""
    }));

    setBanner("");

    if (k === "pincode") {
      setDeliveryResults({});
      setCheckedKey("");
    }
  };

  const deliveryChecks = checkoutLines.map(({ p, variant }) => ({
    name: p.name,
    id: `${String(p.id || p._id)}${variant ? `:${variant.variantId}` : ""}`,
    ...delivery(
      p,
      f.pincode,
      results[String(p.id || p._id)]
    )
  }));

  const verified =
    !checking &&
    checkedKey === currentKey &&
    s.deliveryVerified;
  const canPlaceOrder = verified && servicesAvailable && Boolean(customerToken);

  // Validate checkout details
  const place = async () => {
    if (submitting.current || placingOrder || !canPlaceOrder) return;

    const e = {};

    if (f.name.trim().length < 2) {
      e.name = "Enter your full name.";
    }

    if (!/^[6-9]\d{9}$/.test(f.phone)) {
      e.phone =
        "Enter a valid 10-digit mobile number.";
    }

    if (f.address.trim().length < 6) {
      e.address = "Enter your full address.";
    }

    if (!validPin(f.pincode)) {
      e.pincode =
        "Enter a valid 6-digit pincode.";
    } else if (checking) {
      e.pincode =
        "Please wait while we check delivery.";
    } else if (
      deliveryChecks.some(
        (item) => item.status === "no"
      )
    ) {
      e.pincode =
        "Some items cannot be delivered to this pincode or are unavailable.";
    } else if (!verified) {
      const unverifiedItems = deliveryChecks
        .filter((item) => item.status !== "ok")
        .map((item) => `${item.name}: ${item.text}`);

      e.pincode = unverifiedItems.length
        ? unverifiedItems.join(" ")
        : "Delivery could not be verified for all items.";
    }

    setErrs(e);

    if (Object.keys(e).length) {
      setBanner(
        "Please fix the errors shown above, then try again."
      );
      return;
    }

    const token = customerToken;
    if (!token || getCustomerToken() !== token) {
      setBanner(
        "Please sign in before placing an order."
      );
      return;
    }

    submitting.current = true;
    setPlacingOrder(true);

    try {
      const created = await createCustomerOrder(
        token,
        lines.map(({ p, variant, qty }) => ({
          productId: String(p.id || p._id),
          variantId: variant?.variantId || undefined,
          quantity: qty
        })),
        {
          name: f.name.trim(),
          phone: f.phone.trim(),
          address: f.address.trim(),
          pincode: f.pincode.trim()
        },
        "cod"
      );

      if (!active.current || getCustomerToken() !== token) return;
      setOrder(created);
      clearCart();
      setBanner("");
    } catch (error) {
      if (active.current && getCustomerToken() === token) {
        setBanner(error.message);
      }
    } finally {
      submitting.current = false;
      if (active.current && getCustomerToken() === token) setPlacingOrder(false);
    }
  };

  if (order) {
    return (
      <div
        className="wrap"
        style={{
          padding: "80px 20px",
          textAlign: "center"
        }}
      >
        <h1>Order placed successfully</h1>
        <p>
          Order number: <strong>{order.orderNumber}</strong>
        </p>
        <p>Total: {inr(order.total)}</p>
        <p className="sub">
          Cash on Delivery. Your order is awaiting seller confirmation.
          Pay when your order is delivered.
        </p>
        <Link to="/account/orders" className="btn">
          View My Orders
        </Link>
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
        <h1>Nothing to check out</h1>

        <Link to="/shop" className="btn">
          Browse products
        </Link>
      </div>
    );
  }

  // Input field
  const field = (k, label, extra = {}) => (
    <label>
      {label}

      <input
        className="field"
        value={f[k]}
        onChange={set(k)}
        disabled={placingOrder}
        {...extra}
      />

      {errs[k] && (
        <span className="err">
          {errs[k]}
        </span>
      )}
    </label>
  );

  return (
    <div className="wrap two">
      <div className="form">

        <h1 style={{ fontSize: 40 }}>
          Checkout
        </h1>

        <h3 style={{ fontSize: 24 }}>
          Delivery details
        </h3>

        {field("name", "Full name", {
          autoComplete: "name"
        })}

        {field("phone", "Mobile number", {
          inputMode: "numeric",
          maxLength: 10
        })}

        {field("address", "Address")}

        {field("pincode", "Pincode", {
          inputMode: "numeric",
          maxLength: 6
        })}

        <p className="sub">
          Delivery depends on each seller’s configured pincode coverage.
        </p>

        {/* Delivery verification status */}
        {validPin(f.pincode) && (
          <div
            className="sub"
            aria-live="polite"
          >
            {checking ? (
              <p>Checking delivery availability...</p>
            ) : (
              <>
                {checkedKey !== currentKey && <p>Delivery has not been verified.</p>}
                {checkedKey === currentKey && deliveryChecks.map((item) => (
                  <p
                    key={item.id}
                    style={{
                      color:
                        item.status === "ok"
                          ? "#287a3e"
                          : "#b45309",
                      margin: "5px 0"
                    }}
                  >
                    {item.name}: {item.text}
                  </p>
                ))}

                {verified && (
                  <p style={{ color: "#287a3e" }}>
                    All items are deliverable according
                    to seller settings.
                  </p>
                )}

                {!verified && (
                  <button
                    type="button"
                    className="linkb"
                    onClick={() =>
                      setRetry((prev) => prev + 1)
                    }
                  >
                    Check delivery again
                  </button>
                )}
              </>
            )}
          </div>
        )}

        <h3
          style={{
            fontSize: 24,
            marginTop: 10
          }}
        >
          Payment
        </h3>

        <div className="pay">
          <label>
            <input type="radio" name="paymentMethod" value="cod" checked readOnly />
            <strong>Cash on Delivery</strong>
          </label>
          <p className="sub">Pay when your order is delivered.</p>
          <p className="sub">Online payment is currently unavailable.</p>
        </div>
      </div>

      <aside className="sum">

        <h3
          style={{
            fontSize: 26,
            marginBottom: 8
          }}
        >
          Order summary
        </h3>

        {checkoutLines.map(({ p, variant, qty }) => (
          <div
            key={`${p.id}:${variant?.variantId || ""}`}
            className="sub"
            style={{
              display: "flex",
              justifyContent: "space-between"
            }}
          >
            <span>
              {p.name} × {qty}
              {variant && (
                <span className="checkout-variant-details">
                  {Object.entries(variant.attributes || {}).map(([name, value]) => `${name}: ${value}`).join(" · ")}
                  {variant.sku && ` · SKU: ${variant.sku}`}
                </span>
              )}
            </span>

            <span className="checkout-line-price">
              <img src={p.img} alt="" />
              {inr(p.price * qty)}
            </span>
          </div>
        ))}

        <table style={{ marginTop: 10 }}>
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

            {!s.cgst && !s.igst && (
              <tr>
                <td>GST (included)</td>
                <td>{inr(s.gst)}</td>
              </tr>
            )}

            <tr>
              <td>Shipping (estimated)</td>
              <td>
                {s.ship ? inr(s.ship) : "Free"}
              </td>
            </tr>

            <tr className="tot">
              <td>Total</td>
              <td>{inr(s.total)}</td>
            </tr>
          </tbody>
        </table>

        {banner && (
          <div
            role="status"
            style={{
              marginTop: 10,
              color: "#b91c1c"
            }}
          >
            {banner}
          </div>
        )}

        <button
          className="btn"
          style={{
            width: "100%",
            marginTop: 14
          }}
          onClick={place}
          disabled={checking || placingOrder || !canPlaceOrder}
        >
          {placingOrder
            ? "Saving order..."
            : checking
            ? "Checking delivery..."
            : !servicesAvailable
              ? "Order services unavailable"
              : canPlaceOrder
              ? "Place COD order"
              : "Verify delivery to continue"}
        </button>

        <p className="sub" style={{ marginTop: 8 }}>
          Pay on delivery. Your order will await seller confirmation.
        </p>

      </aside>
    </div>
  );
}
