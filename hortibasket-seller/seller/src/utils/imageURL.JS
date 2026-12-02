
const API_URL =
  import.meta.env.VITE_API_URL ||
  "http://localhost:5001/api";

const BACKEND_URL = API_URL
  .replace(/\/api\/?$/, "")
  .replace(/\/$/, "");

export function getImageUrl(imagePath) {
  if (!imagePath) return "";

  if (/^https?:\/\//i.test(imagePath)) {
    return imagePath;
  }

  return `${BACKEND_URL}/${String(imagePath).replace(/^\/+/, "")}`;
}
