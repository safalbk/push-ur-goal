import { useEffect, useMemo, useState } from "react";
import { api, todayKey } from "./api";
import ActivityGrid from "./components/ActivityGrid";
import Heatmap from "./components/Heatmap";
import TodoTree from "./components/TodoTree";
import "./index.css";

const PAGES = [
  { id: "dashboard", label: "Dashboard" },
  { id: "todos", label: "Todo tree" },
  { id: "activities", label: "Activities" },
  { id: "settings", label: "Settings" },
];

function formatDay(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export default function App() {
  const [page, setPage] = useState("dashboard");
  const [range, setRange] = useState("month");
  const [profile, setProfile] = useState(null);
  const [todos, setTodos] = useState([]);
  const [activities, setActivities] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [error, setError] = useState("");
  const [todoTitle, setTodoTitle] = useState("");
  const [todoPoints, setTodoPoints] = useState("");
  const [activityName, setActivityName] = useState("");
  const [activityPoints, setActivityPoints] = useState("");

  async function refresh(nextRange = range) {
    const [nextProfile, nextTodos, nextActivities, nextAnalytics] = await Promise.all([
      api.profile(),
      api.todos(),
      api.activities(),
      api.analytics(nextRange),
    ]);
    setProfile(nextProfile);
    setTodos(nextTodos);
    setActivities(nextActivities);
    setAnalytics(nextAnalytics);
  }

  useEffect(() => {
    refresh().catch((err) => setError(err.message));
  }, []);

  async function changeRange(nextRange) {
    setRange(nextRange);
    try {
      setAnalytics(await api.analytics(nextRange));
    } catch (err) {
      setError(err.message);
    }
  }

  async function run(action) {
    try {
      setError("");
      await action();
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  const todayMarks = useMemo(() => {
    if (!analytics) return [];
    return analytics.grid.map((row) => ({
      ...row,
      marked: row.days.find((day) => day.date === todayKey())?.marked || false,
    }));
  }, [analytics]);

  if (!profile || !analytics) {
    return (
      <div className="main">
        <p>{error || "Loading your quest log..."}</p>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="profile-card">
          <div className="player-head">
            <div className="level-badge" aria-label={`Level ${profile.level}`}>
              <span>LV</span>
              <strong>{profile.level}</strong>
            </div>
            <div className="player-id">
              <h3>{profile.name}</h3>
              <div className="rank-label">Player level</div>
            </div>
          </div>
          <div className="xp-label">
            <span>XP</span>
            <span>
              {profile.intoLevel}/{profile.nextLevelAt}
            </span>
          </div>
          <div className="level-bar">
            <span style={{ width: `${(profile.intoLevel / profile.nextLevelAt) * 100}%` }} />
          </div>
          <div className="player-meta">
            <span>{profile.totalScore} total</span>
            <span>Streak {profile.streak}d</span>
          </div>
        </div>

        <nav className="nav">
          {PAGES.map((item) => (
            <button
              key={item.id}
              className={page === item.id ? "active" : ""}
              onClick={() => setPage(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      <main className="main">
        <div className="brand">
          <strong>Push Ur Goal</strong>
          <span>Gamified daily tracker</span>
        </div>
        <div className="page-head">
          <div>
            <h1>
              {page === "dashboard" && "Score dashboard"}
              {page === "todos" && "Quest tree"}
              {page === "activities" && "Daily activities"}
              {page === "settings" && "Settings"}
            </h1>
            <p className="muted">Complete tasks and mark habits to grow your score.</p>
          </div>
          <div className="timeline">
            {[
              ["day", "Today"],
              ["week", "1 week"],
              ["month", "30 days"],
            ].map(([id, label]) => (
              <button
                key={id}
                className={range === id ? "active" : ""}
                onClick={() => changeRange(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {error ? <p className="error">{error}</p> : null}

        <section className="stats">
          <article className="stat">
            <span>Today score</span>
            <strong>{profile.todayScore}</strong>
          </article>
          <article className="stat">
            <span>Period score</span>
            <strong>{analytics.periodScore}</strong>
          </article>
          <article className="stat">
            <span>Monthly gross</span>
            <strong>{profile.monthScore}</strong>
          </article>
          <article className="stat">
            <span>Lifetime total</span>
            <strong>{profile.totalScore}</strong>
          </article>
        </section>

        {page === "dashboard" ? (
          <>
            <section className="panel">
              <h2>Year score map</h2>
              <Heatmap days={analytics.heatmap} />
            </section>

            <section className="panel">
              <h2>Daily scores</h2>
              <div className="day-score-list">
                {analytics.daily.map((day) => (
                  <div className="day-score" key={day.date}>
                    <span className="muted">{formatDay(day.date)}</span>
                    <strong>{day.score}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel">
              <h2>Today attendance</h2>
              <div className="form-row">
                {todayMarks.map((activity) => (
                  <span
                    key={activity.id}
                    className={`attendance-chip ${activity.marked ? "primary" : "ghost"}`}
                  >
                    {activity.marked ? "✓ " : ""}
                    {activity.name}
                  </span>
                ))}
              </div>
            </section>

            <section className="panel">
              <h2>Activity attendance</h2>
              <ActivityGrid
                grid={analytics.grid}
                dates={analytics.dates}
                readOnly
              />
              <p className="muted edit-hint">
                Attendance is view-only here. Change it in{" "}
                <button type="button" className="link-button" onClick={() => setPage("settings")}>
                  Settings
                </button>
                .
              </p>
            </section>
          </>
        ) : null}

        {page === "todos" ? (
          <section className="panel">
            <h2>Create a task</h2>
            <form
              className="form-row"
              onSubmit={(event) => {
                event.preventDefault();
                if (!todoTitle.trim()) return;
                run(async () => {
                  await api.createTodo({
                    title: todoTitle.trim(),
                    points: todoPoints === "" ? null : Number(todoPoints),
                  });
                  setTodoTitle("");
                  setTodoPoints("");
                });
              }}
            >
              <input
                placeholder="Task title"
                value={todoTitle}
                onChange={(event) => setTodoTitle(event.target.value)}
              />
              <input
                type="number"
                min="0"
                placeholder="Points"
                value={todoPoints}
                onChange={(event) => setTodoPoints(event.target.value)}
              />
              <button className="primary" type="submit">
                Add task
              </button>
            </form>
            <TodoTree
              todos={todos}
              onToggle={(todo) =>
                run(() => api.updateTodo(todo.id, { completed: !todo.completed }))
              }
              onDelete={(id) => run(() => api.deleteTodo(id))}
              onAddChild={(parentId, title, points) =>
                run(() =>
                  api.createTodo({
                    parentId,
                    title,
                    points: points === "" ? null : Number(points),
                  })
                )
              }
            />
          </section>
        ) : null}

        {page === "activities" ? (
          <section className="panel">
            <h2>Activity attendance</h2>
            <ActivityGrid
              grid={analytics.grid}
              dates={analytics.dates}
              readOnly
            />
            <p className="muted edit-hint">
              Attendance is view-only here. Change it in{" "}
              <button type="button" className="link-button" onClick={() => setPage("settings")}>
                Settings
              </button>
              .
            </p>
          </section>
        ) : null}

        {page === "settings" ? (
          <section className="panel">
            <h2>Manage activities</h2>
            <p className="muted">Add or remove activities, and click a day to mark or clear attendance.</p>
            <form
              className="form-row"
              onSubmit={(event) => {
                event.preventDefault();
                if (!activityName.trim()) return;
                run(async () => {
                  await api.createActivity({
                    name: activityName.trim(),
                    points: activityPoints === "" ? null : Number(activityPoints),
                  });
                  setActivityName("");
                  setActivityPoints("");
                });
              }}
            >
              <input
                placeholder="Activity name, e.g. LeetCode"
                value={activityName}
                onChange={(event) => setActivityName(event.target.value)}
              />
              <input
                type="number"
                min="0"
                placeholder="Points"
                value={activityPoints}
                onChange={(event) => setActivityPoints(event.target.value)}
              />
              <button className="primary" type="submit">
                Add activity
              </button>
            </form>
            <div className="form-row">
              {activities.map((activity) => (
                <button
                  key={activity.id}
                  className="danger"
                  onClick={() => run(() => api.deleteActivity(activity.id))}
                >
                  Delete {activity.name}
                </button>
              ))}
            </div>
            <ActivityGrid
              grid={analytics.grid}
              dates={analytics.dates}
              onToggle={(id, date) => run(() => api.toggleActivity(id, date))}
            />
          </section>
        ) : null}
      </main>
    </div>
  );
}
