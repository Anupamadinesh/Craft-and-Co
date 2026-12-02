
const API_BASE =
  import.meta.env.VITE_API_URL ||
  "http://localhost:5001/api";

export async function api(path, options = {}) {
  const {
    token,
    method = "GET",
    body,
    headers = {},
    ...rest
  } = options;

  const normalizedPath = path.startsWith("/api/")
    ? path.slice(4)
    : path;

  const isFormData = body instanceof FormData;

  const response = await fetch(
    `${API_BASE}${normalizedPath.startsWith("/") ? "" : "/"}${normalizedPath}`,
    {
      ...rest,
      method,
      headers: {
        ...(body !== undefined && !isFormData
          ? { "Content-Type": "application/json" }
          : {}),
        ...(token
          ? { Authorization: `Bearer ${token}` }
          : {}),
        ...headers
      },
      ...(body !== undefined
        ? {
            body: isFormData
              ? body
              : JSON.stringify(body)
          }
        : {})
    }
  );

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(
      data?.message ||
      data?.error ||
      `Request failed (${response.status})`
    );

    error.status = response.status;
    throw error;
  }

  return data;
}
