import { useEffect, useState } from "react";
import { useStore } from "../context/StoreContext.jsx";
import { validPin } from "../lib/shop.js";

export default function LocationModal() {
  const { pin, setPin, locOpen, setLocOpen } = useStore();
  const [val, setVal] = useState(pin);
  const [err, setErr] = useState("");

  useEffect(() => { if (locOpen) { setVal(pin); setErr(""); } }, [locOpen, pin]);
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && setLocOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setLocOpen]);

  if (!locOpen) return null;
  const save = () => (validPin(val) ? (setPin(val.trim()), setLocOpen(false)) : setErr("Enter a valid 6-digit pincode."));

  return (
    <div className="modal">
      <div className="shade" onClick={() => setLocOpen(false)} />
      <div className="box" role="dialog" aria-modal="true" aria-label="Delivery location">
        <h3 style={{ fontSize: 28 }}>Where should we deliver?</h3>
        <p className="sub">Enter your pincode to see which items reach you and whether COD is available.</p>
        <input autoFocus value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()}
          inputMode="numeric" maxLength={6} placeholder="e.g. 676319" aria-label="Pincode" />
        <div className="err">{err}</div>
        <button className="btn" onClick={save}>Check delivery</button>
        <button className="btn out" onClick={() => setLocOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}
