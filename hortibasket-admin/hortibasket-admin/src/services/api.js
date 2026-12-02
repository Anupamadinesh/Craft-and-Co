
const BASE_URL = (
  import.meta.env.VITE_API_URL ||
  "http://localhost:5001/api"
).replace(/\/$/, "");

const TOKEN_KEY = "hb_admin_token";

export function getAdminToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function saveAdminToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearAdminToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

export async function adminApi(endpoint, options = {}) {
  const token = getAdminToken();
  const isFormData = options.body instanceof FormData;

  const response = await fetch(
    `${BASE_URL}${endpoint}`,
    {
      method: options.method || "GET",
      headers: {
        ...(!isFormData ? { "Content-Type": "application/json" } : {}),
        ...(token
          ? { Authorization: `Bearer ${token}` }
          : {})
      },
      body: options.body
        ? isFormData
          ? options.body
          : JSON.stringify(options.body)
        : undefined
    }
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && token) {
      clearAdminToken();
      window.dispatchEvent(new Event("admin-auth-expired"));
    }

    const error = new Error(
      data.message || "Request failed"
    );
    error.status = response.status;
    throw error;
  }

  return data;
}
