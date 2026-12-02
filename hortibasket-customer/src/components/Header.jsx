
import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  useNavigate,
  useLocation
} from "react-router-dom";

import Icon from "./Icon.jsx";
import { useStore } from "../context/StoreContext.jsx";

function MenuIcon({ name }) {
  const paths = {
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21v-2a8 8 0 0116 0v2" />
      </>
    ),

    orders: (
      <>
        <path d="M3 7l9-4 9 4-9 4-9-4z" />
        <path d="M3 7v10l9 4 9-4V7" />
        <path d="M12 11v10" />
      </>
    ),

    logout: (
      <>
        <path d="M10 17l5-5-5-5" />
        <path d="M15 12H3" />
        <path d="M13 3h7v18h-7" />
      </>
    ),

    chevron: (
      <path d="M6 9l6 6 6-6" />
    )
  };

  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.user}
    </svg>
  );
}

export default function Header({ onMenu }) {
  const [query, setQuery] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);

  const accountRef = useRef(null);
  const accountButtonRef = useRef(null);

  const navigate = useNavigate();
  const location = useLocation();

  const {
    wishlistProducts,
    cartCount,
    pin,
    setLocOpen,
    customer,
    customerToken,
    isLoggedIn,
    authLoading,
    logout
  } = useStore();

  const signedIn = Boolean(
    isLoggedIn && customer && customerToken
  );

  const firstName = signedIn
    ? customer.name?.trim().split(/\s+/)[0] || "Customer"
    : "";

  const initials = signedIn
    ? (customer.name || "Customer")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word.charAt(0))
        .join("")
        .toUpperCase()
    : "";

  // Close dropdown when navigating to another page.

  useEffect(() => {
    setAccountOpen(false);
  }, [
    location.pathname,
    location.search,
    customerToken,
    signedIn
  ]);

  // Close dropdown when clicking outside.

  useEffect(() => {
    if (!accountOpen) return;

    const handleOutside = (event) => {
      if (
        accountRef.current &&
        !accountRef.current.contains(event.target)
      ) {
        setAccountOpen(false);
      }
    };

    const handleKeyboard = (event) => {
      if (event.key === "Escape") {
        setAccountOpen(false);
        accountButtonRef.current?.focus();
      }
    };

    document.addEventListener(
      "pointerdown",
      handleOutside
    );

    document.addEventListener(
      "keydown",
      handleKeyboard
    );

    return () => {
      document.removeEventListener(
        "pointerdown",
        handleOutside
      );

      document.removeEventListener(
        "keydown",
        handleKeyboard
      );
    };
  }, [accountOpen]);

  // Product search.

  const handleSearch = (event) => {
    event.preventDefault();

    setAccountOpen(false);

    navigate(
      `/shop?q=${encodeURIComponent(query.trim())}`
    );
  };

  // Customer logout.

  const handleLogout = () => {
    setAccountOpen(false);

    logout();

    navigate("/", {
      replace: true
    });
  };

  const closeAccount = () => {
    setAccountOpen(false);
  };

  return (
    <header className="header">

      {/* Main navigation */}

      <div className="wrap nav">

        <button
          type="button"
          className="icon-btn"
          onClick={onMenu}
          aria-label="Open menu"
        >
          <Icon name="menu" />
        </button>

        <Link to="/" className="logo">
          Craft&amp;Co
        </Link>

        <nav
          className="links"
          aria-label="Main"
        >
          <NavLink to="/" end>
            Home
          </NavLink>

          <NavLink to="/shop">
            Shop
          </NavLink>

          <NavLink to="/shop?cat=decor">
            Decor
          </NavLink>

          <NavLink to="/shop?cat=wooden">
            Toys
          </NavLink>
        </nav>

        <div className="spacer" />

        {/* Wishlist */}

        <Link
          className="icon-btn"
          to="/wishlist"
          aria-label={`Wishlist, ${wishlistProducts?.length || 0} items`}
        >
          <Icon name="heart" />

         {wishlistProducts?.length > 0 && (
  <span className="count">
    {	wishlistProducts.length}
  </span>
)}
        </Link>

        {/* Shopping cart */}

        <Link
          className="icon-btn"
          to="/cart"
          aria-label={`Cart, ${cartCount || 0} items`}
        >
          <Icon name="cart" />

         {cartCount > 0 && (
  <span className="count">
    {cartCount}
  </span>
)}
        </Link>

        {/* Customer account dropdown */}

        <div
          className="hd-account"
          ref={accountRef}
        >

          <button
            type="button"
            ref={accountButtonRef}
            className={[
              "hd-account-trigger",
              accountOpen ? "active" : ""
            ].filter(Boolean).join(" ")}
            aria-label="Customer account"
            aria-expanded={accountOpen}
            aria-controls="customer-account-dropdown"
            onClick={() =>
              setAccountOpen((previous) => !previous)
            }
          >

            <Icon name="user" />

            <span className="hd-account-label">
              {authLoading
                ? "Account"
                : signedIn
                ? firstName
                : "Sign in"}
            </span>

            <span className="hd-chevron">
              <MenuIcon name="chevron" />
            </span>

          </button>

          {accountOpen && (
            <div
              id="customer-account-dropdown"
              className="hd-dropdown"
              aria-label="Customer account options"
            >

              {authLoading ? (

                <div
                  className="hd-dropdown-intro"
                  role="status"
                >
                  <strong>Verifying account</strong>
                  <p>Please wait a moment...</p>
                </div>

              ) : signedIn ? (

                <>

                  {/* Signed-in customer */}

                  <div className="hd-profile">

                    <div className="hd-avatar">
                      {initials}
                    </div>

                    <div className="hd-profile-info">

                      <strong>
                        Hello, {firstName}
                      </strong>

                      <span>
                        Customer account
                      </span>

                    </div>

                  </div>

                  <div className="hd-divider" />

                  <div className="hd-menu-items">

                    <Link
                      to="/account"
                      className="hd-menu-link"
                      onClick={closeAccount}
                    >
                      <MenuIcon name="user" />
                      My Account
                    </Link>

                    <Link
                      to="/account/orders"
                      className="hd-menu-link"
                      onClick={closeAccount}
                    >
                      <MenuIcon name="orders" />
                      My Orders
                    </Link>

                    <Link
                      to="/account/returns"
                      className="hd-menu-link"
                      onClick={closeAccount}
                    >
                      <MenuIcon name="orders" />
                      Order Returns
                    </Link>

                    <Link
                      to="/wishlist"
                      className="hd-menu-link"
                      onClick={closeAccount}
                    >
                      <Icon name="heart" />
                      My Wishlist

                      <span className="hd-menu-count">
                        {wishlistProducts?.length|| 0}
                      </span>
                    </Link>

                    <Link
                      to="/cart"
                      className="hd-menu-link"
                      onClick={closeAccount}
                    >
                      <Icon name="cart" />
                      Shopping Cart

                     {cartCount > 0 && (
  <span className="hd-menu-count">
    {cartCount}
  </span>
)}
                    </Link>

                  </div>

                  <div className="hd-divider" />

                  <button
                    type="button"
                    className="hd-menu-link hd-signout"
                    onClick={handleLogout}
                  >
                    <MenuIcon name="logout" />
                    Sign out
                  </button>

                </>

              ) : (

                <>

                  {/* Guest visitor */}

                  <div className="hd-dropdown-intro">

                    <span className="hd-eyebrow">
                      YOUR PERSONAL SPACE
                    </span>

                    <strong>
                      Welcome to Craft&Co
                    </strong>

                    <p>
                      Sign in to manage your orders
                      and favourite handmade products.
                    </p>

                    <Link
                      to="/login"
                      state={{ from: "/account" }}
                      className="hd-login-button"
                      onClick={closeAccount}
                    >
                      Sign in / Register
                    </Link>

                  </div>

                  <div className="hd-divider" />

                  <div className="hd-menu-items">

                    <Link
                      to="/wishlist"
                      className="hd-menu-link"
                      onClick={closeAccount}
                    >
                      <Icon name="heart" />
                      Wishlist
                    </Link>

                    <Link
                      to="/cart"
                      className="hd-menu-link"
                      onClick={closeAccount}
                    >
                      <Icon name="cart" />
                      Shopping Cart
                    </Link>

                  </div>

                </>

              )}

            </div>
          )}

        </div>

      </div>

      {/* Delivery location and search bar */}

      <div className="wrap sbar">

        <button
          type="button"
          className="loc"
          onClick={() => setLocOpen(true)}
        >
          <Icon name="pin" />

          Deliver to{" "}

          <b>
            {pin || "select location"}
          </b>
        </button>

        <form
          className="search"
          onSubmit={handleSearch}
        >

          <input
            value={query}
            onChange={(event) =>
              setQuery(event.target.value)
            }
            placeholder="Search crafts, toys and home decor…"
            aria-label="Search products"
          />

          <button
            type="submit"
            aria-label="Search"
          >
            <Icon name="search" />
          </button>

        </form>

      </div>

    </header>
  );
}
