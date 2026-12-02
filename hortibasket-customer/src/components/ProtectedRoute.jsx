
import {
  Navigate,
  useLocation
} from "react-router-dom";

import { useStore } from "../context/StoreContext.jsx";

export default function ProtectedRoute({ children }) {
  const location = useLocation();

  const {
    isLoggedIn,
    authLoading,
    accountSyncError,
    logout
  } = useStore();

  if (authLoading) {
    return (
      <div
        className="wrap"
        style={{
          padding: "70px 20px",
          textAlign: "center"
        }}
        role="status"
      >
        <h2>Verifying your account</h2>

        <p className="sub">
          Please wait a moment...
        </p>
      </div>
    );
  }

  if (!isLoggedIn && accountSyncError) {
    return (
      <div
        className="wrap"
        style={{
          padding: "70px 20px",
          textAlign: "center"
        }}
      >
        <h2>Unable to verify your account</h2>

        <p className="err" role="alert">
          {accountSyncError}
        </p>

        <button
          className="btn"
          onClick={() => window.location.reload()}
        >
          Try again
        </button>

        <button
          className="btn out"
          onClick={logout}
        >
          Sign out
        </button>
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <Navigate
        to="/login"
        state={{ from: location.pathname }}
        replace
      />
    );
  }

  return children;
}
