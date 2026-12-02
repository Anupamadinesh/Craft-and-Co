import { useEffect, useState } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  NavLink,
  Outlet,
  useNavigate,
} from "react-router-dom";

import Login from "./components/pages/Login.jsx";
import SellerApplications from "./components/pages/SellerApplications.jsx";
import ProductApprovals from "./components/pages/ProductApprovals.jsx";
import Orders from "./components/pages/Orders.jsx";
import Returns from "./components/pages/Returns.jsx";
import Payouts from "./components/pages/Payouts.jsx";
import Categories from "./components/pages/Categories.jsx";

import {
  getAdminToken,
  clearAdminToken
} from "./services/api.js";

import "./App.css";

function RequireAdmin() {
  const [authenticated, setAuthenticated] = useState(
    () => Boolean(getAdminToken())
  );

  useEffect(() => {
    const handleExpired = () => setAuthenticated(false);

    window.addEventListener(
      "admin-auth-expired",
      handleExpired
    );

    return () => {
      window.removeEventListener(
        "admin-auth-expired",
        handleExpired
      );
    };
  }, []);

  if (!authenticated) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}


function AdminLayout() {
  const navigate = useNavigate();

  function logout() {
    clearAdminToken();
    navigate("/login", { replace: true });
  }

  return (
    <div className="admin-layout">

      <aside className="sidebar">

        <div className="sidebar-brand">
          <h2>Craft&Co</h2>
          <p>Admin Portal</p>
        </div>

        <nav>
          <NavLink to="/sellers">
            Seller Applications
          </NavLink>

          <NavLink to="/products">
            Product Approvals
          </NavLink>

          <NavLink to="/orders">
            Orders
          </NavLink>

          <NavLink to="/returns">
            Order Returns
          </NavLink>

          <NavLink to="/payouts">
            Payouts
          </NavLink>

          <NavLink to="/categories">
            Categories
          </NavLink>
        </nav>

        <div className="sidebar-footer">

          <div className="admin-avatar">
            A
          </div>

          <div className="admin-account">
            <strong>Admin</strong>
            <small>Admin account</small>
          </div>

          <button
            className="logout-btn"
            onClick={logout}
          >
            Log out
          </button>

        </div>

      </aside>

      <main className="main-content">

        <header className="admin-topbar">

          <div>
            <div className="admin-topbar-title">
              Admin Workspace
            </div>

            <p>
              Manage sellers, products, orders and payouts.
            </p>
          </div>

          <span className="admin-topbar-user">
            Admin
          </span>

        </header>

        <Outlet />

      </main>

    </div>
  );
}


export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={<Login />}
        />

        <Route element={<RequireAdmin />}>
          <Route element={<AdminLayout />}>
            <Route
              path="/"
              element={
                <Navigate to="/sellers" replace />
              }
            />

            <Route
              path="/sellers"
              element={<SellerApplications />}
            />

            <Route
              path="/products"
              element={<ProductApprovals />}
            />

            <Route
              path="/orders/:orderId?"
              element={<Orders />}
            />

            <Route
              path="/returns"
              element={<Returns />}
            />

            <Route
              path="/payouts"
              element={<Payouts />}
            />

            <Route
              path="/categories"
              element={<Categories />}
            />
          </Route>
        </Route>

        <Route
          path="*"
          element={<Navigate to="/" replace />}
        />
      </Routes>
    </BrowserRouter>
  );
}
