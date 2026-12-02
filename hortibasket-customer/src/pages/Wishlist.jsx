
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";
import ProductCard from "../components/ProductCard.jsx";

export default function Wishlist() {
  const {
    wishlistProducts,
    productsLoading,
    productsError,
    refreshProducts,
    accountStateLoading,
    accountStateNotice,
    accountSyncError
  } = useStore();

  const items = wishlistProducts || [];

  return (
    <div className="wrap">
      <h2 className="sec">Your wishlist</h2>

      {productsLoading || accountStateLoading ? (
        <div style={{ textAlign: "center" }}>
          <p className="sub">
            Loading your wishlist...
          </p>
        </div>
      ) : productsError ? (
        <div style={{ textAlign: "center" }}>
          <p className="sub">
            Unable to load your wishlist.
          </p>

          <button
            className="btn"
            onClick={refreshProducts}
          >
            Try again
          </button>
        </div>
      ) : items.length ? (
        <>
          {accountSyncError && (
            <p className="err" role="alert">
              Couldn’t sync your saved wishlist: {accountSyncError}
            </p>
          )}
          {accountStateNotice && (
            <p className="sub" role="status">{accountStateNotice}</p>
          )}
          <div className="grid">
            {items.map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
          </div>
        </>
      ) : (
        <>
          {accountSyncError && (
            <p className="err" role="alert">
              Couldn’t sync your saved wishlist: {accountSyncError}
            </p>
          )}
          {accountStateNotice && (
            <p className="sub" role="status">{accountStateNotice}</p>
          )}
          <div style={{ textAlign: "center" }}>
            <p className="sub">
              Tap the heart on any product to save it here.
            </p>

            <Link to="/shop" className="btn">
              Browse products
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
