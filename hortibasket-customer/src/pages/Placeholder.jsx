export default function Placeholder({ title, day }) {
  return (
    <div className="wrap" style={{ padding: "80px 20px", textAlign: "center" }}>
      <h1>{title}</h1>
      {day && <p style={{ color: "var(--mut)" }}>We build this page on {day}.</p>}
    </div>
  );
}
