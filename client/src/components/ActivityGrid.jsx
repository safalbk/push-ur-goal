import HorizontalScroll from "./HorizontalScroll";

function shortDay(date) {
  const [, month, day] = String(date).slice(0, 10).split("-");
  if (!month || !day) return date;
  return `${day}/${month}`;
}

function dayMeta(date) {
  const value = new Date(`${date}T00:00:00`);
  const weekday = value.toLocaleDateString("en-GB", { weekday: "short" });
  const day = value.getDay();
  return {
    label: shortDay(date),
    weekday,
    weekend: day === 0 || day === 6,
  };
}

export default function ActivityGrid({
  grid,
  dates,
  today,
  onToggle,
  readOnly = false,
  pending = {},
}) {
  if (!grid.length) {
    return <p className="muted">Add an activity to start tracking daily attendance.</p>;
  }

  return (
    <div className="habit-board">
      <HorizontalScroll className="grid-wrap" label="activity attendance" startAtEnd>
        <table className="habit-grid">
          <thead>
            <tr>
              <th className="activity-name">Activity</th>
              {dates.map((date) => {
                const meta = dayMeta(date);
                return (
                  <th
                    key={date}
                    className={`${meta.weekend ? "weekend" : ""} ${date === today ? "today" : ""}`.trim()}
                  >
                    <span className="habit-date">{meta.label}</span>
                    <span className="habit-weekday">{meta.weekday}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {grid.map((row) => {
              const attended = row.days.filter((day) => day.marked).length;
              return (
                <tr key={row.id}>
                  <td className="activity-name">
                    <span className="habit-activity">
                      <strong>{row.name}</strong>
                      <span className="habit-activity-meta">
                        {row.points ? <span className="habit-points">+{row.points}</span> : null}
                        <span>{attended} marked</span>
                      </span>
                    </span>
                  </td>
                  {row.days.map((day) => {
                    const busy = Boolean(pending[`${row.id}:${day.date}`]);
                    const meta = dayMeta(day.date);
                    const label = `${row.name} on ${meta.label}: ${day.marked ? "attended" : "not attended"}`;
                    return (
                      <td
                        key={day.date}
                        className={`${meta.weekend ? "weekend" : ""} ${day.date === today ? "today" : ""}`.trim()}
                      >
                        {readOnly ? (
                          <span
                            className={`mark ${day.marked ? "on" : ""} readonly`}
                            title={label}
                            aria-label={label}
                          >
                            {day.marked ? "✓" : ""}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={`mark ${day.marked ? "on" : ""} ${busy ? "busy" : ""}`}
                            title={day.marked ? `Clear ${label}` : `Mark ${label}`}
                            aria-label={label}
                            aria-pressed={day.marked}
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
              );
            })}
          </tbody>
        </table>
      </HorizontalScroll>
      <div className="habit-legend" aria-hidden="true">
        <span>
          <i className="mark" /> Missed
        </span>
        <span>
          <i className="mark on">✓</i> Attended
        </span>
        <span>
          <i className="habit-today-swatch" /> Today
        </span>
      </div>
    </div>
  );
}
