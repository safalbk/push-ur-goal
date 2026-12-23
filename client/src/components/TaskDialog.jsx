import { useEffect, useRef, useState } from "react";

export default function TaskDialog({
  heading,
  task,
  readOnly = false,
  onClose,
  onSubmit,
  onToggleComplete,
  submitLabel = "Create task",
}) {
  const [text, setText] = useState(task?.title || "");
  const [points, setPoints] = useState(task?.points != null ? String(task.points) : "");
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const textRef = useRef(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    if (!readOnly) textRef.current?.focus();
    else dialogRef.current?.focus();

    function onKeyDown(event) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [onClose, readOnly]);

  async function submit(event) {
    event.preventDefault();
    if (readOnly || !text.trim() || saving) return;
    setSaving(true);
    try {
      await onSubmit(text.trim(), points);
    } finally {
      setSaving(false);
    }
  }

  async function toggleComplete(event) {
    if (!onToggleComplete || toggling) return;
    setToggling(true);
    try {
      await onToggleComplete(task, event);
    } finally {
      setToggling(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-dialog-title"
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="modal-head">
          <h2 id="task-dialog-title">{heading}</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <form onSubmit={submit}>
          <label className="field-label" htmlFor="task-dialog-text">
            Task text
          </label>
          {readOnly ? (
            <div id="task-dialog-text" className="task-text-view">
              <label className="task-complete-toggle">
                {toggling ? (
                  <span className="todo-check-busy" aria-label="Updating task">
                    <span className="spinner" aria-hidden="true" />
                  </span>
                ) : (
                  <input
                    type="checkbox"
                    checked={Boolean(task?.completed)}
                    onChange={toggleComplete}
                  />
                )}
                <span>{task?.completed ? "Completed" : "Not completed"}</span>
              </label>
              {task?.title}
              {task?.notes ? <p className="task-notes">{task.notes}</p> : null}
            </div>
          ) : (
            <textarea
              id="task-dialog-text"
              ref={textRef}
              className="task-text-input"
              placeholder="Write the task here"
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={8}
            />
          )}

          <div className="modal-footer">
            {readOnly ? (
              task?.points != null ? <span className="points-pill">{task.points} pts</span> : <span />
            ) : (
              <label className="points-field">
                <span>Points</span>
                <input
                  type="number"
                  min="0"
                  placeholder="Optional"
                  value={points}
                  onChange={(event) => setPoints(event.target.value)}
                />
              </label>
            )}
            <div className="modal-actions">
              <button type="button" className="ghost" onClick={onClose}>
                {readOnly ? "Close" : "Cancel"}
              </button>
              {readOnly ? null : (
                <button className="primary" type="submit" disabled={!text.trim() || saving}>
                  {saving ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      Saving...
                    </>
                  ) : (
                    submitLabel
                  )}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
