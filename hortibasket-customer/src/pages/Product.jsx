
import { useState } from "react";
import {
  useParams,
  Link,
  useNavigate
} from "react-router-dom";

import { useStore } from "../context/StoreContext.jsx";
import {
  inr,
  discount,
  gstSplit,
  delivery,
  validPin
} from "../lib/shop.js";

import ProductCard from "../components/ProductCard.jsx";
import Icon from "../components/Icon.jsx";
import Placeholder from "./Placeholder.jsx";

const CATEGORY_NAMES = {
  crafts: "Handmade Crafts",
  wooden: "Wooden Toys",
  soft: "Soft Toys",
  decor: "Home Decor",
  art: "Art & Wall Decor",
  gifts: "Gifts"
};

export default function Product() {
  const { id } = useParams();

  // MongoDB IDs are strings, not numbers.
  return <ProductView key={id} id={id} />;
}

function ProductView({ id }) {
  const {
    products = [],
    productsLoading,
    productsError,
    refreshProducts,
    pin,
    setPin,
    add,
    wish,
    toggleWish
  } = useStore();

  const [qty, setQty] = useState(1);
  const [pinIn, setPinIn] = useState(pin);
  const [err, setErr] = useState("");
  const [added, setAdded] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [selectedImage, setSelectedImage] = useState("");

  const navigate = useNavigate();

  // Find the real MongoDB product.
  const p = products.find(
    (product) => String(product.id || product._id) === String(id)
  );

  if (productsLoading) {
    return (
      <div className="wrap">
        <p className="sub" style={{ padding: "40px 0" }}>
          Loading product details...
        </p>
      </div>
    );
  }

  if (productsError) {
    return (
      <div className="wrap" style={{ padding: "40px 0" }}>
        <p role="alert" className="err">
          {productsError}
        </p>
        <button
          className="btn"
          onClick={refreshProducts}
        >
          Try again
        </button>
      </div>
    );
  }

  if (!p) {
    return <Placeholder title="Product not found" />;
  }

  const variants = p.hasVariants
    ? (p.variants || []).filter((variant) => variant.active !== false)
    : [];
  const selectedVariant = variants.find(
    (variant) => variant.variantId === selectedVariantId
  ) || variants.find((variant) => Number(variant.stock) > 0) || variants[0] || null;
  const variantImages = selectedVariant?.images || [];
  const productImages = Array.isArray(p.images) ? p.images : [];
  const imageGallery = [...new Set([
    ...variantImages,
    ...productImages,
    p.img
  ].filter(Boolean))];
  const effectiveImage = imageGallery.includes(selectedImage)
    ? selectedImage
    : imageGallery[0];
  const effectivePrice = selectedVariant ? selectedVariant.price : p.price;
  const effectiveMrp = selectedVariant ? selectedVariant.mrp : p.mrp;
  const effectiveStock = selectedVariant
    ? Number(selectedVariant.stock) || 0
    : Math.max(0, Number(p.stock) || 0);

  const displayProduct = {
    ...p,
    price: effectivePrice,
    mrp: effectiveMrp,
    stock: effectiveStock,
    img: effectiveImage
  };
  const d = delivery(displayProduct, pin);
  const { base, gst } = gstSplit(displayProduct);

  const liked = wish.some(
    (wishId) => String(wishId) === String(p.id)
  );

  const sale = Number(effectiveMrp) > Number(effectivePrice);
  const stock = effectiveStock;

  const unavailable = d.status === "no" || stock === 0 ||
    (p.hasVariants && !selectedVariant);
  const displayQty = stock > 0 ? Math.min(qty, stock) : 1;

  const related = products
    .filter(
      (product) =>
        product.cat === p.cat &&
        String(product.id) !== String(p.id)
    )
    .slice(0, 4);

  const categoryName =
    CATEGORY_NAMES[p.cat] || p.cat || "Products";

  const check = () => {
    if (validPin(pinIn)) {
      setErr("");
      setPin(pinIn.trim());
    } else {
      setErr("Enter a valid 6-digit pincode.");
    }
  };

  const chooseVariant = (variant) => {
    setSelectedVariantId(variant.variantId);
    setSelectedImage("");
    setQty(1);
    setAdded(false);
  };

  const addNow = () => {
    if (unavailable || (p.hasVariants && !selectedVariant)) return;

    add(p.id, displayQty, selectedVariant?.variantId);
    setAdded(true);
  };

  const buyNow = () => {
    if (unavailable || (p.hasVariants && !selectedVariant)) return;

    add(p.id, displayQty, selectedVariant?.variantId);
    navigate("/checkout");
  };

  return (
    <div className="wrap">
      {/* BREADCRUMB */}
      <p
        className="sub"
        style={{ margin: "20px 0 0" }}
      >
        <Link to="/shop">Shop</Link>
        {" / "}
        <Link to={`/shop?cat=${p.cat}`}>
          {categoryName}
        </Link>
      </p>

      <div
        className="pd"
        style={{ padding: "20px 0 10px" }}
      >
        {/* PRODUCT IMAGE GALLERY */}
        <div className="product-gallery">
          <div className="pic">
            {effectiveImage ? (
              <img
                src={effectiveImage}
                alt={p.name}
                className={p.contain ? "ct" : ""}
                style={{
                  objectPosition: p.pos || "50% 50%"
                }}
              />
            ) : (
              <div className="product-image-empty">Image unavailable</div>
            )}
          </div>
          {imageGallery.length > 1 && (
            <div className="product-thumbnails" aria-label="Product images">
              {imageGallery.map((image, index) => (
                <button
                  type="button"
                  key={image}
                  className={effectiveImage === image ? "product-thumbnail selected" : "product-thumbnail"}
                  onClick={() => setSelectedImage(image)}
                  aria-label={`View product image ${index + 1}`}
                  aria-pressed={effectiveImage === image}
                >
                  <img src={image} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* PRODUCT DETAILS */}
        <div>
          <h1>{p.name}</h1>

          <div className="sub">
            {p.mat || "Handmade"}
            {" · "}
            Ages {p.age || "All"}
            {" · "}
            Sold by {p.seller || p.sellerName || "Seller"}
            {Number(p.rating) > 0 && (
              <>{" · "}★ {p.rating}</>
            )}
          </div>

          {/* PRICE */}
          <div
            className="price"
            style={{
              fontSize: 26,
              margin: "14px 0 0"
            }}
          >
            {sale && <s>{inr(effectiveMrp)}</s>}

            <b>{inr(effectivePrice)}</b>

            {sale && (
              <span className="off">
                {discount(displayProduct)}% off
              </span>
            )}
          </div>

          {/* GST */}
          <table className="pt">
            <tbody>
              <tr>
                <td>Price before GST</td>
                <td>{inr(base)}</td>
              </tr>

              <tr>
                <td>GST ({p.gst}%)</td>
                <td>{inr(gst)}</td>
              </tr>

              <tr>
                <td>
                  <b>You pay (GST included)</b>
                </td>
                <td>
                  <b>{inr(effectivePrice)}</b>
                </td>
              </tr>
            </tbody>
          </table>

          {p.hasVariants && (
            <div className="variant-selectors" aria-label="Product variations">
              {(p.variantOptions || []).map((option) => {
                const optionName = String(option.name || "").toLowerCase();
                const selectedAttributes = selectedVariant?.attributes || {};
                return (
                  <fieldset key={option.name} className="variant-selector">
                    <legend>{option.name}</legend>
                    <div className="variant-selector-options">
                      {(option.values || []).map((value) => {
                        const candidate = variants.find((variant) =>
                          String(variant.attributes?.[optionName] || "").toLowerCase() ===
                            String(value.value).toLowerCase() &&
                          Object.entries(selectedAttributes)
                            .filter(([name]) => name !== optionName)
                            .every(([name, selectedValue]) =>
                              String(variant.attributes?.[name] || "").toLowerCase() ===
                              String(selectedValue).toLowerCase()
                            )
                        );
                        const selected = String(selectedAttributes[optionName] || "").toLowerCase() ===
                          String(value.value).toLowerCase();
                        return (
                          <button
                            type="button"
                            key={value.value}
                            className={selected ? "variant-option selected" : "variant-option"}
                            disabled={!candidate || candidate.stock <= 0 || candidate.active === false}
                            onClick={() => chooseVariant(candidate)}
                            title={candidate && candidate.stock > 0 ? value.label : `${value.label} unavailable`}
                          >
                            {(optionName === "colour" || optionName === "color") && (value.color || value.value) && (
                              <span
                                className="colour-swatch"
                                style={{ backgroundColor: value.color || value.value }}
                                aria-hidden="true"
                              />
                            )}
                            {value.label}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
              {!selectedVariant && (
                <p className="sub" role="status">Select all variations to continue.</p>
              )}
              {selectedVariant && (
                <p className="sub" role="status">
                  Selected: {Object.entries(selectedVariant.attributes || {}).map(([name, value]) => `${name}: ${value}`).join(" · ")}
                  {selectedVariant.sku ? ` · SKU: ${selectedVariant.sku}` : ""}
                  {selectedVariant.stock > 0 && selectedVariant.stock < 5
                    ? ` · Only ${selectedVariant.stock} left`
                    : ""}
                </p>
              )}
            </div>
          )}

          {/* STOCK */}
          <p className="sub" style={{ marginTop: 14 }}>
            {stock > 0
              ? `${stock} available in stock`
              : "Out of stock"}
          </p>

          {/* PINCODE CHECK */}
          <div
            className="sub"
            style={{ marginTop: 14 }}
          >
            Check delivery
          </div>

          <div className="pinrow">
            <input
              className="field"
              value={pinIn}
              onChange={(e) =>
                setPinIn(e.target.value)
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  check();
                }
              }}
              inputMode="numeric"
              maxLength={6}
              placeholder="Enter pincode"
              aria-label="Pincode"
            />

            <button
              className="btn out"
              onClick={check}
            >
              Check
            </button>
          </div>

          {err && (
            <div className="err" role="alert">
              {err}
            </div>
          )}

          <div
            className={`badge ${d.status}`}
            style={{ display: "inline-block" }}
          >
            {d.text}
          </div>

          {/* QUANTITY AND CART */}
          <div className="row">
            <div className="qty">
              <button
                onClick={() =>
                  setQty(Math.max(1, qty - 1))
                }
                disabled={qty <= 1}
                aria-label="Decrease quantity"
              >
                −
              </button>

              <span>{displayQty}</span>

              <button
                onClick={() =>
                  setQty(Math.min(stock, qty + 1))
                }
                disabled={qty >= stock}
                aria-label="Increase quantity"
              >
                +
              </button>
            </div>

            <button
              className="btn"
              disabled={unavailable}
              onClick={addNow}
            >
              {stock === 0
                ? "Out of stock"
                : added
                  ? "Added to cart"
                  : "Add to cart"}
            </button>

            <button
              className="btn out"
              disabled={unavailable}
              onClick={buyNow}
            >
              Buy now
            </button>

            <button
              className="btn out"
              onClick={() => toggleWish(p.id)}
              aria-pressed={liked}
            >
              <Icon
                name="heart"
                filled={liked}
              />
              {" "}
              {liked ? "Saved" : "Save"}
            </button>
          </div>

          {d.status === "no" && (
            <p className="sub">
              Delivery is currently unavailable
              for your selected pincode.
            </p>
          )}

          {/* DESCRIPTION */}
          {p.description && (
            <section style={{ marginTop: 24 }}>
              <h2>Product description</h2>
              <p>{p.description}</p>
            </section>
          )}
        </div>
      </div>

      {/* RELATED PRODUCTS */}
      {related.length > 0 && (
        <>
          <h2 className="sec">
            You may also like
          </h2>

          <div className="grid">
            {related.map((product) => (
              <ProductCard
                key={product.id}
                p={product}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
