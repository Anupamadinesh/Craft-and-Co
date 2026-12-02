
import "./Table.css";

export default function Table({ cols = [], children, empty }) {
  const hasRows = Array.isArray(children)
    ? children.length > 0
    : Boolean(children);

  return (
    <div className="table-wrapper">
      <table className="seller-table">
        <thead>
          <tr>
            {cols.map((col, index) => (
              <th key={index}>{col}</th>
            ))}
          </tr>
        </thead>

        <tbody>
          {hasRows ? (
            children
          ) : (
            <tr>
              <td colSpan={cols.length} className="table-empty">
                {empty || "No records found"}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
