
import api from "./api";

// Seller applies for an account
export const applySeller = async (sellerData) => {
  const response = await api.post("/auth/seller/apply", sellerData);
  return response.data;
};

// Send OTP to approved seller
export const sendSellerOTP = async (mobile) => {
  const response = await api.post("/auth/seller/send-otp", {
    mobile,
  });
  return response.data;
};

// Verify OTP and login
export const verifySellerOTP = async (mobile, otp) => {
  const response = await api.post("/auth/seller/verify-otp", {
    mobile,
    otp,
  });

  if (response.data.token) {
    localStorage.setItem("sellerToken", response.data.token);
  }

  return response.data;
};

// Seller logout
export const logoutSeller = () => {
  localStorage.removeItem("sellerToken");
};
