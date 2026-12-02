
import api from "./api";

// Get all seller products
export const getProducts = async () => {
  const response = await api.get("/seller/products");
  return response.data;
};

// Add a new product
export const addProduct = async (productData) => {
  const response = await api.post("/seller/products", productData);
  return response.data;
};

// Update product details
export const updateProduct = async (productId, productData) => {
  const response = await api.put(
    `/seller/products/${productId}`,
    productData
  );
  return response.data;
};

// Delete a product
export const deleteProduct = async (productId) => {
  const response = await api.delete(`/seller/products/${productId}`);
  return response.data;
};
