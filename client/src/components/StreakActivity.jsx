function dayLabel(count) {
  return `${count} ${count === 1 ? "day" : "days"}`;
}

export default function StreakActivity({ data, onManage }) {
  if (!data) return <p className="muted">Loading streak activity...</p>;

  const visible = data.activities.filter((activity) => activity.current > 0);

  return (
    <section className="panel">
      <div className="panel-toolbar">
        <h2>Activity streaks</h2>
      </div>

      {visible.length ? (
        <ul className="streak-list">
          {visible.map((activity) => (
            <li key={activity.id} className="streak-card">
              <div className="streak-card-head">
                <div className="streak-name">
                  <strong>{activity.name}</strong>
                </div>
                <div className="streak-metrics">
                  <div className={activity.current > 0 ? "streak-metric live" : "streak-metric"}>
                    <span>Current streak</span>
                    <strong>{dayLabel(activity.current)}</strong>
                  </div>
                  <div className="streak-metric">
                    <span>Highest streak</span>
                    <strong>{dayLabel(activity.longest)}</strong>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">
          {data.activities.length ? (
            "No activities have a current streak."
          ) : (
            <>
              Add an activity from{" "}
              <button type="button" className="link-button" onClick={onManage}>
                Manage activity
              </button>{" "}
              to start tracking streaks.
            </>
          )}
        </p>
      )}
    </section>
  );
}
