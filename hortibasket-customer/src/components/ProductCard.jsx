
import { Link } from "react-router-dom";
import Icon from "./Icon.jsx";
import { useStore } from "../context/StoreContext.jsx";
import { inr, discount, delivery } from "../lib/shop.js";
import { getImageUrl } from "../services/productApi.js";

export default function ProductCard({ p }) {
  const { pin, add, wish, toggleWish, cart } = useStore();

  const d = delivery(p, pin);
  const liked = wish.map(String).includes(String(p.id));
  const inCart = p.hasVariants
    ? Object.entries(cart).filter(([key]) => key.startsWith(`${p.id}::`)).reduce((sum, [, qty]) => sum + Number(qty), 0)
    : cart[p.id] || 0;
  const activeVariants = p.hasVariants
    ? (p.variants || []).filter((variant) => variant.active !== false && Number(variant.stock) > 0)
    : [];
  const minPrice = activeVariants.length
    ? Math.min(...activeVariants.map((variant) => Number(variant.price)))
    : Number(p.price);
  const maxPrice = activeVariants.length
    ? Math.max(...activeVariants.map((variant) => Number(variant.price)))
    : Number(p.price);
  const minMrp = activeVariants.length
    ? Math.min(...activeVariants.map((variant) => Number(variant.mrp)))
    : Number(p.mrp);
  const maxMrp = activeVariants.length
    ? Math.max(...activeVariants.map((variant) => Number(variant.mrp)))
    : Number(p.mrp);
  const sale = maxMrp > minPrice;
  const outOfStock = p.hasVariants
    ? activeVariants.length === 0
    : p.stock <= 0;
  const unavailable = outOfStock || d.status === "no";
  const availableColours = p.hasVariants
    ? [...new Set(activeVariants
        .map((variant) => variant.attributes?.colour || variant.attributes?.color)
        .filter(Boolean))]
    : [];

  const to = `/product/${p.id}`;

  return (
    <article className="card">
      <div className="pic">
        <Link to={to} aria-label={p.name}>
          <img
            src={getImageUrl(p.img)}
            alt={p.name}
            loading="lazy"
            className={p.contain ? "ct" : ""}
            style={{
              objectPosition: p.pos || "50% 50%"
            }}
          />

          <span className="qv">View details</span>
        </Link>

        <button
          className="wish"
          onClick={() => toggleWish(p.id)}
          aria-label={
            liked
              ? "Remove from wishlist"
              : "Save to wishlist"
          }
          aria-pressed={liked}
        >
          <Icon name="heart" filled={liked} />
        </button>

        <div className="tags">
          {p.lead > 0 && (
            <span className="mt">Made to order</span>
          )}

          {sale && (
            <span className="sale">Sale</span>
          )}
        </div>
      </div>

      <div className="body">
        <h3>
          <Link to={to}>{p.name}</Link>
        </h3>

        <div className="sub">
          {p.mat} · Ages {p.age} · {p.seller} studio
        </div>

        <div className="price">
          {p.hasVariants && minPrice !== maxPrice ? (
            <b>{inr(minPrice)} - {inr(maxPrice)}</b>
          ) : (
            <>
              {sale && <s>{inr(p.hasVariants ? maxMrp : p.mrp)}</s>}
              <b>{inr(minPrice)}</b>
            </>
          )}

          {!p.hasVariants && sale && (
            <span className="off">
              {discount(p)}% off
            </span>
          )}
        </div>

        <div className="sub">
          Inclusive of {p.gst}% GST
        </div>

        {availableColours.length > 0 && (
          <div className="card-colours" aria-label="Available colours">
            <span className="sub">Colours</span>
            {availableColours.map((colour) => {
              const option = (p.variantOptions || []).find(
                (item) => String(item.name).toLowerCase() === "colour"
              );
              const optionValue = (option?.values || []).find(
                (item) => String(item.value).toLowerCase() === String(colour).toLowerCase()
              );
              return (
                <span
                  key={colour}
                  className="colour-swatch"
                  style={{ backgroundColor: optionValue?.color || colour }}
                  title={colour}
                  aria-label={colour}
                />
              );
            })}
          </div>
        )}

        <div className={`badge ${d.status}`}>
          {outOfStock ? "Out of stock" : d.text}
        </div>

        {p.hasVariants ? (
          <Link className="btn out add" to={to}>
            Choose options
          </Link>
        ) : (
          <button
            className="btn out add"
            disabled={unavailable || inCart >= p.stock}
            onClick={() => add(p.id)}
          >
            {outOfStock
              ? "Out of stock"
              : d.status === "no"
                ? "Unavailable at your pincode"
                : inCart >= p.stock
                  ? "Maximum available quantity"
                  : inCart
                    ? `Add another (${inCart} in cart)`
                    : "Add to cart"}
          </button>
        )}
      </div>
    </article>
  );
}
