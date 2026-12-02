
import api from "./api";
import { api as sellerApi } from "../lib/api.js";

// Get all orders for the logged-in seller
export const getOrders = async () => {
  const response = await api.get("/seller/orders");
  return response.data;
};

// Get a single order
export const getOrderById = async (orderId) => {
  const response = await api.get(`/seller/orders/${orderId}`);
  return response.data;
};

// Update order status
export const updateOrderStatus = async (orderId, status) => {
  const response = await api.patch(
    `/seller/orders/${orderId}/status`,
    { status }
  );
  return response.data;
};

export const getReturnRequests = async () => {
  return sellerApi("/seller/returns", {
    token: localStorage.getItem("hb_seller_token")
  });
};

export const reviewReturnRequest = async (returnId, decision, note) => {
  return sellerApi(`/seller/returns/${encodeURIComponent(returnId)}/review`, {
    method: "PATCH",
    token: localStorage.getItem("hb_seller_token"),
    body: { decision, note }
  });
};

export const updateReturnProgress = async (returnId, progress) => {
  return sellerApi(`/seller/returns/${encodeURIComponent(returnId)}/progress`, {
    method: "PATCH",
    token: localStorage.getItem("hb_seller_token"),
    body: progress
  });
};
