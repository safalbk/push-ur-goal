import { useEffect, useMemo, useRef, useState } from "react";
import { api, restoreSession, todayKey } from "./api";
import ActivityGrid from "./components/ActivityGrid";
import Heatmap from "./components/Heatmap";
import DailyScores from "./components/DailyScores";
import TodoTree from "./components/TodoTree";
import TaskDialog from "./components/TaskDialog";
import StreakActivity from "./components/StreakActivity";
import Celebration from "./components/Celebration";
import ApiBusy from "./components/ApiBusy";
import AuthScreen from "./components/AuthScreen";
import WelcomeDialog from "./components/WelcomeDialog";
import { unlockCelebrationSound } from "./celebration";
import "./index.css";

function AnimatedNumber({ value }) {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);

  useEffect(() => {
    const from = shownRef.current;
    const to = Number(value) || 0;
    if (from === to) return undefined;
    const start = performance.now();
    const duration = 750;
    let frame = 0;

    function tick(now) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - progress) ** 3;
      const next = Math.round(from + (to - from) * eased);
      shownRef.current = next;
      setShown(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    }

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return shown;
}

const PAGES = [
  { id: "dashboard", label: "Dashboard", short: "Home" },
  { id: "todos", label: "Todo", short: "Todo" },
  { id: "activities", label: "Activities", short: "Activity" },
  { id: "streaks", label: "Streak activity", short: "Streaks" },
  { id: "settings", label: "Settings", short: "Settings" },
];

function dateKeyDaysAgo(days) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return todayKey(date);
}

function formatDayMonthYear(value) {
  if (!value) return "";
  const key = String(value).slice(0, 10);
  const [year, month, day] = key.split("-");
  if (!year || !month || !day) return "";
  return `${day}/${month}/${year}`;
}

function formatTodoDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return formatDayMonthYear(value) || String(value).slice(0, 10);
  const time = date.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" });
  return `${formatDayMonthYear(todayKey(date))}, ${time}`;
}

function DateFilterField({ label, value, onChange }) {
  return (
    <label>
      <span>{label}</span>
      <span className="date-field">
        <span className="date-field-text">{formatDayMonthYear(value) || "dd/mm/yyyy"}</span>
        <input type="date" lang="en-GB" value={value} onChange={onChange} aria-label={label} />
      </span>
    </label>
  );
}

const COMPLETED_PAGE_SIZE = 10;

function findTodoById(nodes, id) {
  for (const todo of nodes || []) {
    if (todo.id === id) return todo;
    const child = findTodoById(todo.children, id);
    if (child) return child;
  }
  return null;
}

const PERIODS = [
  ["day", "Today"],
  ["week", "1 week"],
  ["month", "30 days"],
];

export default function App() {
  const [page, setPage] = useState("dashboard");
  const [range, setRange] = useState("month");
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [todos, setTodos] = useState([]);
  const [activities, setActivities] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [streaks, setStreaks] = useState(null);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [viewedTodo, setViewedTodo] = useState(null);
  const [activityName, setActivityName] = useState("");
  const [activityPoints, setActivityPoints] = useState("");
  const [createActivityOpen, setCreateActivityOpen] = useState(false);
  const [confirmCreateActivity, setConfirmCreateActivity] = useState(false);
  const [editingActivityId, setEditingActivityId] = useState(null);
  const [editActivityName, setEditActivityName] = useState("");
  const [editActivityPoints, setEditActivityPoints] = useState("");
  const [confirmEditActivityId, setConfirmEditActivityId] = useState(null);
  const [confirmDeleteActivityId, setConfirmDeleteActivityId] = useState(null);
  const [scoreView, setScoreView] = useState(null);
  const [cardPulse, setCardPulse] = useState(0);
  const [pendingAttendance, setPendingAttendance] = useState({});
  const [busyAction, setBusyAction] = useState("");
  const [databaseStats, setDatabaseStats] = useState(null);
  const [databaseAction, setDatabaseAction] = useState(null);
  const [databaseConfirm, setDatabaseConfirm] = useState("");
  const [completedTodos, setCompletedTodos] = useState([]);
  const [completedFrom, setCompletedFrom] = useState(() => dateKeyDaysAgo(1));
  const [completedTo, setCompletedTo] = useState(() => todayKey());
  const [completedLoading, setCompletedLoading] = useState(false);
  const [completedReload, setCompletedReload] = useState(0);
  const [pendingUncompleteId, setPendingUncompleteId] = useState(null);
  const [completedPage, setCompletedPage] = useState(1);
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);
  const [pendingRemoveId, setPendingRemoveId] = useState(null);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const pendingAttendanceRef = useRef(new Set());
  const celebrationRef = useRef(null);
  const levelCardRef = useRef(null);
  const pendingCelebrations = useRef(0);
  const latestProfile = useRef(null);

  function attendanceKey(id, date) {
    return `${id}:${date}`;
  }

  function isAttendancePending(id, date) {
    return Boolean(pendingAttendance[attendanceKey(id, date)]);
  }

  async function refresh(nextRange = range) {
    const [nextProfile, nextTodos, nextActivities, nextAnalytics, nextStreaks] = await Promise.all([
      api.profile(),
      api.todos(),
      api.activities(),
      api.analytics(nextRange),
      api.streaks(),
    ]);
    setProfile(nextProfile);
    latestProfile.current = nextProfile;
    if (nextProfile.welcomePending) setWelcomeOpen(true);
    if (pendingCelebrations.current === 0) setScoreView(nextProfile);
    setTodos(nextTodos);
    setActivities(nextActivities);
    setAnalytics(nextAnalytics);
    setStreaks(nextStreaks);
  }

  useEffect(() => {
    if (page !== "completed") return undefined;
    let cancelled = false;
    setCompletedLoading(true);
    api
      .completedTodos({ from: completedFrom, to: completedTo })
      .then((rows) => {
        if (!cancelled) setCompletedTodos(rows);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setCompletedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, completedFrom, completedTo, completedReload]);

  useEffect(() => {
    setCompletedPage(1);
    setConfirmRemoveId(null);
  }, [completedFrom, completedTo]);

  const completedPageCount = Math.max(1, Math.ceil(completedTodos.length / COMPLETED_PAGE_SIZE));
  const completedPageRows = completedTodos.slice(
    (completedPage - 1) * COMPLETED_PAGE_SIZE,
    completedPage * COMPLETED_PAGE_SIZE
  );

  useEffect(() => {
    if (completedPage > completedPageCount) setCompletedPage(completedPageCount);
  }, [completedPage, completedPageCount]);

  useEffect(() => {
    if (page !== "settings") return undefined;
    let cancelled = false;
    api
      .databaseStats()
      .then((stats) => {
        if (!cancelled) setDatabaseStats(stats);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [page]);

  async function runDatabaseAction() {
    if (!databaseAction) return;
    const expected = databaseAction === "reset" ? "RESET" : "DELETE";
    if (databaseConfirm.trim() !== expected) {
      setError(`Type ${expected} to confirm`);
      return;
    }
    setBusyAction("database");
    try {
      setError("");
      const stats =
        databaseAction === "reset" ? await api.resetDatabase() : await api.deleteDatabase();
      setDatabaseStats(stats);
      setDatabaseAction(null);
      setDatabaseConfirm("");
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction("");
    }
  }

  async function loadApp() {
    const nextProfile = await api.profile();
    if (nextProfile.welcomePending) setWelcomeOpen(true);
    const defaultRange = PERIODS.some(([id]) => id === nextProfile.defaultRange)
      ? nextProfile.defaultRange
      : "month";
    setRange(defaultRange);
    await refresh(defaultRange);
  }

  async function dismissWelcome() {
    setWelcomeOpen(false);
    try {
      await api.markWelcomeSeen();
      setProfile((current) => (current ? { ...current, welcomePending: false } : current));
    } catch (err) {
      setWelcomeOpen(true);
      setError(err.message);
    }
  }

  useEffect(() => {
    const started = Date.now();
    restoreSession()
      .then(async (nextUser) => {
        setUser(nextUser);
        if (nextUser) await loadApp();
      })
      .catch((err) => setError(err.message))
      .finally(async () => {
        const wait = Math.max(0, 700 - (Date.now() - started));
        if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
        setAuthReady(true);
      });
  }, []);

  async function handleAuthenticated({ mode, name, email, password }) {
    const nextUser =
      mode === "register"
        ? await api.register({ name, email, password })
        : await api.login({ email, password });
    setUser(nextUser);
    setError("");
    await loadApp();
  }

  async function handleLogout() {
    setBusyAction("logout");
    try {
      await api.logout();
      setUser(null);
      setProfile(null);
      setTodos([]);
      setActivities([]);
      setAnalytics(null);
      setStreaks(null);
      setWelcomeOpen(false);
      setPage("dashboard");
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction("");
    }
  }

  async function saveDefaultPeriod(nextRange) {
    if (busyAction) return;
    setBusyAction("default-period");
    try {
      setError("");
      const saved = await api.updateSettings(nextRange);
      setRange(saved.defaultRange);
      setProfile((current) => (current ? { ...current, defaultRange: saved.defaultRange } : current));
      setAnalytics(await api.analytics(saved.defaultRange));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction("");
    }
  }

  async function saveDailyScoreView(dailyScoreView) {
    const previous = profile?.dailyScoreView || "numbers";
    setProfile((current) => (current ? { ...current, dailyScoreView } : current));
    try {
      setError("");
      const saved = await api.updateSettings({ dailyScoreView });
      setProfile((current) => (current ? { ...current, dailyScoreView: saved.dailyScoreView } : current));
    } catch (err) {
      setProfile((current) => (current ? { ...current, dailyScoreView: previous } : current));
      setError(err.message);
    }
  }

  async function changeRange(nextRange) {
    setRange(nextRange);
    setBusyAction("range");
    try {
      setAnalytics(await api.analytics(nextRange));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction("");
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

  async function markTodoIncomplete(todo) {
    setPendingUncompleteId(todo.id);
    try {
      setError("");
      await api.updateTodo(todo.id, { completed: false });
      await refresh();
      setCompletedReload((value) => value + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setPendingUncompleteId(null);
    }
  }

  async function removeCompletedTodo(todo) {
    setPendingRemoveId(todo.id);
    try {
      setError("");
      await api.deleteTodo(todo.id);
      await refresh();
      setConfirmRemoveId(null);
      setCompletedReload((value) => value + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setPendingRemoveId(null);
    }
  }

  function sourceRectFrom(event) {
    const element = event?.currentTarget;
    return element?.getBoundingClientRect?.() || null;
  }

  async function runWithCelebration(action, { event, shouldCelebrate, pointsFrom }) {
    const sourceRect = sourceRectFrom(event);
    unlockCelebrationSound();
    pendingCelebrations.current += 1;
    let result;
    try {
      setError("");
      result = await action();
      await refresh();
    } catch (err) {
      pendingCelebrations.current = Math.max(0, pendingCelebrations.current - 1);
      if (pendingCelebrations.current === 0 && latestProfile.current) {
        setScoreView(latestProfile.current);
      }
      setError(err.message);
      return;
    }

    if (shouldCelebrate(result)) {
      celebrationRef.current?.play({
        sourceRect,
        points: pointsFrom(result),
      });
      return;
    }

    pendingCelebrations.current = Math.max(0, pendingCelebrations.current - 1);
    if (pendingCelebrations.current === 0 && latestProfile.current) {
      setScoreView(latestProfile.current);
    }
  }

  function handleScoreArrive() {
    pendingCelebrations.current = Math.max(0, pendingCelebrations.current - 1);
    if (latestProfile.current) setScoreView(latestProfile.current);
    setCardPulse((value) => value + 1);
  }

  async function toggleAttendance(id, date, event, wasMarked) {
    const key = attendanceKey(id, date);
    if (pendingAttendanceRef.current.has(key)) return;
    pendingAttendanceRef.current.add(key);
    setPendingAttendance((current) => ({ ...current, [key]: true }));
    try {
      await runWithCelebration(() => api.toggleActivity(id, date), {
        event,
        shouldCelebrate: (result) => Boolean(result?.marked) && !wasMarked,
        pointsFrom: (result) => result?.points || 0,
      });
    } finally {
      pendingAttendanceRef.current.delete(key);
      setPendingAttendance((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
  }

  useEffect(() => {
    if (!viewedTodo) return;
    const stack = [...todos];
    while (stack.length) {
      const todo = stack.pop();
      if (todo.id === viewedTodo.id) {
        if (todo !== viewedTodo) setViewedTodo(todo);
        return;
      }
      if (todo.children?.length) stack.push(...todo.children);
    }
    setViewedTodo(null);
  }, [todos, viewedTodo]);

  const todayMarks = useMemo(() => {
    if (!analytics) return [];
    return analytics.grid.map((row) => ({
      ...row,
      marked: row.days.find((day) => day.date === todayKey())?.marked || false,
    }));
  }, [analytics]);

  if (!authReady) {
    return (
      <div className="session-check" role="status" aria-live="polite">
        <div className="session-check-card">
          <div className="session-check-mark" aria-hidden="true">
            <span className="session-check-ring" />
            <span className="session-check-core">PG</span>
          </div>
          <strong>Push Ur Goal</strong>
          <p>Checking your session</p>
          <div className="session-check-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  if (!profile || !analytics) {
    return (
      <div className="main">
        <p>{error || "Loading your quest log..."}</p>
      </div>
    );
  }

  const scoreStats = (
    <section className="stats">
      <article className="stat">
        <span>Today score</span>
        <strong><AnimatedNumber value={(scoreView || profile).todayScore} /></strong>
      </article>
      <article className="stat">
        <span>Period score</span>
        <strong>{analytics.periodScore}</strong>
      </article>
      <article className="stat">
        <span>Monthly gross</span>
        <strong><AnimatedNumber value={(scoreView || profile).monthScore} /></strong>
      </article>
      <article className="stat">
        <span>Lifetime total</span>
        <strong><AnimatedNumber value={(scoreView || profile).totalScore} /></strong>
      </article>
    </section>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div
          className={`profile-card ${cardPulse ? `score-arrived pulse-${cardPulse % 2}` : ""}`}
          ref={levelCardRef}
        >
          <div className="player-head">
            <div className="level-badge" aria-label={`Level ${profile.level}`}>
              <span>LV</span>
              <strong><AnimatedNumber value={(scoreView || profile).level} /></strong>
            </div>
            <div className="player-id">
              <h3>{profile.name}</h3>
              <div className="rank-label">Player level</div>
            </div>
          </div>
          <div className="xp-label">
            <span>XP</span>
            <span>
              <AnimatedNumber value={(scoreView || profile).intoLevel} />/{(scoreView || profile).nextLevelAt}
            </span>
          </div>
          <div className="level-bar">
            <span
              style={{
                width: `${((scoreView || profile).intoLevel / (scoreView || profile).nextLevelAt) * 100}%`,
              }}
            />
          </div>
          <div className="player-meta">
            <span className="streak-meta">
              Streak {profile.streak}d
              <span className="streak-fire" aria-hidden="true">
                <svg viewBox="0 0 24 24" focusable="false">
                  <path
                    className="streak-fire-outer"
                    d="M12 2.2c.4 2.4-.4 4.1-1.7 5.6-1.5 1.7-3.6 3.3-3.6 6.4A5.3 5.3 0 0 0 12 19.6a5.3 5.3 0 0 0 5.3-5.4c0-2.2-1-3.8-2.2-5.3.2 1.5-.2 2.7-1.1 3.6.2-2.3-.4-4.4-2-6.3Z"
                  />
                  <path
                    className="streak-fire-inner"
                    d="M12 11.1c.3 1.1-.1 2-.8 2.7-.7.8-1.5 1.5-1.5 2.7A2.3 2.3 0 0 0 12 18.8a2.3 2.3 0 0 0 2.3-2.3c0-1-.5-1.7-1.1-2.4.1.7-.1 1.2-.5 1.6.1-1.1-.2-2.1-1-3.1Z"
                  />
                </svg>
              </span>
            </span>
          </div>
        </div>

        <nav className="nav">
          {PAGES.map((item) => (
            <button
              key={item.id}
              className={
                page === item.id ||
                (item.id === "activities" && page === "manage-activities") ||
                (item.id === "todos" && page === "completed")
                  ? "active"
                  : ""
              }
              aria-label={item.label}
              aria-current={
                page === item.id ||
                (item.id === "activities" && page === "manage-activities") ||
                (item.id === "todos" && page === "completed")
                  ? "page"
                  : undefined
              }
              onClick={() => setPage(item.id)}
            >
              <span className="nav-label">{item.label}</span>
              <span className="nav-short">{item.short}</span>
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
            {page !== "dashboard" ? (
              <h1>
                {page === "todos" && "Todo"}
                {page === "completed" && "Completed todos"}
                {page === "activities" && "Daily activities"}
                {page === "manage-activities" && "Manage activities"}
                {page === "streaks" && "Streak activity"}
                {page === "settings" && "Settings"}
              </h1>
            ) : null}
            <p className="muted">Consistency matters. Small steps every day build big goals.</p>
          </div>
          <div className="page-head-actions">
            <ApiBusy />
            <div className="timeline">
              {PERIODS.map(([id, label]) => (
                <button
                  key={id}
                  className={range === id ? "active" : ""}
                  disabled={busyAction === "range"}
                  onClick={() => changeRange(id)}
                >
                  {busyAction === "range" && range === id ? (
                    <span className="spinner" aria-hidden="true" />
                  ) : null}
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error ? <p className="error">{error}</p> : null}

        {page === "dashboard" ? (
          <>
            <section className="panel">
              <div className="today-attendance-head">
                <div>
                  <h2>Today attendance</h2>
                  <p className="muted edit-hint today-attendance-hint">
                    Tap an activity to mark it done, or tap again to clear it.
                  </p>
                </div>
                {todayMarks.length ? (
                  <p className="today-attendance-progress">
                    {todayMarks.filter((activity) => activity.marked).length}/{todayMarks.length} done
                  </p>
                ) : null}
              </div>
              {todayMarks.length ? (
                <div className="today-attendance-grid">
                  {todayMarks.map((activity) => {
                    const pending = isAttendancePending(activity.id, todayKey());
                    return (
                      <button
                        key={activity.id}
                        type="button"
                        className={`attendance-tile ${activity.marked ? "done" : ""} ${pending ? "busy" : ""}`}
                        aria-pressed={activity.marked}
                        aria-busy={pending}
                        disabled={pending}
                        aria-label={`${activity.name}: ${
                          pending
                            ? "updating attendance"
                            : activity.marked
                              ? "attended today"
                              : "not attended today"
                        }`}
                        title={activity.marked ? "Tap to clear today's attendance" : "Tap to mark today's attendance"}
                        onClick={(event) => toggleAttendance(activity.id, todayKey(), event, activity.marked)}
                      >
                        <span className="attendance-tile-check" aria-hidden="true">
                          {pending ? <span className="spinner" /> : activity.marked ? "✓" : ""}
                        </span>
                        <span className="attendance-tile-copy">
                          <strong>{activity.name}</strong>
                          <span>{pending ? "Updating..." : activity.marked ? "Attended today" : "Tap to mark"}</span>
                        </span>
                        {activity.points ? (
                          <span className="attendance-tile-points">+{activity.points}</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="muted">
                  Add an activity from{" "}
                  <button type="button" className="link-button" onClick={() => setPage("manage-activities")}>
                    Manage activity
                  </button>{" "}
                  to mark today's attendance.
                </p>
              )}
            </section>

            <section className="panel">
              <h2>Activity attendance</h2>
              <ActivityGrid
                grid={analytics.grid}
                dates={analytics.dates}
                today={todayKey()}
                readOnly
              />
              <p className="muted edit-hint">
                Attendance is view-only here. Change it in{" "}
                <button type="button" className="link-button" onClick={() => setPage("manage-activities")}>
                  Manage activity
                </button>
                .
              </p>
            </section>

            <DailyScores
              days={analytics.daily}
              view={profile.dailyScoreView}
              onViewChange={saveDailyScoreView}
            />

            {scoreStats}

            <section className="panel">
              <h2>Year score map</h2>
              <Heatmap days={analytics.heatmap} />
            </section>
          </>
        ) : null}

        {page === "todos" ? (
          <section className="panel">
            <div className="panel-toolbar">
              <h2>Todo</h2>
              <div className="todo-toolbar-actions">
                <button className="ghost" type="button" onClick={() => setPage("completed")}>
                  Completed todos
                </button>
                <button className="primary" type="button" onClick={() => setCreateOpen(true)}>
                  Create todo
                </button>
              </div>
            </div>
            <TodoTree
              todos={todos}
              emptyMessage="No todos yet. Create a parent todo, then nest subtasks under it."
              onView={setViewedTodo}
              onToggle={(todo, event) =>
                runWithCelebration(() => api.updateTodo(todo.id, { completed: !todo.completed }), {
                  event,
                  shouldCelebrate: () => !todo.completed,
                  pointsFrom: () => todo.points || 0,
                })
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
            {createOpen ? (
              <TaskDialog
                heading="Create todo"
                onClose={() => setCreateOpen(false)}
                onSubmit={async (title, points) => {
                  try {
                    setError("");
                    await api.createTodo({
                      title,
                      points: points === "" ? null : Number(points),
                    });
                    setCreateOpen(false);
                    await refresh();
                  } catch (err) {
                    setError(err.message);
                  }
                }}
              />
            ) : null}
            {viewedTodo ? (
              <TaskDialog
                heading="Todo"
                task={viewedTodo}
                readOnly
                onClose={() => setViewedTodo(null)}
                onToggleComplete={(todo, event) =>
                  runWithCelebration(() => api.updateTodo(todo.id, { completed: !todo.completed }), {
                    event,
                    shouldCelebrate: () => !todo.completed,
                    pointsFrom: () => todo.points || 0,
                  })
                }
              />
            ) : null}
          </section>
        ) : null}

        {page === "completed" ? (
          <section className="panel">
            <div className="panel-toolbar">
              <h2>Completed todos</h2>
              <button className="ghost" type="button" onClick={() => setPage("todos")}>
                Back to todo
              </button>
            </div>
            <p className="muted">Filter completed todos by the date they were finished.</p>
            <div className="completed-filters">
              <DateFilterField
                label="From"
                value={completedFrom}
                onChange={(event) => setCompletedFrom(event.target.value)}
              />
              <DateFilterField
                label="To"
                value={completedTo}
                onChange={(event) => setCompletedTo(event.target.value)}
              />
              <button
                className="ghost"
                type="button"
                onClick={() => {
                  setCompletedFrom("");
                  setCompletedTo("");
                }}
              >
                All dates
              </button>
            </div>
            {completedLoading ? (
              <p className="muted">Loading completed todos...</p>
            ) : completedTodos.length ? (
              <>
                <div className="completed-list">
                  <div className="completed-row completed-head">
                    <span>Task</span>
                    <span>Created</span>
                    <span>Completed</span>
                    <span>Actions</span>
                  </div>
                  {completedPageRows.map((todo) => {
                    const treeTodo = findTodoById(todos, todo.id);
                    const hasChildren = Boolean(treeTodo?.children?.length);
                    const busy = pendingUncompleteId === todo.id || pendingRemoveId === todo.id;
                    return (
                      <div key={todo.id} className="completed-item">
                        <div className="completed-row">
                          <strong>{todo.title}</strong>
                          <span data-label="Created">{formatTodoDate(todo.createdAt)}</span>
                          <span data-label="Completed">{formatTodoDate(todo.completedAt)}</span>
                          <div className="completed-row-actions">
                            <button
                              className="ghost"
                              type="button"
                              disabled={busy}
                              onClick={() => markTodoIncomplete(todo)}
                            >
                              {pendingUncompleteId === todo.id ? (
                                <span className="spinner" aria-hidden="true" />
                              ) : null}
                              Mark not completed
                            </button>
                            {confirmRemoveId === todo.id ? null : (
                              <button
                                className="danger"
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmRemoveId(todo.id)}
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                        {confirmRemoveId === todo.id ? (
                          <div className="todo-delete-confirm">
                            <p>
                              {hasChildren
                                ? "Delete this todo and its subtasks?"
                                : "Delete this completed todo?"}
                            </p>
                            <div className="todo-delete-confirm-actions">
                              <button
                                type="button"
                                className="danger"
                                disabled={pendingRemoveId === todo.id}
                                aria-busy={pendingRemoveId === todo.id}
                                onClick={() => removeCompletedTodo(todo)}
                              >
                                {pendingRemoveId === todo.id ? (
                                  <span className="spinner" aria-hidden="true" />
                                ) : null}
                                Confirm delete
                              </button>
                              <button
                                type="button"
                                className="ghost"
                                disabled={pendingRemoveId === todo.id}
                                onClick={() => setConfirmRemoveId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                <div className="completed-pagination">
                  <button
                    className="ghost"
                    type="button"
                    disabled={completedPage <= 1}
                    onClick={() => setCompletedPage((page) => Math.max(1, page - 1))}
                  >
                    Previous
                  </button>
                  <span>
                    Page {completedPage} of {completedPageCount}
                  </span>
                  <button
                    className="ghost"
                    type="button"
                    disabled={completedPage >= completedPageCount}
                    onClick={() => setCompletedPage((page) => Math.min(completedPageCount, page + 1))}
                  >
                    Next
                  </button>
                </div>
              </>
            ) : (
              <p className="muted">No completed todos in this date range.</p>
            )}
          </section>
        ) : null}

        {page === "activities" ? (
          <section className="panel">
            <div className="panel-toolbar">
              <h2>Activity attendance</h2>
              <button className="primary" type="button" onClick={() => setPage("manage-activities")}>
                Manage activity
              </button>
            </div>
            <ActivityGrid
              grid={analytics.grid}
              dates={analytics.dates}
              today={todayKey()}
              readOnly
            />
            <p className="muted edit-hint">Attendance is view-only here. Use Manage activity to add, remove, or mark days.</p>
          </section>
        ) : null}

        {page === "manage-activities" ? (
          <section className="panel">
            <div className="panel-toolbar">
              <h2>Manage activities</h2>
              <div className="todo-toolbar-actions">
                <button
                  className="primary"
                  type="button"
                  onClick={() => {
                    setCreateActivityOpen(true);
                    setConfirmCreateActivity(false);
                    setConfirmDeleteActivityId(null);
                    setEditingActivityId(null);
                    setConfirmEditActivityId(null);
                  }}
                >
                  Create activity
                </button>
                <button className="ghost" type="button" onClick={() => setPage("activities")}>
                  Back to activities
                </button>
              </div>
            </div>
            <p className="muted">Edit or delete an activity, and click a day to mark or clear attendance.</p>
            {createActivityOpen ? (
              <form
                className="activity-editor"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!activityName.trim()) return;
                  setConfirmCreateActivity(true);
                }}
              >
                <input
                  placeholder="Activity name, e.g. LeetCode"
                  value={activityName}
                  onChange={(event) => {
                    setActivityName(event.target.value);
                    setConfirmCreateActivity(false);
                  }}
                />
                <input
                  type="number"
                  min="0"
                  placeholder="Points"
                  value={activityPoints}
                  onChange={(event) => {
                    setActivityPoints(event.target.value);
                    setConfirmCreateActivity(false);
                  }}
                />
                {confirmCreateActivity ? (
                  <div className="activity-delete-confirm">
                    <span>
                      Create {activityName.trim()}
                      {activityPoints === "" ? "" : ` · ${activityPoints}p`}?
                    </span>
                    <button
                      className="primary"
                      type="button"
                      disabled={busyAction === "create-activity"}
                      onClick={() => {
                        setBusyAction("create-activity");
                        run(async () => {
                          await api.createActivity({
                            name: activityName.trim(),
                            points: activityPoints === "" ? null : Number(activityPoints),
                          });
                          setActivityName("");
                          setActivityPoints("");
                          setConfirmCreateActivity(false);
                          setCreateActivityOpen(false);
                        }).finally(() => setBusyAction(""));
                      }}
                    >
                      {busyAction === "create-activity" ? (
                        <span className="spinner" aria-hidden="true" />
                      ) : null}
                      Confirm create
                    </button>
                    <button
                      className="ghost"
                      type="button"
                      disabled={busyAction === "create-activity"}
                      onClick={() => setConfirmCreateActivity(false)}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="activity-row-actions">
                    <button className="primary" type="submit">
                      Add activity
                    </button>
                    <button
                      className="ghost"
                      type="button"
                      onClick={() => {
                        setCreateActivityOpen(false);
                        setConfirmCreateActivity(false);
                        setActivityName("");
                        setActivityPoints("");
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </form>
            ) : null}
            <div className="activity-manage-list">
              {activities.length ? (
                activities.map((activity) => {
                  const editing = editingActivityId === activity.id;
                  const confirmingEdit = confirmEditActivityId === activity.id;
                  const confirmingDelete = confirmDeleteActivityId === activity.id;
                  return (
                    <div key={activity.id} className="activity-manage-row">
                      {editing ? (
                        <form
                          className="activity-editor"
                          onSubmit={(event) => {
                            event.preventDefault();
                            if (!editActivityName.trim()) return;
                            setConfirmEditActivityId(activity.id);
                          }}
                        >
                          <input
                            value={editActivityName}
                            onChange={(event) => {
                              setEditActivityName(event.target.value);
                              setConfirmEditActivityId(null);
                            }}
                            aria-label={`Edit name for ${activity.name}`}
                          />
                          <input
                            type="number"
                            min="0"
                            placeholder="Points"
                            value={editActivityPoints}
                            onChange={(event) => {
                              setEditActivityPoints(event.target.value);
                              setConfirmEditActivityId(null);
                            }}
                            aria-label={`Edit points for ${activity.name}`}
                          />
                          {confirmingEdit ? (
                            <div className="activity-delete-confirm">
                              <span>
                                Save {editActivityName.trim()}
                                {editActivityPoints === "" ? "" : ` · ${editActivityPoints}p`}?
                              </span>
                              <button
                                className="primary"
                                type="button"
                                disabled={busyAction === `edit-activity:${activity.id}`}
                                onClick={() => {
                                  setBusyAction(`edit-activity:${activity.id}`);
                                  run(async () => {
                                    await api.updateActivity(activity.id, {
                                      name: editActivityName.trim(),
                                      points: editActivityPoints === "" ? null : Number(editActivityPoints),
                                    });
                                    setEditingActivityId(null);
                                    setConfirmEditActivityId(null);
                                  }).finally(() => setBusyAction(""));
                                }}
                              >
                                {busyAction === `edit-activity:${activity.id}` ? (
                                  <span className="spinner" aria-hidden="true" />
                                ) : null}
                                Confirm save
                              </button>
                              <button
                                className="ghost"
                                type="button"
                                disabled={busyAction === `edit-activity:${activity.id}`}
                                onClick={() => setConfirmEditActivityId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="activity-row-actions">
                              <button className="primary" type="submit">
                                Save
                              </button>
                              <button
                                className="ghost"
                                type="button"
                                onClick={() => {
                                  setEditingActivityId(null);
                                  setConfirmEditActivityId(null);
                                }}
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </form>
                      ) : (
                        <>
                          <div className="activity-manage-info">
                            <strong>{activity.name}</strong>
                            <span className="muted">
                              {activity.points == null ? "No points" : `${activity.points}p`}
                            </span>
                          </div>
                          {confirmingDelete ? (
                            <div className="activity-delete-confirm">
                              <span>Delete {activity.name}?</span>
                              <button
                                type="button"
                                className="danger"
                                disabled={busyAction === `delete-activity:${activity.id}`}
                                onClick={() => {
                                  setBusyAction(`delete-activity:${activity.id}`);
                                  run(async () => {
                                    await api.deleteActivity(activity.id);
                                    setConfirmDeleteActivityId(null);
                                  }).finally(() => setBusyAction(""));
                                }}
                              >
                                {busyAction === `delete-activity:${activity.id}` ? (
                                  <span className="spinner" aria-hidden="true" />
                                ) : null}
                                Confirm delete
                              </button>
                              <button
                                type="button"
                                className="ghost"
                                disabled={busyAction === `delete-activity:${activity.id}`}
                                onClick={() => setConfirmDeleteActivityId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="activity-row-actions">
                              <button
                                type="button"
                                className="ghost"
                                disabled={Boolean(busyAction)}
                                onClick={() => {
                                  setEditingActivityId(activity.id);
                                  setEditActivityName(activity.name);
                                  setEditActivityPoints(activity.points == null ? "" : String(activity.points));
                                  setConfirmEditActivityId(null);
                                  setConfirmDeleteActivityId(null);
                                  setCreateActivityOpen(false);
                                }}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="danger"
                                disabled={Boolean(busyAction)}
                                onClick={() => {
                                  setConfirmDeleteActivityId(activity.id);
                                  setEditingActivityId(null);
                                  setConfirmEditActivityId(null);
                                }}
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="muted">No activities yet. Create one to start tracking attendance.</p>
              )}
            </div>
            <ActivityGrid
              grid={analytics.grid}
              dates={analytics.dates}
              today={todayKey()}
              pending={pendingAttendance}
              onToggle={(id, date, event, wasMarked) => toggleAttendance(id, date, event, wasMarked)}
            />
          </section>
        ) : null}

        {page === "streaks" ? (
          <StreakActivity data={streaks} onManage={() => setPage("manage-activities")} />
        ) : null}

        {page === "settings" ? (
          <>
          <section className="panel">
            <h2>Account</h2>
            <p className="muted">{user.email}</p>
            <div className="form-row">
              <button
                type="button"
                className="ghost"
                disabled={busyAction === "logout"}
                onClick={handleLogout}
              >
                {busyAction === "logout" ? <span className="spinner" aria-hidden="true" /> : null}
                Log out
              </button>
            </div>
          </section>

          <section className="panel">
            <h2>Dashboard default period</h2>
            <p className="muted">
              Choose the period the dashboard shows when the app opens. You can still switch periods with the buttons at the top.
            </p>
            <div className="timeline default-period" role="group" aria-label="Dashboard default period">
              {PERIODS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={profile.defaultRange === id ? "active" : ""}
                  aria-pressed={profile.defaultRange === id}
                  disabled={busyAction === "default-period"}
                  onClick={() => saveDefaultPeriod(id)}
                >
                  {busyAction === "default-period" && profile.defaultRange === id ? (
                    <span className="spinner" aria-hidden="true" />
                  ) : null}
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="panel">
            <h2>Database manager</h2>
            <p className="muted">
              Reset restores the app to empty defaults. Delete removes all tasks, activities, attendance, and scores.
            </p>
            {databaseStats ? (
              <div className="database-stats">
                <div><span>Tasks</span><strong>{databaseStats.todos}</strong></div>
                <div><span>Activities</span><strong>{databaseStats.activities}</strong></div>
                <div><span>Attendance logs</span><strong>{databaseStats.activityLogs}</strong></div>
                <div><span>Score events</span><strong>{databaseStats.scoreEvents}</strong></div>
                <div><span>Total score</span><strong>{databaseStats.totalScore}</strong></div>
              </div>
            ) : (
              <p className="muted">Loading database counts...</p>
            )}
            <div className="form-row">
              <button
                type="button"
                className="danger"
                disabled={busyAction === "database"}
                onClick={() => {
                  setDatabaseAction("reset");
                  setDatabaseConfirm("");
                }}
              >
                Reset database
              </button>
              <button
                type="button"
                className="danger"
                disabled={busyAction === "database"}
                onClick={() => {
                  setDatabaseAction("delete");
                  setDatabaseConfirm("");
                }}
              >
                Delete database
              </button>
            </div>
            {databaseAction ? (
              <div className="database-confirm">
                <p>
                  This cannot be undone. Type <strong>{databaseAction === "reset" ? "RESET" : "DELETE"}</strong> to
                  confirm.
                </p>
                <div className="form-row">
                  <input
                    value={databaseConfirm}
                    onChange={(event) => setDatabaseConfirm(event.target.value)}
                    placeholder={databaseAction === "reset" ? "RESET" : "DELETE"}
                    aria-label="Database confirmation"
                  />
                  <button
                    type="button"
                    className="danger"
                    disabled={busyAction === "database"}
                    onClick={runDatabaseAction}
                  >
                    {busyAction === "database" ? <span className="spinner" aria-hidden="true" /> : null}
                    Confirm
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    disabled={busyAction === "database"}
                    onClick={() => {
                      setDatabaseAction(null);
                      setDatabaseConfirm("");
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}
          </section>
          </>
        ) : null}
      </main>
      <Celebration ref={celebrationRef} targetRef={levelCardRef} onArrive={handleScoreArrive} />
      {welcomeOpen ? <WelcomeDialog onClose={dismissWelcome} /> : null}
    </div>
  );
}
