
import { useState } from "react";
import {
  Link,
  useLocation,
  useNavigate
} from "react-router-dom";

import {
  saveCustomerAuth
} from "../services/customerAuth.js";

const API_URL = (
  import.meta.env.VITE_CUSTOMER_API_URL ||
  "http://localhost:5000"
).replace(/\/+$/, "");

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState("login");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [f, setF] = useState({
    name: "",
    email: "",
    mobile: "",
    password: ""
  });

  const [msg, setMsg] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const isSignup = mode === "signup";

  const set = (k) => (e) => {
    setF((prev) => ({
      ...prev,
      [k]: e.target.value
    }));

    setMsg("");
  };

  const submit = async (e) => {
    e.preventDefault();

    if (loading) return;

    setMsg("");
    setSuccess("");

    const name = f.name.trim();
    const email = f.email.trim().toLowerCase();
    const mobile = f.mobile.trim();

    // Validate customer name
    if (isSignup && name.length < 2) {
      return setMsg("Enter your full name.");
    }

    // Validate email
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return setMsg("Enter a valid email address.");
    }

    // Validate mobile number
    if (isSignup && !/^[6-9]\d{9}$/.test(mobile)) {
      return setMsg(
        "Enter a valid 10-digit mobile number."
      );
    }

    // Validate password
    if (f.password.length < 6) {
      return setMsg(
        "Password must contain at least 6 characters."
      );
    }

    setLoading(true);

    try {
      const endpoint = isSignup
        ? "/api/auth/register"
        : "/api/auth/login";

      const body = isSignup
        ? {
            name,
            email,
            mobile,
            password: f.password
          }
        : {
            email,
            password: f.password,
            rememberMe
          };

      const response = await fetch(
        `${API_URL}${endpoint}`,
        {
          method: "POST",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(body)
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          data?.message ||
          data?.error ||
          "Something went wrong. Please try again."
        );
      }

      // Successful registration
      if (isSignup) {
        setMode("login");
        setShowPassword(false);
        setRememberMe(false);

        setF({
          name: "",
          email,
          mobile: "",
          password: ""
        });

        setSuccess(
          "Account created successfully. Please sign in."
        );

        return;
      }

      // Successful login
      if (
        typeof data?.token !== "string" ||
        !data.token.trim() ||
        !data.customer?.id
      ) {
        throw new Error("Invalid login response.");
      }

      // Centralised authentication storage
      saveCustomerAuth(data.token, rememberMe);

      // Clear sensitive form data
      setF({
        name: "",
        email: "",
        mobile: "",
        password: ""
      });

      setShowPassword(false);

      // Return to the originally requested page
      const requestedPath = location.state?.from;

      const allowedPaths = [
        "/checkout",
        "/account",
        "/account/orders",
        "/account/profile",
        "/account/addresses"
      ];

      const destination =
        typeof requestedPath === "string" &&
        allowedPaths.includes(requestedPath)
          ? requestedPath
          : "/";

      navigate(destination, { replace: true });

    } catch (error) {
      setMsg(
        error instanceof TypeError
          ? "Unable to connect to the server. Please try again."
          : error.message ||
            "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const switchMode = () => {
    if (loading) return;

    setMode((prev) =>
      prev === "login" ? "signup" : "login"
    );

    setMsg("");
    setSuccess("");
    setShowPassword(false);
    setRememberMe(false);

    setF((prev) => ({
      ...prev,
      password: ""
    }));
  };

  return (
    <main className="wrap auth-page">
      <div className="auth-shell">

        {/* Brand information panel */}
        <aside className="auth-brand">
          <Link to="/" className="auth-brand-logo">
            Craft&amp;Co
          </Link>

          <span className="auth-eyebrow">
            HANDMADE. THOUGHTFULLY CURATED.
          </span>

          <h2>
            Beautiful things,
            <br />
            made by hand.
          </h2>

          <p>
            Discover unique creations from independent
            artisans and bring something meaningful
            into your everyday life.
          </p>

          <div className="auth-benefits">
            <div>
              <span aria-hidden="true">✓</span>
              Discover independent artisans
            </div>

            <div>
              <span aria-hidden="true">✓</span>
              Save your favourite products
            </div>

            <div>
              <span aria-hidden="true">✓</span>
              Shop and manage your orders
            </div>
          </div>

          <div className="auth-brand-bottom">
            Crafted with care. Chosen by you.
          </div>
        </aside>

        {/* Login and registration panel */}
        <section
          className="auth-panel"
          aria-labelledby="auth-title"
        >
          <div className="auth-tabs">
            <button
              type="button"
              className={!isSignup ? "active" : ""}
              aria-pressed={!isSignup}
              onClick={() => {
                if (isSignup) switchMode();
              }}
              disabled={loading}
            >
              Sign in
            </button>

            <button
              type="button"
              className={isSignup ? "active" : ""}
              aria-pressed={isSignup}
              onClick={() => {
                if (!isSignup) switchMode();
              }}
              disabled={loading}
            >
              Create account
            </button>
          </div>

          <div className="auth-heading">
            <h1 id="auth-title">
              {isSignup
                ? "Join Craft&Co"
                : "Welcome back"}
            </h1>

            <p>
              {isSignup
                ? "Create an account to start your handmade shopping journey."
                : "Sign in to access your personal account."}
            </p>
          </div>

          <form
            className="form auth-form"
            onSubmit={submit}
            noValidate
          >
            {isSignup && (
              <label>
                Full name

                <input
                  className="field"
                  type="text"
                  placeholder="Enter your full name"
                  value={f.name}
                  onChange={set("name")}
                  autoComplete="name"
                  disabled={loading}
                  required
                />
              </label>
            )}

            <label>
              Email address

              <input
                className="field"
                type="email"
                placeholder="Enter your email"
                value={f.email}
                onChange={set("email")}
                autoComplete="email"
                disabled={loading}
                required
              />
            </label>

            {isSignup && (
              <label>
                Mobile number

                <input
                  className="field"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="Enter 10-digit mobile number"
                  value={f.mobile}
                  onChange={set("mobile")}
                  autoComplete="tel-national"
                  disabled={loading}
                  required
                />
              </label>
            )}

            <label>
              Password

              <div className="auth-password">
                <input
                  className="field"
                  type={showPassword ? "text" : "password"}
                  placeholder={
                    isSignup
                      ? "Create a password"
                      : "Enter your password"
                  }
                  value={f.password}
                  onChange={set("password")}
                  autoComplete={
                    isSignup
                      ? "new-password"
                      : "current-password"
                  }
                  disabled={loading}
                  minLength={6}
                  required
                />

                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() =>
                    setShowPassword((prev) => !prev)
                  }
                  aria-label={
                    showPassword
                      ? "Hide password"
                      : "Show password"
                  }
                  disabled={loading}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </label>

            {isSignup && (
              <p className="auth-hint">
                Use at least 6 characters. A longer,
                unique password is recommended.
              </p>
            )}

            {!isSignup && (
              <div className="auth-options">
                <label className="auth-remember">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) =>
                      setRememberMe(e.target.checked)
                    }
                    disabled={loading}
                  />

                  Remember me
                </label>

                <span className="auth-hint">
                  Personal devices only
                </span>
              </div>
            )}

            {msg && (
              <div
                className="auth-alert auth-error"
                role="alert"
              >
                {msg}
              </div>
            )}

            {success && (
              <div
                className="auth-alert auth-success"
                role="status"
              >
                {success}
              </div>
            )}

            <button
              className="btn auth-submit"
              type="submit"
              disabled={loading}
              aria-busy={loading}
            >
              {loading
                ? isSignup
                  ? "Creating account..."
                  : "Signing in..."
                : isSignup
                  ? "Create my account"
                  : "Sign in"}
            </button>
          </form>

          <p className="auth-switch">
            {isSignup
              ? "Already have an account? "
              : "New to Craft&Co? "}

            <button
              className="linkb"
              type="button"
              onClick={switchMode}
              disabled={loading}
            >
              {isSignup
                ? "Sign in"
                : "Create an account"}
            </button>
          </p>

          <div className="auth-divider">
            <span>or</span>
          </div>

          <Link
            to="/shop"
            className="btn out auth-guest"
          >
            Continue shopping as guest
          </Link>

          <p className="auth-footer-note">
            Your personal account details are available
            only after signing in.
          </p>
        </section>
      </div>
    </main>
  );
}
