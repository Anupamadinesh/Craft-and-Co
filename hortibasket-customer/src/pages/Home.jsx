
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";
import ProductCard from "../components/ProductCard.jsx";
import Icon from "../components/Icon.jsx";

const TRUST = [
  ["truck", "Free shipping", "On orders above ₹999"],
  ["shield", "Secure payments", "UPI, cards, netbanking, COD"],
  ["return", "Easy returns", "7-day return on eligible items"],
  ["chat", "Friendly support", "Help with orders and delivery"]
];

const LOOK = [
  ["living", "Modern living room with a tan sofa"],
  ["roses", "Roses arranged in a vase"],
  ["yellow", "Yellow armchair and round mirror"],
  ["orange", "Orange sofa under a gallery wall"]
];

const CATEGORY_ARTWORK = {
  wooden: { img: "dolls", pos: "50% 40%" },
  soft: { img: "pile", pos: "50% 55%" },
  decor: { img: "beige", pos: "50% 22%" },
  art: { img: "mural", pos: "50% 50%" },
  gifts: { img: "brass", pos: "35% 72%" }
};

export default function Home() {
  const {
    products,
    productsLoading,
    productsError,
    refreshProducts,
    categories,
    categoriesLoading,
    categoriesError
  } = useStore();

  // Dynamic trending products from MongoDB
  const trending = [...products]
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 8);

  return (
    <>
      {/* HERO SECTION */}
      <section className="hero">
        <div className="wrap hg">
          <div className="ht">
            <h1>Handcrafted with care for memorable homes</h1>

            <p>
              Wooden toys, soft toys, crafts and decor from
              independent makers across India. Add your
              pincode to see what reaches you.
            </p>

            <Link to="/shop" className="btn">
              Shop best sellers
            </Link>
          </div>

          <div className="hi">
            <img
              src="/images/rattan.jpg"
              alt="Living room with a rattan sideboard, framed art and vases"
            />
          </div>
        </div>
      </section>

      {/* CATEGORIES */}
      <div className="wrap">
        <h2 className="sec">
          Designed by makers, chosen for your home
        </h2>

        <p className="subt">Browse by category.</p>

        {categoriesError ? (
          <p className="err" role="alert">{categoriesError}</p>
        ) : categoriesLoading ? (
          <p className="sub">Loading categories...</p>
        ) : (
          <div className="cats">
            {categories.map((c) => {
            const artwork = CATEGORY_ARTWORK[c.id] || {
              img: "beige",
              pos: "50% 50%"
            };
            const count = products.filter(
              (p) => p.cat === c.id
            ).length;

            return (
              <Link
                key={c.id}
                to={`/shop?cat=${c.id}`}
                className="cat"
              >
                <span className="ci">
                  <img
                    src={c.image || `/images/${artwork.img}.jpg`}
                    alt=""
                    style={{ objectPosition: artwork.pos }}
                  />
                </span>

                <b>{c.name}</b>

                <small className="sub">
                  {productsLoading
                    ? "Loading..."
                    : productsError
                      ? "Unavailable"
                      : `${count} product${count === 1 ? "" : "s"}`}
                </small>
              </Link>
            );
            })}
          </div>
        )}
      </div>

      {/* TRUST SECTION */}
      <section className="trust">
        <div className="wrap tg">
          {TRUST.map(([ic, title, subtitle]) => (
            <div key={title}>
              <Icon name={ic} size={30} />

              <p style={{ margin: 0 }}>
                <b>{title}</b>
                <span>{subtitle}</span>
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* TRENDING PRODUCTS */}
      <div className="wrap">
        <h2 className="sec">Trending products</h2>

        <p className="subt">
          Our most loved pieces right now.
        </p>

        {productsLoading ? (
          <div className="empty" role="status">
            Loading products...
          </div>
        ) : productsError ? (
          <div className="empty" role="alert">
            <p>{productsError}</p>

            <button
              className="btn"
              onClick={refreshProducts}
            >
              Try again
            </button>
          </div>
        ) : trending.length > 0 ? (
          <div className="grid">
            {trending.map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
          </div>
        ) : (
          <div className="empty">
            No products available yet.
            Please check back soon.
          </div>
        )}

        {/* INSPIRATION */}
        <h2 className="sec">
          Styled with handmade pieces
        </h2>

        <p className="subt">
          Living room ideas. Tap a photo to shop home decor.
        </p>

        <div className="look">
          {LOOK.map(([key, alt]) => (
            <Link
              key={key}
              to="/shop?cat=decor"
            >
              <img
                src={`/images/${key}.jpg`}
                alt={alt}
                loading="lazy"
              />
            </Link>
          ))}
        </div>

        {/* ARTISAN STORY */}
        <div
          className="story"
          style={{
            backgroundImage:
              "linear-gradient(90deg,rgba(20,14,10,.75),rgba(20,14,10,.1)),url(/images/kerala.jpg)"
          }}
        >
          <div>
            <h2>Made by artisans across India</h2>

            <p>
              From Kerala's backwaters to Jaipur's workshops,
              every piece is handmade and shipped by the maker.
            </p>

            <Link to="/shop" className="btn">
              Shop makers' picks
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
