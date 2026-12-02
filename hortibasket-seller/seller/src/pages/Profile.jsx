
import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import "./Profile.css";

export default function Profile() {
  const { call } = useAuth();

  const [f, setF] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({
    type: "",
    text: ""
  });

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const data = await call("/api/seller/profile");

        if (active) {
          setF({
            ...data,
            ownerName: data.ownerName ?? "",
            shopName: data.shopName ?? "",
            email: data.email ?? "",
            mobile: data.mobile ?? "",
            gstin: data.gstin ?? "",
            state: data.state ?? "",
            shipPrefixes: data.shipPrefixes ?? "",
            codPrefixes: data.codPrefixes ?? "",
            days: data.days ?? ""
          });
        }
      } catch (error) {
        if (active) {
          setMsg({
            type: "err",
            text: error.message
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadProfile();

    return () => {
      active = false;
    };
  }, [call]);

  const set = (key) => (e) => {
    setF((prev) => ({ ...prev, [key]: e.target.value }));
  };

  const save = async (e) => {
    e.preventDefault();

    setMsg({ type: "", text: "" });

    try {
      setSaving(true);

      await call("/api/seller/profile", {
        method: "PUT",
        body: {
          ownerName: f.ownerName,
          shopName: f.shopName,
          email: f.email,
          gstin: f.gstin,
          state: f.state,
          shipPrefixes: f.shipPrefixes,
          codPrefixes: f.codPrefixes,
          days: f.days
        }
      });

      setMsg({
        type: "ok",
        text: "Profile saved successfully."
      });
    } catch (error) {
      setMsg({
        type: "err",
        text: error.message
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="profile-page">
        <h1>Profile</h1>
        <p>Loading profile...</p>
      </div>
    );
  }

  if (!f) {
    return (
      <div className="profile-page">
        <h1>Profile</h1>
        <p className="err">
          {msg.text || "Unable to load profile."}
        </p>
      </div>
    );
  }

  return (
    <div className="profile-page">
      <div className="profile-heading">
        <div>
          <h1>Seller profile</h1>
          <p className="muted">Keep your shop and delivery details up to date.</p>
        </div>
        <span className={`profile-status profile-status-${f.status || "pending"}`}>
          {f.status || "Seller"}
        </span>
      </div>

      <form
        className="card form profile-form"
        onSubmit={save}
      >
        <div className="profile-section">
          <h2>Shop details</h2>
          <p className="muted">These details help customers and HortiBasket identify your store.</p>
        </div>

        <label>
          Owner name
          <input
            className="field"
            value={f.ownerName}
            onChange={set("ownerName")}
            required
          />
        </label>

        <label>
          Shop name
          <input
            className="field"
            value={f.shopName}
            onChange={set("shopName")}
            required
          />
        </label>

        <label>
          Email address
          <input
            className="field"
            type="email"
            value={f.email}
            onChange={set("email")}
          />
        </label>

        <label>
          Mobile number
          <input
            className="field"
            value={f.mobile}
            readOnly
            aria-describedby="mobile-note"
            maxLength={10}
          />
        </label>
        <p id="mobile-note" className="muted hint">
          Your login mobile number can’t be changed here.
        </p>

        <label>
          GSTIN
          <input
            className="field"
            value={f.gstin}
            onChange={set("gstin")}
            maxLength={15}
          />
        </label>

        <div className="profile-section">
          <h2>Delivery settings</h2>
          <p className="muted">Set the regions and estimated delivery time for your shop.</p>
        </div>

        <label>
          State
          <input
            className="field"
            value={f.state}
            onChange={set("state")}
          />
        </label>

        <label>
          Pincode prefixes you deliver to
          <input
            className="field"
            value={f.shipPrefixes}
            onChange={set("shipPrefixes")}
            placeholder="67,68,69"
          />
        </label>

        <p className="muted hint">
        Enter the first two digits of pincodes, separated by commas.
        </p>

        <label>
          Cash on delivery prefixes
          <input
            className="field"
            value={f.codPrefixes}
            onChange={set("codPrefixes")}
            placeholder="67,68"
          />
        </label>

        <label>
          Delivery time
          <input
            className="field"
            value={f.days}
            onChange={set("days")}
            placeholder="3-5"
          />
        </label>

        {msg.text && (
          <div className={msg.type} role="status">
            {msg.text}
          </div>
        )}

        <button
          type="submit"
          className="btn"
          disabled={saving}
        >
          {saving ? "Saving..." : "Save Profile"}
        </button>
      </form>
    </div>
  );
}
