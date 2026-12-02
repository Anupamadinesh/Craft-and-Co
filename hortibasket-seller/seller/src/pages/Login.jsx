
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import "./Login.css";

export default function Login() {
  const { sendOtp, verifyOtp } = useAuth();
  const navigate = useNavigate();

  const [mobile, setMobile] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [devOtp, setDevOtp] = useState("");

  const sendOTP = async () => {
    if (mobile.length !== 10) {
      setMessage("Please enter a valid 10-digit mobile number");
      return;
    }

    try {
      setLoading(true);
      setMessage("");
      setDevOtp("");

      const data = await sendOtp(mobile);

      setOtpSent(true);
      setDevOtp(data.devOtp || "");
      setMessage(data.message || "OTP generated successfully.");
    } catch (error) {
      setMessage(
        error.status === 404
          ? "Seller account not found. Register your shop to apply for a seller account."
          : error.message
      );
    } finally {
      setLoading(false);
    }
  };

  const verifyOTP = async () => {
    if (otp.length !== 6) {
      setMessage("Please enter a valid 6-digit OTP");
      return;
    }

    try {
      setLoading(true);
      setMessage("");

      await verifyOtp(mobile, otp);

      setMessage("Login successful!");

      navigate("/");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <h1>HortiBasket</h1>
        <p className="subtitle">Seller Portal</p>

        {!otpSent ? (
          <>
            <h2>Welcome Back!</h2>
            <p>Login to manage your handmade store.</p>

            <label>Mobile Number</label>

            <input
              type="tel"
              placeholder="Enter 10-digit mobile number"
              value={mobile}
              maxLength={10}
              onChange={(e) =>
                setMobile(e.target.value.replace(/\D/g, ""))
              }
            />

            <button onClick={sendOTP} disabled={loading}>
              {loading ? "Sending..." : "Send OTP"}
            </button>
          </>
        ) : (
          <>
            <h2>Verify OTP</h2>
            <p>Enter the OTP sent to +91 {mobile}</p>

            {devOtp && (
              <p>
                Development OTP: <strong>{devOtp}</strong>
              </p>
            )}

            <label>Enter OTP</label>

            <input
              type="text"
              placeholder="Enter 6-digit OTP"
              value={otp}
              maxLength={6}
              onChange={(e) =>
                setOtp(e.target.value.replace(/\D/g, ""))
              }
            />

            <button onClick={verifyOTP} disabled={loading}>
              {loading ? "Verifying..." : "Verify OTP"}
            </button>

            <button
              className="back-button"
              disabled={loading}
              onClick={() => {
                setOtpSent(false);
                setOtp("");
                setMessage("");
                setDevOtp("");
              }}
            >
              Change Mobile Number
            </button>
          </>
        )}

        {message && <p>{message}</p>}

        <p className="note">
          New to HortiBasket?{" "}
          <Link to="/apply">Register your shop</Link>
          <br />
          Seller accounts need admin approval before login.
        </p>
      </div>
    </div>
  );
}
