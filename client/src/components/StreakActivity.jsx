function dayWord(count) {
  return count === 1 ? "day" : "days";
}

function streakTier(count) {
  if (count >= 30) return { id: "legend", label: "Legend" };
  if (count >= 14) return { id: "blazing", label: "Blazing" };
  if (count >= 7) return { id: "fire", label: "On fire" };
  if (count >= 3) return { id: "hot", label: "Heating up" };
  if (count >= 1) return { id: "spark", label: "Spark" };
  return { id: "cold", label: "Cold" };
}

function Flame({ size = 28, dim = false }) {
  return (
    <span
      className={`streak-flame ${dim ? "dim" : ""}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" focusable="false">
        <path
          className="streak-flame-outer"
          d="M12 2.2c.4 2.4-.4 4.1-1.7 5.6-1.5 1.7-3.6 3.3-3.6 6.4A5.3 5.3 0 0 0 12 19.6a5.3 5.3 0 0 0 5.3-5.4c0-2.2-1-3.8-2.2-5.3.2 1.5-.2 2.7-1.1 3.6.2-2.3-.4-4.4-2-6.3Z"
        />
        <path
          className="streak-flame-inner"
          d="M12 11.1c.3 1.1-.1 2-.8 2.7-.7.8-1.5 1.5-1.5 2.7A2.3 2.3 0 0 0 12 18.8a2.3 2.3 0 0 0 2.3-2.3c0-1-.5-1.7-1.1-2.4.1.7-.1 1.2-.5 1.6.1-1.1-.2-2.1-1-3.1Z"
        />
      </svg>
    </span>
  );
}

function FlameChain({ count, size = 26 }) {
  if (!count) return <Flame size={size} dim />;

  if (count <= 7) {
    return (
      <span className="streak-flame-chain" aria-hidden="true">
        {Array.from({ length: count }, (_, index) => (
          <Flame key={index} size={size + Math.min(index, 3)} />
        ))}
      </span>
    );
  }

  const weeks = Math.floor(count / 7);
  const leftover = count % 7;

  return (
    <span className="streak-flame-chain packed" aria-hidden="true">
      {Array.from({ length: weeks }, (_, index) => (
        <span key={`week-${index}`} className="streak-week-flame">
          <Flame size={size + 8} />
        </span>
      ))}
      {Array.from({ length: leftover }, (_, index) => (
        <Flame key={`day-${index}`} size={Math.max(18, size - 4)} />
      ))}
    </span>
  );
}

function EmberTrail({ recent, today }) {
  return (
    <div className="streak-ember-trail" aria-hidden="true">
      {recent.map((day) => (
        <span
          key={day.date}
          className={`streak-ember ${day.marked ? "on" : ""} ${day.date === today ? "today" : ""}`}
          title={day.date}
        />
      ))}
    </div>
  );
}

function statusCopy(activity) {
  if (activity.markedToday && activity.current >= activity.longest && activity.longest > 0) {
    return "Best run unlocked";
  }
  if (activity.markedToday) return "Today's fire is lit";
  return "Mark today to keep this fire alive";
}

export default function StreakActivity({ data, onManage }) {
  if (!data) return <p className="muted">Loading streak activity...</p>;

  const visible = data.activities.filter((activity) => activity.current > 0);
  const loginTier = streakTier(data.overall || 0);

  return (
    <div className="streak-page">
      <section className={`panel streak-hero tier-${loginTier.id}`}>
        <div className="streak-hero-copy">
          <p className="streak-kicker">Daily login fire</p>
          <h2>{data.overall > 0 ? "Your streak is burning" : "Light today's fire"}</h2>
          <p className="muted">
            {data.overall > 0
              ? `${loginTier.label} · come back tomorrow to keep the chain going`
              : "Log in each day to grow this fire."}
          </p>
        </div>
        <div
          className="streak-hero-flames"
          aria-label={`Login streak ${data.overall || 0} ${dayWord(data.overall || 0)}`}
        >
          <FlameChain count={data.overall || 0} size={34} />
        </div>
      </section>

      <section className="panel">
        <div className="panel-toolbar">
          <h2>Activity streaks</h2>
        </div>

        {visible.length ? (
          <ul className="streak-list">
            {visible.map((activity) => {
              const tier = streakTier(activity.current);
              const chase = activity.longest > 0 ? Math.min(100, (activity.current / activity.longest) * 100) : 0;
              return (
                <li
                  key={activity.id}
                  className={`streak-card tier-${tier.id} ${activity.markedToday ? "lit" : "waiting"}`}
                  aria-label={`${activity.name}, current streak ${activity.current} ${dayWord(activity.current)}, highest streak ${activity.longest} ${dayWord(activity.longest)}${activity.markedToday ? ", marked today" : ""}`}
                >
                  <div className="streak-card-head">
                    <div className="streak-name">
                      <strong>{activity.name}</strong>
                      <span className={`streak-status ${activity.markedToday ? "done" : ""}`}>
                        {statusCopy(activity)}
                      </span>
                    </div>
                    <span className={`streak-tier tier-${tier.id}`}>{tier.label}</span>
                  </div>

                  <div className="streak-visual">
                    <FlameChain count={activity.current} />
                    <div className="streak-chase">
                      <div className="streak-chase-label">
                        <span>Personal best</span>
                        <span aria-hidden="true">🏆</span>
                      </div>
                      <div className="streak-chase-bar" aria-hidden="true">
                        <span style={{ width: `${chase}%` }} />
                      </div>
                    </div>
                  </div>

                  <EmberTrail recent={activity.recent || []} today={data.today} />
                  <div className="streak-strip-labels">
                    <span>30 days ago</span>
                    <span>Today</span>
                  </div>
                </li>
              );
            })}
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
    </div>
  );
}
