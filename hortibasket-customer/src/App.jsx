
import { Routes, Route } from "react-router-dom";

import Layout from "./components/Layout.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";

import Home from "./pages/Home.jsx";
import Shop from "./pages/Shop.jsx";
import Product from "./pages/Product.jsx";
import Cart from "./pages/Cart.jsx";
import Checkout from "./pages/Checkout.jsx";
import Wishlist from "./pages/Wishlist.jsx";
import Login from "./pages/Login.jsx";
import Account from "./pages/Account.jsx";
import MyOrders from "./pages/MyOrders.jsx";
import OrderDetails from "./pages/OrderDetails.jsx";
import OrderReturns from "./pages/OrderReturns.jsx";
import Placeholder from "./pages/Placeholder.jsx";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>

        {/* Public pages */}

        <Route index element={<Home />} />

        <Route path="shop" element={<Shop />} />

        <Route path="product/:id" element={<Product />} />

        <Route path="cart" element={<Cart />} />

        <Route path="wishlist" element={<Wishlist />} />

        <Route path="login" element={<Login />} />

        {/* Protected checkout */}

        <Route
          path="checkout"
          element={
            <ProtectedRoute>
              <Checkout />
            </ProtectedRoute>
          }
        />

        {/* Customer account dashboard */}

        <Route
          path="account"
          element={
            <ProtectedRoute>
              <Account />
            </ProtectedRoute>
          }
        />

        {/* Customer order history */}

        <Route
          path="account/orders"
          element={
            <ProtectedRoute>
              <MyOrders />
            </ProtectedRoute>
          }
        />

        <Route
          path="account/returns"
          element={
            <ProtectedRoute>
              <OrderReturns />
            </ProtectedRoute>
          }
        />

        {/* Individual order details and tracking */}

        <Route
          path="account/orders/:id"
          element={
            <ProtectedRoute>
              <OrderDetails />
            </ProtectedRoute>
          }
        />

        {/* Page not found */}

        <Route
          path="*"
          element={<Placeholder title="Page not found" />}
        />

      </Route>
    </Routes>
  );
}
