
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ProductCard from "../components/ProductCard.jsx";
import { useStore } from "../context/StoreContext.jsx";
import { delivery, inr } from "../lib/shop.js";

const SORTS = {
  rel: (a, b) => b.rating - a.rating,
  lo: (a, b) => a.price - b.price,
  hi: (a, b) => b.price - a.price,
  new: (a, b) =>
    new Date(b.createdAt || 0).getTime() -
    new Date(a.createdAt || 0).getTime()
};

export default function Shop() {
  const [params, setParams] = useSearchParams();

  const cat = params.get("cat") || "";
  const q = params.get("q") || "";

  // Products now come from MongoDB through StoreContext
  const {
    pin,
    setLocOpen,
    products,
    categories,
    productsLoading,
    productsError,
    refreshProducts,
    categoriesError
  } = useStore();

  const [mats, setMats] = useState([]);
  const [age, setAge] = useState("");
  const [max, setMax] = useState(10000);
  const [onlyDeliv, setOnlyDeliv] = useState(false);
  const [onlyCod, setOnlyCod] = useState(false);
  const [sort, setSort] = useState("rel");
  const [show, setShow] = useState(false);

  // Materials are calculated from actual MongoDB products
  const MATS = useMemo(
    () => [...new Set(products.map((p) => p.mat).filter(Boolean))],
    [products]
  );

  const setCat = (c) => {
    const next = new URLSearchParams(params);

    if (c) {
      next.set("cat", c);
    } else {
      next.delete("cat");
    }

    setParams(next);
  };

  const needPin = (setter) => (e) => {
    if (e.target.checked && !pin) {
      setLocOpen(true);
    } else {
      setter(e.target.checked);
    }
  };

  const reset = () => {
    setMats([]);
    setAge("");
    setMax(10000);
    setOnlyDeliv(false);
    setOnlyCod(false);
    setParams({});
  };

  // Filter real products from MongoDB
  const list = useMemo(() => {
    const filtered = products.filter((p) => {
      const categoryMatch = !cat || p.cat === cat;

      const materialMatch =
        !mats.length || mats.includes(p.mat);

      const ageMatch =
        !age || p.age === age || p.age === "All";

      const priceMatch = p.price <= max;

      const searchMatch =
        !q ||
        `${p.name} ${p.mat || ""}`
          .toLowerCase()
          .includes(q.toLowerCase());

      const deliveryInfo =
        onlyDeliv || onlyCod ? delivery(p, pin) : null;

      const deliveryMatch =
        !onlyDeliv || deliveryInfo?.status === "ok";

      const codMatch =
        !onlyCod || deliveryInfo?.cod;

      return (
        categoryMatch &&
        materialMatch &&
        ageMatch &&
        priceMatch &&
        searchMatch &&
        deliveryMatch &&
        codMatch
      );
    });

    return filtered.sort(SORTS[sort]);
  }, [
    products,
    cat,
    q,
    mats,
    age,
    max,
    onlyDeliv,
    onlyCod,
    sort,
    pin
  ]);

  const categoryName =
    categories.find((c) => c.id === cat)?.name || "Shop all";

  return (
    <div className="wrap">
      <h2 className="sec">{categoryName}</h2>

      {q && (
        <p className="subt">
          Results for “{q}”
        </p>
      )}

      {/* CATEGORY BUTTONS */}
      <div
        className="chips2"
        style={{ justifyContent: "center" }}
      >
        <button
          className={`chip ${!cat ? "on" : ""}`}
          onClick={() => setCat("")}
        >
          All
        </button>

        {categories.map((c) => (
          <button
            key={c.id}
            className={`chip ${cat === c.id ? "on" : ""}`}
            onClick={() => setCat(c.id)}
          >
            {c.name}
          </button>
        ))}
      </div>
      {categoriesError && (
        <p className="err" role="alert">{categoriesError}</p>
      )}

      <div className="shop">
        {/* FILTER SIDEBAR */}
        <div className={`filters ${show ? "show" : ""}`}>
          <h3
            style={{
              fontSize: 24,
              marginBottom: 12
            }}
          >
            Filters
          </h3>

          {/* MATERIAL FILTER */}
          <fieldset className="fg">
            <legend>Material</legend>

            {MATS.map((m) => (
              <label key={m}>
                <input
                  type="checkbox"
                  checked={mats.includes(m)}
                  onChange={(e) =>
                    setMats(
                      e.target.checked
                        ? [...mats, m]
                        : mats.filter((x) => x !== m)
                    )
                  }
                />
                {" "}{m}
              </label>
            ))}
          </fieldset>

          {/* AGE FILTER */}
          <fieldset className="fg">
            <legend>Age group</legend>

            <select
              value={age}
              onChange={(e) => setAge(e.target.value)}
            >
              <option value="">Any age</option>
              <option value="0–2">0–2</option>
              <option value="3–5">3–5</option>
              <option value="6+">6+</option>
            </select>
          </fieldset>

          {/* PRICE FILTER */}
          <fieldset className="fg">
            <legend>Max price: {inr(max)}</legend>

            <input
              type="range"
              min="300"
              max="10000"
              step="100"
              value={max}
              onChange={(e) =>
                setMax(Number(e.target.value))
              }
            />
          </fieldset>

          {/* DELIVERY FILTER */}
          <fieldset className="fg">
            <legend>Delivery</legend>

            <label>
              <input
                type="checkbox"
                checked={onlyDeliv}
                onChange={needPin(setOnlyDeliv)}
              />
              {" "}Deliverable to my pincode
            </label>

            <label>
              <input
                type="checkbox"
                checked={onlyCod}
                onChange={needPin(setOnlyCod)}
              />
              {" "}COD available
            </label>
          </fieldset>

          <button
            className="btn out"
            style={{ width: "100%" }}
            onClick={reset}
          >
            Clear filters
          </button>
        </div>

        {/* PRODUCT AREA */}
        <div>
          <div className="tb">
            <span className="sub">
              {productsLoading
                ? "Loading products..."
                : productsError
                  ? "Products unavailable"
                  : `${list.length} product${list.length === 1 ? "" : "s"}`}
            </span>

            <span>
              <button
                className="btn out fbtn"
                onClick={() => setShow(!show)}
              >
                Filters
              </button>

              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                aria-label="Sort"
              >
                <option value="rel">
                  Sort: Popular
                </option>

                <option value="lo">
                  Price: low to high
                </option>

                <option value="hi">
                  Price: high to low
                </option>

                <option value="new">
                  Newest
                </option>
              </select>
            </span>
          </div>

          {/* LOADING STATE */}
          {productsLoading ? (
            <div className="empty" role="status">
              Loading products from HortiBasket...
            </div>
          ) : productsError ? (
            /* ERROR STATE */
            <div className="empty" role="alert">
              <p>{productsError}</p>

              <button
                className="btn"
                onClick={refreshProducts}
              >
                Try again
              </button>
            </div>
          ) : list.length > 0 ? (
            /* DYNAMIC PRODUCT GRID */
            <div className="grid">
              {list.map((p) => (
                <ProductCard
                  key={p.id}
                  p={p}
                />
              ))}
            </div>
          ) : (
            /* EMPTY STATE */
            <div className="empty">
              {products.length === 0
                ? "No products are available yet."
                : "No products match these filters. Try clearing a filter or changing your pincode."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
