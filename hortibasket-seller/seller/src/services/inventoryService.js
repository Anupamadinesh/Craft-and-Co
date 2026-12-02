
import api from "./api";

// Get seller inventory
export const getInventory = async () => {
  const response = await api.get("/seller/inventory");
  return response.data;
};

// Update product stock
export const updateStock = async (productId, quantity) => {
  const response = await api.patch(
    `/seller/inventory/${productId}`,
    { quantity }
  );
  return response.data;
};

// Get low-stock products
export const getLowStockProducts = async () => {
  const response = await api.get("/seller/inventory/low-stock");
  return response.data;
};
