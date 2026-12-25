import { useState } from "react";

function TodoNode({ todo, onToggle, onDelete, onAddChild, onView }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [title, setTitle] = useState("");
  const [points, setPoints] = useState("");
  const [busy, setBusy] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const hasChildren = Boolean(todo.children?.length);

  async function runBusy(kind, action) {
    if (busy) return;
    setBusy(kind);
    try {
      await action();
    } finally {
      setBusy("");
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (!title.trim()) return;
    await runBusy("add", async () => {
      await onAddChild(todo.id, title.trim(), points);
      setTitle("");
      setPoints("");
      setOpen(false);
      setExpanded(true);
    });
  }

  return (
    <li>
      <div className="todo-item">
        <div className={`todo-row ${todo.completed ? "done" : ""}`}>
          {hasChildren ? (
            <button
              type="button"
              className="todo-collapse"
              aria-expanded={expanded}
              aria-label={expanded ? `Collapse ${todo.title}` : `Expand ${todo.title}`}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? "▾" : "▸"}
            </button>
          ) : (
            <span className="todo-collapse-spacer" aria-hidden="true" />
          )}
          {busy === "toggle" ? (
            <span className="todo-check-busy" aria-label="Updating todo">
              <span className="spinner" aria-hidden="true" />
            </span>
          ) : (
            <input
              className="todo-check"
              type="checkbox"
              checked={todo.completed}
              disabled={Boolean(busy)}
              aria-label={todo.completed ? `Mark ${todo.title} not completed` : `Mark ${todo.title} completed`}
              onChange={(event) => runBusy("toggle", () => onToggle(todo, event))}
            />
          )}
          <button
            type="button"
            className="title title-button"
            onClick={() => onView(todo)}
            title="View todo text"
          >
            {todo.title}
          </button>
          {todo.points != null ? <span className="points-pill">{todo.points} pts</span> : null}
          <div className="todo-actions">
            <button type="button" disabled={Boolean(busy)} onClick={() => setOpen((value) => !value)}>
              + subtask
            </button>
            {confirmDelete ? null : (
              <button type="button" disabled={Boolean(busy)} onClick={() => setConfirmDelete(true)}>
                delete
              </button>
            )}
          </div>
        </div>
        {confirmDelete ? (
          <div className="todo-delete-confirm">
            <p>{todo.children?.length ? "Delete this todo and its subtasks?" : "Delete this todo?"}</p>
            <div className="todo-delete-confirm-actions">
              <button
                type="button"
                className="danger"
                disabled={Boolean(busy)}
                aria-busy={busy === "delete"}
                onClick={() =>
                  runBusy("delete", async () => {
                    await onDelete(todo.id);
                    setConfirmDelete(false);
                  })
                }
              >
                {busy === "delete" ? <span className="spinner" aria-hidden="true" /> : null}
                Confirm delete
              </button>
              <button
                type="button"
                className="ghost"
                disabled={Boolean(busy)}
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}
        {open ? (
          <form className="subtask-form" onSubmit={submit}>
            <input
              className="inline-input"
              placeholder="Subtask title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              disabled={busy === "add"}
            />
            <input
              className="inline-input"
              type="number"
              min="0"
              placeholder="Points"
              value={points}
              onChange={(event) => setPoints(event.target.value)}
              disabled={busy === "add"}
            />
            <button className="primary" type="submit" disabled={busy === "add"} aria-busy={busy === "add"}>
              {busy === "add" ? <span className="spinner" aria-hidden="true" /> : null}
              Add
            </button>
          </form>
        ) : null}
      </div>
      {hasChildren && expanded ? (
        <ul className="todo-children">
          {todo.children.map((child) => (
            <TodoNode
              key={child.id}
              todo={child}
              onToggle={onToggle}
              onDelete={onDelete}
              onAddChild={onAddChild}
              onView={onView}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export default function TodoTree({
  todos,
  onToggle,
  onDelete,
  onAddChild,
  onView,
  emptyMessage = "No todos yet. Create a parent todo, then nest subtasks under it.",
}) {
  if (!todos.length) {
    return <p className="muted">{emptyMessage}</p>;
  }

  return (
    <ul className="todo-tree">
      {todos.map((todo) => (
        <TodoNode
          key={todo.id}
          todo={todo}
          onToggle={onToggle}
          onDelete={onDelete}
          onAddChild={onAddChild}
          onView={onView}
        />
      ))}
    </ul>
  );
}
