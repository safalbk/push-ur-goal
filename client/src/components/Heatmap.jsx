import HorizontalScroll from "./HorizontalScroll";

function levelFor(score, max) {
  if (!score) return 0;
  if (max <= 0) return 1;
  const ratio = score / max;
  if (ratio > 0.75) return 4;
  if (ratio > 0.5) return 3;
  if (ratio > 0.25) return 2;
  return 1;
}

export default function Heatmap({ days }) {
  const max = Math.max(0, ...days.map((day) => day.score));
  const first = days[0] ? new Date(`${days[0].date}T00:00:00`) : new Date();
  const pad = first.getDay();
  const cells = [...Array(pad).fill(null), ...days];

  return (
    <div>
      <HorizontalScroll className="heatmap" label="year score map" startAtEnd>
        {cells.map((day, index) =>
          day ? (
            <div
              key={day.date}
              className={`heat-cell l${levelFor(day.score, max)}`}
              title={`${day.date}: ${day.score} pts`}
            />
          ) : (
            <div key={`pad-${index}`} className="heat-cell" style={{ visibility: "hidden" }} />
          )
        )}
      </HorizontalScroll>
      <div className="legend">
        <span>Less</span>
        <i className="heat-cell" />
        <i className="heat-cell l1" />
        <i className="heat-cell l2" />
        <i className="heat-cell l3" />
        <i className="heat-cell l4" />
        <span>More</span>
      </div>
    </div>
  );
}
