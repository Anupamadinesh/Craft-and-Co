import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";

const EXPLORE = [["Home", "/"], ["Collections", "/shop"], ["Shop", "/shop"], ["Categories", "/shop"]];
const YOUR_SPACE = [["Wishlist", "/wishlist"], ["My account", "/account"]];

export default function SideMenu({ open, onClose }) {
  const { isLoggedIn, logout } = useStore();
  const navigate = useNavigate();

  // Close on Escape. The cleanup function removes the listener (important!).
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const renderLinks = (items) =>
    items.map(([label, to]) => (
      <Link key={label} to={to} onClick={onClose}>{label}</Link>
    ));

  return (
    <>
      <div className={`scrim ${open ? "on" : ""}`} onClick={onClose} />
      <aside className={`side ${open ? "on" : ""}`} aria-hidden={!open} aria-label="Menu">
        <div className="logo">Craft&amp;Co</div>
        <h3>Explore</h3>
        {renderLinks(EXPLORE)}
        <h3>Your space</h3>
        {renderLinks(YOUR_SPACE)}
        {isLoggedIn ? (
          <button
            className="link-btn"
            onClick={() => {
              logout();
              onClose();
              navigate("/", { replace: true });
            }}
          >
            Sign out
          </button>
        ) : (
          <Link to="/login" onClick={onClose}>
            <b>Sign in</b>
          </Link>
        )}
      </aside>
    </>
  );
}
