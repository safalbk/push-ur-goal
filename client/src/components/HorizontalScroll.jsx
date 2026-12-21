import { useCallback, useEffect, useRef, useState } from "react";

export default function HorizontalScroll({
  children,
  className = "",
  label = "content",
  startAtEnd = false,
}) {
  const trackRef = useRef(null);
  const userMoved = useRef(false);
  const [edges, setEdges] = useState({ left: false, right: false });

  const update = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 2;
    const right = max - el.scrollLeft > 2;
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return undefined;

    const showLatest = () => {
      if (startAtEnd && !userMoved.current) {
        el.scrollTo({ left: el.scrollWidth, behavior: "instant" });
      }
      update();
    };

    showLatest();

    const markUserMove = () => {
      userMoved.current = true;
    };

    el.addEventListener("scroll", update, { passive: true });
    el.addEventListener("wheel", markUserMove, { passive: true });
    el.addEventListener("pointerdown", markUserMove, { passive: true });
    el.addEventListener("touchstart", markUserMove, { passive: true });
    const observer = new ResizeObserver(showLatest);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);

    return () => {
      el.removeEventListener("scroll", update);
      el.removeEventListener("wheel", markUserMove);
      el.removeEventListener("pointerdown", markUserMove);
      el.removeEventListener("touchstart", markUserMove);
      observer.disconnect();
    };
  }, [update, startAtEnd]);

  function scrollByPage(direction) {
    const el = trackRef.current;
    if (!el) return;
    userMoved.current = true;
    const distance = Math.max(160, el.clientWidth * 0.75);
    el.scrollBy({ left: direction * distance, behavior: "smooth" });
  }

  const scrollable = edges.left || edges.right;

  return (
    <div
      className={[
        "hscroll",
        scrollable ? "is-scrollable" : "",
        edges.left ? "can-left" : "",
        edges.right ? "can-right" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {scrollable ? (
        <div className="hscroll-controls">
          <button
            type="button"
            className="hscroll-btn"
            aria-label={`Scroll ${label} left`}
            disabled={!edges.left}
            onClick={() => scrollByPage(-1)}
          >
            ‹
          </button>
          <button
            type="button"
            className="hscroll-btn"
            aria-label={`Scroll ${label} right`}
            disabled={!edges.right}
            onClick={() => scrollByPage(1)}
          >
            ›
          </button>
        </div>
      ) : null}
      <div className="hscroll-viewport">
        <div ref={trackRef} className={`hscroll-track ${className}`.trim()}>
          {children}
        </div>
      </div>
    </div>
  );
}
