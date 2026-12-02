
import { Link, useNavigate } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";

function AccountIcon({ type }) {
  const paths = {
    orders: (
      <>
        <path d="M3 7l9-4 9 4-9 4-9-4z" />
        <path d="M3 7v10l9 4 9-4V7" />
        <path d="M12 11v10" />
      </>
    ),
    profile: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21v-2a8 8 0 0116 0v2" />
      </>
    ),
    address: (
      <>
        <path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1116 0z" />
        <circle cx="12" cy="10" r="3" />
      </>
    ),
    wishlist: (
      <path d="M20.8 4.6a5.5 5.5 0 00-7.8 0l-1 1-1-1a5.5 5.5 0 00-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 000-7.8z" />
    ),
    cart: (
      <>
        <path d="M3 3h2l3 12h11l3-9H6" />
        <circle cx="9" cy="20" r="1" />
        <circle cx="18" cy="20" r="1" />
      </>
    ),
    reviews: (
      <path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3z" />
    ),
    support: (
      <>
        <path d="M3 14v-3a9 9 0 0118 0v3" />
        <rect x="3" y="11" width="4" height="8" rx="2" />
        <rect x="17" y="11" width="4" height="8" rx="2" />
        <path d="M19 19c0 2-3 3-7 3" />
      </>
    ),
    logout: (
      <>
        <path d="M10 17l5-5-5-5" />
        <path d="M15 12H3" />
        <path d="M13 3h7v18h-7" />
      </>
    )
  };

  return (
    <svg
      width="25"
      height="25"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[type] || paths.profile}
    </svg>
  );
}

function AccountTile({
  icon,
  title,
  description,
  to,
  count,
  comingSoon = false
}) {
  const content = (
    <>
      <div className="ac-tile-icon">
        <AccountIcon type={icon} />
      </div>

      <div className="ac-tile-content">
        <h3>{title}</h3>
        <p>{description}</p>

        {count !== undefined && (
          <span className="ac-tile-count">
            {count} {count === 1 ? "item" : "items"}
          </span>
        )}

        {comingSoon && (
          <span className="ac-coming-soon">
            Coming soon
          </span>
        )}
      </div>

      {!comingSoon && (
        <span
          className="ac-tile-arrow"
          aria-hidden="true"
        >
          →
        </span>
      )}
    </>
  );

  if (comingSoon) {
    return (
      <div className="ac-tile ac-tile-disabled">
        {content}
      </div>
    );
  }

  if (to?.startsWith("#")) {
    return (
      <a href={to} className="ac-tile">
        {content}
      </a>
    );
  }

  return (
    <Link to={to} className="ac-tile">
      {content}
    </Link>
  );
}

export default function Account() {
  const {
    customer,
    isLoggedIn,
    authLoading,
    logout,
    wish,
    cartCount
  } = useStore();

  const navigate = useNavigate();

  const signOut = () => {
    logout();
    navigate("/", { replace: true });
  };

  if (authLoading) {
    return (
      <div className="wrap ac-page">
        <div className="mo-empty" role="status">
          <div className="mo-spinner" />
          <h2>Loading your account</h2>
          <p>Please wait a moment...</p>
        </div>
      </div>
    );
  }

  if (!isLoggedIn || !customer) {
    return (
      <div className="wrap ac-page">
        <div className="mo-empty">

          <div className="ac-avatar">
            <AccountIcon type="profile" />
          </div>

          <h1>My Account</h1>

          <p>
            Sign in to manage your orders,
            wishlist and personal information.
          </p>

          <Link
            to="/login"
            state={{ from: "/account" }}
            className="btn"
          >
            Sign in
          </Link>

          <Link to="/shop" className="linkb">
            Continue shopping
          </Link>

        </div>
      </div>
    );
  }

  const name = customer.name?.trim() || "Customer";

  const firstName = name.split(/\s+/)[0];

  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase();

  return (
    <main className="wrap ac-page">

      {/* Breadcrumb */}

      <nav
        className="mo-breadcrumb"
        aria-label="Breadcrumb"
      >
        <Link to="/">Home</Link>
        <span>/</span>
        <span>My Account</span>
      </nav>

      {/* Page heading */}

      <section className="ac-heading">

        <div>
          <span className="mo-eyebrow">
            YOUR PERSONAL SPACE
          </span>

          <h1>My Account</h1>

          <p>
            Manage your purchases, personal details
            and favourite handmade products.
          </p>
        </div>

        <Link to="/shop" className="mo-back-button">
          Continue shopping →
        </Link>

      </section>

      {/* Welcome section */}

      <section className="ac-welcome">

        <div className="ac-welcome-main">

          <div className="ac-avatar">
            {initials}
          </div>

          <div className="ac-welcome-text">

            <span className="ac-welcome-label">
              WELCOME TO CRAFT&CO
            </span>

            <h2>Hello, {firstName}!</h2>

            <p>
              Discover, collect and celebrate
              beautiful handmade creations.
            </p>

          </div>

        </div>

        <div className="ac-member">
          <span className="ac-member-dot" />
          Customer account
        </div>

      </section>

      {/* Account navigation */}

      <div className="ac-layout">

        <aside className="ac-sidebar">

          <div className="ac-sidebar-heading">
            ACCOUNT MENU
          </div>

          <Link
            to="/account"
            className="ac-nav-link active"
            aria-current="page"
          >
            <AccountIcon type="profile" />
            Overview
          </Link>

          <Link
            to="/account/orders"
            className="ac-nav-link"
          >
            <AccountIcon type="orders" />
            My Orders
          </Link>

          <Link
            to="/account/returns"
            className="ac-nav-link"
          >
            <AccountIcon type="orders" />
            Order Returns
          </Link>

          <a
            href="#personal-information"
            className="ac-nav-link"
          >
            <AccountIcon type="profile" />
            Personal Information
          </a>

          <Link
            to="/wishlist"
            className="ac-nav-link"
          >
            <AccountIcon type="wishlist" />
            My Wishlist
          </Link>

          <Link
            to="/cart"
            className="ac-nav-link"
          >
            <AccountIcon type="cart" />
            Shopping Cart
          </Link>

          <div className="ac-sidebar-divider" />

          <button
            type="button"
            className="ac-nav-link ac-logout"
            onClick={signOut}
          >
            <AccountIcon type="logout" />
            Sign out
          </button>

        </aside>

        <div className="ac-main">

          {/* Dashboard tiles */}

          <section className="ac-dashboard">

            <div className="ac-section-heading">
              <h2>Account overview</h2>
              <p>Everything you need in one place.</p>
            </div>

            <div className="ac-grid">

              <AccountTile
                icon="orders"
                title="My Orders"
                description="View purchases and track shipments."
                to="/account/orders"
              />

              <AccountTile
                icon="orders"
                title="Order Returns"
                description="Track return, refund and replacement updates."
                to="/account/returns"
              />

              <AccountTile
                icon="profile"
                title="Personal Information"
                description="View your account details."
                to="#personal-information"
              />

              <AccountTile
                icon="address"
                title="Saved Addresses"
                description="Manage your delivery addresses."
                comingSoon
              />

              <AccountTile
                icon="wishlist"
                title="My Wishlist"
                description="Explore your favourite products."
                to="/wishlist"
                count={wish?.length || 0}
              />

              <AccountTile
                icon="cart"
                title="Shopping Cart"
                description="Review items in your shopping bag."
                to="/cart"
                count={cartCount || 0}
              />

              <AccountTile
                icon="reviews"
                title="My Reviews"
                description="Share feedback about your purchases."
                comingSoon
              />

              <AccountTile
                icon="support"
                title="Help & Support"
                description="Get assistance with your purchases."
                comingSoon
              />

            </div>

          </section>

          {/* Personal information */}

          <section
            className="ac-profile-panel"
            id="personal-information"
          >

            <div className="ac-section-heading">
              <h2>Personal information</h2>

              <p>
                Your registered customer account details.
              </p>
            </div>

            <div className="ac-profile-grid">

              <div className="ac-profile-field">
                <span>FULL NAME</span>
                <strong>
                  {customer.name || "Not provided"}
                </strong>
              </div>

              <div className="ac-profile-field">
                <span>EMAIL ADDRESS</span>
                <strong>
                  {customer.email || "Not provided"}
                </strong>
              </div>

              <div className="ac-profile-field">
                <span>MOBILE NUMBER</span>
                <strong>
                  {customer.mobile || "Not provided"}
                </strong>
              </div>

              <div className="ac-profile-field">
                <span>ACCOUNT TYPE</span>
                <strong>Customer</strong>
              </div>

            </div>

            <p className="ac-profile-note">
              Profile editing will be available
              in a future update.
            </p>

          </section>

          {/* Account privacy */}

          <section className="ac-privacy">

            <div>
              <h3>Account privacy</h3>

              <p>
                Remember to sign out when using
                a shared or public device.
              </p>
            </div>

            <button
              type="button"
              className="ac-signout-button"
              onClick={signOut}
            >
              <AccountIcon type="logout" />
              Sign out
            </button>

          </section>

        </div>

      </div>

    </main>
  );
}
