
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import "./Layout.css";

export default function Layout({ nav = [] }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const signOut = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="seller-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <h2>HortiBasket</h2>
          <p>Seller Portal</p>
        </div>

        <nav className="sidebar-nav">
          {nav.map(([path, label]) => (
            <NavLink
              key={path}
              to={path}
              className={({ isActive }) =>
                `sidebar-link ${isActive ? "active" : ""}`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-account">
          <div className="account-avatar" aria-hidden="true">
            {(user?.shopName || user?.name || "S").charAt(0).toUpperCase()}
          </div>
          <div className="account-copy">
            <strong>{user?.shopName || user?.name || "Seller"}</strong>
            <span>Seller account</span>
          </div>
          <button type="button" className="logout-button" onClick={signOut}>
            Log out
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="content-header">
          <div>
            <span className="eyebrow">SELLER WORKSPACE</span>
            <p>Manage your shop, products, and stock.</p>
          </div>
          <NavLink to="/profile" className="header-profile">
            {user?.name || user?.ownerName || "My profile"}
          </NavLink>
        </header>
        <Outlet />
      </main>
    </div>
  );
}
