import { useState } from "react";
import { Link } from "react-router-dom";
import Icon from "./Icon.jsx";

const COLUMNS = {
  Shop: [["Handmade crafts", "/shop?cat=crafts"], ["Wooden toys", "/shop?cat=wooden"], ["Soft toys", "/shop?cat=soft"], ["Home decor", "/shop?cat=decor"], ["Art & wall decor", "/shop?cat=art"], ["Gifts", "/shop?cat=gifts"]],
  Help: [["Shipping & returns", "/"], ["FAQs", "/"], ["Contact us", "/"]],
  Company: [["About us", "/"], ["Our makers", "/"], ["Sell on Craft&Co", "/"], ["Privacy policy", "/"], ["Terms & conditions", "/"]],
};

export default function Footer() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [openCol, setOpenCol] = useState(null); // which column is open on mobile

  const subscribe = () => {
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
    if (!valid) return setMsg({ type: "bad", text: "Enter a valid email address, like name@example.com." });
    setMsg({ type: "ok", text: "Thanks for subscribing." }); // Backend call comes later
    setEmail("");
  };

  return (
    <footer className="footer">
      <div className="wrap">
        <div className="fnews">
          <div><h3>Join our maker community</h3><p>New handmade arrivals and festive offers, once a week.</p></div>
          <div>
            <div className="nlrow">
              <input value={email} onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && subscribe()} type="email"
                placeholder="Your email address" aria-label="Email address" />
              <button className="btn" onClick={subscribe}>Subscribe</button>
            </div>
            <div className={`nlmsg ${msg.type}`} role="status">{msg.text}</div>
          </div>
        </div>

        <div className="cols">
          <div className="fcol brand">
            <h3>Craft&amp;Co</h3>
            <p>A marketplace for handmade crafts, toys and decor, and the people who make them.</p>
            <div className="soc">
              <a href="#" aria-label="Instagram"><Icon name="insta" /></a>
              <a href="#" aria-label="Facebook"><Icon name="fb" /></a>
              <a href="#" aria-label="YouTube"><Icon name="yt" /></a>
              <a href="#" aria-label="Email us"><Icon name="mail" /></a>
            </div>
          </div>
          {Object.entries(COLUMNS).map(([title, links]) => (
            <div key={title} className={`fcol ${openCol === title ? "open" : ""}`}>
              <button className="fh" aria-expanded={openCol === title}
                onClick={() => setOpenCol(openCol === title ? null : title)}>
                {title}<Icon name="chev" />
              </button>
              <ul>{links.map(([label, to]) => <li key={label}><Link to={to}>{label}</Link></li>)}</ul>
            </div>
          ))}
        </div>

        <div className="fbot">
          <span>© 2026 Craft&amp;Co. All rights reserved.</span>
          <span className="chips"><span>UPI</span><span>Cards</span><span>Netbanking</span><span>Cash on delivery</span></span>
          <button className="icon-btn top" aria-label="Back to top" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}><Icon name="up" /></button>
        </div>
      </div>
    </footer>
  );
}
