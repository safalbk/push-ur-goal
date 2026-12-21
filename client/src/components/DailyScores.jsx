import { useEffect, useRef, useState } from "react";
import HorizontalScroll from "./HorizontalScroll";

const VIEWS = [
  ["bar", "Bar chart"],
  ["line", "Line chart"],
  ["numbers", "Numerical"],
];

function formatDay(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function shortDay(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    month: "numeric",
    day: "numeric",
  });
}

function ViewMenu({ view, onChange }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    function onPointerDown(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    }
    function onKeyDown(event) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="view-menu" ref={rootRef}>
      <button
        type="button"
        className="view-menu-button"
        aria-label="Daily scores display options"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Choose how daily scores are shown"
        onClick={() => setOpen((current) => !current)}
      >
        ⋮
      </button>
      {open ? (
        <div className="view-menu-list" role="menu" aria-label="Daily scores display">
          {VIEWS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="menuitemradio"
              aria-checked={view === id}
              className={view === id ? "active" : ""}
              onClick={() => {
                setOpen(false);
                if (view !== id) onChange(id);
              }}
            >
              <span className="view-menu-check" aria-hidden="true">
                {view === id ? "✓" : ""}
              </span>
              {label}
              {view === id ? <span className="view-menu-default">Default</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ChartLabels({ days, slotWidth }) {
  const step = days.length > 14 ? 3 : days.length > 7 ? 2 : 1;
  return (
    <div
      className="score-chart-labels"
      style={{ gridTemplateColumns: `repeat(${days.length}, minmax(${slotWidth}px, 1fr))` }}
    >
      {days.map((day, index) => {
        const show = index === days.length - 1 || (index % step === 0 && days.length - 1 - index >= step);
        return (
          <span key={day.date} title={formatDay(day.date)}>
            {show ? shortDay(day.date) : ""}
          </span>
        );
      })}
    </div>
  );
}

function BarChart({ days }) {
  const max = Math.max(1, ...days.map((day) => day.score));
  const slotWidth = 34;
  const width = Math.max(days.length * slotWidth, slotWidth);

  return (
    <HorizontalScroll className="score-chart-scroll" label="daily score bar chart" startAtEnd>
      <div className="score-chart" style={{ width, minWidth: "100%" }}>
        <div
          className="score-bars"
          style={{ gridTemplateColumns: `repeat(${days.length}, minmax(${slotWidth}px, 1fr))` }}
          role="img"
          aria-label="Daily scores bar chart"
        >
          {days.map((day) => {
            const height = day.score > 0 ? Math.max(4, (day.score / max) * 100) : 0;
            return (
              <div className="score-bar-column" key={day.date} title={`${formatDay(day.date)}: ${day.score}`}>
                <span className="score-chart-value">{day.score}</span>
                <div className="score-bar-track">
                  <div className="score-bar" style={{ height: `${height}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <ChartLabels days={days} slotWidth={slotWidth} />
      </div>
    </HorizontalScroll>
  );
}

function LineChart({ days }) {
  const max = Math.max(1, ...days.map((day) => day.score));
  const slotWidth = 34;
  const height = 180;
  const top = 24;
  const bottom = 12;
  const plotHeight = height - top - bottom;
  const width = Math.max(days.length * slotWidth, slotWidth);
  const columnWidth = width / Math.max(days.length, 1);

  const points = days.map((day, index) => ({
    ...day,
    x: columnWidth * index + columnWidth / 2,
    y: top + plotHeight - (day.score / max) * plotHeight,
  }));

  const line = points.map((point) => `${point.x},${point.y}`).join(" ");
  const area =
    points.length > 0
      ? `${points[0].x},${height - bottom} ${line} ${points[points.length - 1].x},${height - bottom}`
      : "";

  return (
    <HorizontalScroll className="score-chart-scroll" label="daily score line chart" startAtEnd>
      <div className="score-chart" style={{ width, minWidth: "100%" }}>
        <svg
          className="score-line"
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          height={height}
          preserveAspectRatio="none"
          role="img"
          aria-label="Daily scores line chart"
        >
          {[0.25, 0.5, 0.75, 1].map((fraction) => {
            const y = top + plotHeight - fraction * plotHeight;
            return <line key={fraction} className="score-line-grid" x1="0" x2={width} y1={y} y2={y} />;
          })}
          <line className="score-line-grid" x1="0" x2={width} y1={height - bottom} y2={height - bottom} />
          {points.length > 1 ? <polygon className="score-line-area" points={area} /> : null}
          {points.length > 1 ? <polyline className="score-line-path" points={line} /> : null}
        </svg>
        <div
          className="score-line-points"
          style={{ height, gridTemplateColumns: `repeat(${days.length}, minmax(${slotWidth}px, 1fr))` }}
        >
          {points.map((point) => (
            <div className="score-line-point" key={point.date} title={`${formatDay(point.date)}: ${point.score}`}>
              <span className="score-line-dot" style={{ top: point.y }} />
              <span className="score-chart-value score-line-value" style={{ top: Math.max(0, point.y - 22) }}>
                {point.score}
              </span>
            </div>
          ))}
        </div>
        <ChartLabels days={days} slotWidth={slotWidth} />
      </div>
    </HorizontalScroll>
  );
}

export default function DailyScores({ days, view, onViewChange }) {
  const selected = VIEWS.some(([id]) => id === view) ? view : "numbers";

  return (
    <section className="panel">
      <div className="panel-toolbar daily-scores-toolbar">
        <h2>Daily scores</h2>
        <ViewMenu view={selected} onChange={onViewChange} />
      </div>

      {selected === "bar" ? <BarChart days={days} /> : null}
      {selected === "line" ? <LineChart days={days} /> : null}
      {selected === "numbers" ? (
        <HorizontalScroll className="day-score-list" label="daily scores" startAtEnd>
          {days.map((day) => (
            <div className="day-score" key={day.date}>
              <span className="muted">{formatDay(day.date)}</span>
              <strong>{day.score}</strong>
            </div>
          ))}
        </HorizontalScroll>
      ) : null}
    </section>
  );
}
