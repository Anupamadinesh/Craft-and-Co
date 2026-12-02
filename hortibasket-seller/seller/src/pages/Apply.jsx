
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import "./Apply.css";

const initialForm = {
  name: "",
  email: "",
  phone: "",
  shopName: ""
};

export default function Apply() {
  const [f, setF] = useState(initialForm);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  // Handle input changes
  const handleChange = (e) => {
    const { name, value } = e.target;

    setF((prev) => ({
      ...prev,
      [name]:
        name === "phone"
          ? value.replace(/\D/g, "").slice(0, 10)
          : value
    }));
  };

  // Submit seller application
  const handleSubmit = async (e) => {
    e.preventDefault();

    setMessage("");
    setSuccess(false);

    if (!f.name.trim()) {
      setMessage("Please enter your name");
      return;
    }

    if (!f.shopName.trim()) {
      setMessage("Please enter your shop name");
      return;
    }

    if (!/^\d{10}$/.test(f.phone)) {
      setMessage("Enter a valid 10-digit mobile number");
      return;
    }

    if (
      f.email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())
    ) {
      setMessage("Please enter a valid email address");
      return;
    }

    try {
      setLoading(true);

      const data = await api("/auth/seller/apply", {
        method: "POST",
        body: {
          ownerName: f.name.trim(),
          shopName: f.shopName.trim(),
          mobile: f.phone.trim(),
          email: f.email.trim()
        }
      });

      setSuccess(true);
      setMessage(
        data.message ||
        "Application submitted successfully! Please wait for admin approval."
      );

      setF(initialForm);
    } catch (error) {
      setSuccess(false);
      setMessage(
        error.message || "Unable to submit application"
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="apply-page">
      <div className="apply-card">
        <h1>HortiBasket</h1>

        <h2>Seller Registration</h2>

        <p>
          Register your shop to become a HortiBasket seller.
        </p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="seller-name">
            Owner Name
          </label>

          <input
            id="seller-name"
            type="text"
            name="name"
            placeholder="Enter your full name"
            value={f.name}
            onChange={handleChange}
            required
          />

          <label htmlFor="seller-shop">
            Shop Name
          </label>

          <input
            id="seller-shop"
            type="text"
            name="shopName"
            placeholder="Enter shop name"
            value={f.shopName}
            onChange={handleChange}
            required
          />

          <label htmlFor="seller-mobile">
            Mobile Number
          </label>

          <input
            id="seller-mobile"
            type="tel"
            name="phone"
            placeholder="Enter 10-digit mobile number"
            value={f.phone}
            onChange={handleChange}
            maxLength={10}
            required
          />

          <label htmlFor="seller-email">
            Email Address
          </label>

          <input
            id="seller-email"
            type="email"
            name="email"
            placeholder="Enter email address"
            value={f.email}
            onChange={handleChange}
          />

          <button type="submit" disabled={loading}>
            {loading
              ? "Submitting..."
              : "Submit Application"}
          </button>
        </form>

        {message && (
          <p
            role="status"
            style={{
              color: success ? "green" : "red",
              marginTop: "15px"
            }}
          >
            {message}
          </p>
        )}

        <p>
          Already registered?{" "}
          <Link to="/login">
            Seller Login
          </Link>
        </p>

        <p>
          Your account must be approved by an admin
          before you can log in.
        </p>
      </div>
    </div>
  );
}
