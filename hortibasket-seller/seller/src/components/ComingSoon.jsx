
import "./ComingSoon.css";

export default function ComingSoon({ title, note }) {
  return (
    <div className="coming-soon">
      <h1>{title}</h1>
      <p>{note || "This feature is under development."}</p>
    </div>
  );
}
