
const TOKEN_KEY = "customerToken";
const AUTH_EVENT = "customer-auth-changed";

// Retrieve the current customer token
export function getCustomerToken() {
  return (
    sessionStorage.getItem(TOKEN_KEY) ||
    localStorage.getItem(TOKEN_KEY) ||
    null
  );
}

// Save authentication after successful login
export function saveCustomerAuth(token, rememberMe = false) {
  if (typeof token !== "string" || !token.trim()) {
    throw new Error("Invalid customer token");
  }

  // Remove previous authentication data
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);

  sessionStorage.removeItem("customer");
  localStorage.removeItem("customer");

  const storage = rememberMe
    ? localStorage
    : sessionStorage;

  storage.setItem(TOKEN_KEY, token);

  window.dispatchEvent(new Event(AUTH_EVENT));
}

// Clear authentication on logout
export function clearCustomerAuth() {
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);

  sessionStorage.removeItem("customer");
  localStorage.removeItem("customer");

  window.dispatchEvent(new Event(AUTH_EVENT));
}

// Listen for authentication changes
export function subscribeCustomerAuth(callback) {
  const handleStorage = (event) => {
    if (event.key === TOKEN_KEY || event.key === null) {
      callback();
    }
  };

  window.addEventListener(AUTH_EVENT, callback);
  window.addEventListener("storage", handleStorage);

  return () => {
    window.removeEventListener(AUTH_EVENT, callback);
    window.removeEventListener("storage", handleStorage);
  };
}
