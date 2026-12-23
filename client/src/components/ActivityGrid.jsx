import HorizontalScroll from "./HorizontalScroll";

function shortDay(date) {
  const value = new Date(`${date}T00:00:00`);
  return value.toLocaleDateString(undefined, { month: "numeric", day: "numeric" });
}

export default function ActivityGrid({ grid, dates, onToggle, readOnly = false, pending = {} }) {
  if (!grid.length) {
    return <p className="muted">Add an activity to start tracking daily attendance.</p>;
  }

  return (
    <HorizontalScroll className="grid-wrap" label="activity attendance" startAtEnd>
      <table className="habit-grid">
        <thead>
          <tr>
            <th className="activity-name">Activity</th>
            {dates.map((date) => (
              <th key={date}>{shortDay(date)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.map((row) => (
            <tr key={row.id}>
              <td className="activity-name">
                {row.name}
                {row.points ? <span className="muted"> · {row.points}p</span> : null}
              </td>
              {row.days.map((day) => {
                const busy = Boolean(pending[`${row.id}:${day.date}`]);
                return (
                  <td key={day.date}>
                    {readOnly ? (
                      <span
                        className={`mark ${day.marked ? "on" : ""} readonly`}
                        title={`${row.name} on ${day.date}: ${day.marked ? "attended" : "not attended"}`}
                        aria-label={`${row.name} on ${day.date}: ${day.marked ? "attended" : "not attended"}`}
                      >
                        {day.marked ? "✓" : ""}
                      </span>
                    ) : (
                      <button
                        className={`mark ${day.marked ? "on" : ""} ${busy ? "busy" : ""}`}
                        title={`${row.name} on ${day.date}`}
                        aria-busy={busy}
                        disabled={busy}
                        onClick={(event) => onToggle(row.id, day.date, event, day.marked)}
                      >
                        {busy ? <span className="spinner" aria-hidden="true" /> : day.marked ? "✓" : ""}
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </HorizontalScroll>
  );
}
