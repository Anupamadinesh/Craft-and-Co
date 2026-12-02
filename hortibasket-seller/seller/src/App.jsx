
import {
  Routes,
  Route,
  Navigate
} from "react-router-dom";

import RequireAuth from "./components/RequireAuth.jsx";
import Layout from "./components/Layout.jsx";

import Login from "./pages/Login.jsx";
import Apply from "./pages/Apply.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Products from "./pages/Products.jsx";
import Inventory from "./pages/Inventory.jsx";
import Orders from "./pages/Orders.jsx";
import Returns from "./pages/Returns.jsx";
import Sales from "./pages/Sales.jsx";
import Payouts from "./pages/Payouts.jsx";
import Profile from "./pages/Profile.jsx";

const NAV = [
  ["/dashboard", "Dashboard"],
  ["/products", "My Products"],
  ["/inventory", "Inventory"],
  ["/orders", "My Orders"],
  ["/returns", "Order Returns"],
  ["/sales", "Sales"],
  ["/payouts", "Payouts"],
  ["/profile", "Profile"]
];

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route path="/apply" element={<Apply />} />

      <Route element={<RequireAuth />}>
        <Route
          element={
            <Layout nav={NAV} title="Seller" />
          }
        >
          <Route
            index
            element={
              <Navigate to="/dashboard" replace />
            }
          />

          <Route
            path="dashboard"
            element={<Dashboard />}
          />

          <Route
            path="products"
            element={<Products />}
          />

          <Route
            path="inventory"
            element={<Inventory />}
          />

          <Route
            path="orders"
            element={<Orders />}
          />

          <Route
            path="orders/:id"
            element={<Orders />}
          />

          <Route
            path="returns"
            element={<Returns />}
          />

          <Route
            path="sales"
            element={<Sales />}
          />

          <Route
            path="payouts"
            element={<Payouts />}
          />

          <Route
            path="profile"
            element={<Profile />}
          />
        </Route>
      </Route>
    </Routes>
  );
}
