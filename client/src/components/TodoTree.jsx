import { useState } from "react";

function TodoNode({ todo, onToggle, onDelete, onAddChild, onView }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [points, setPoints] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (!title.trim()) return;
    await onAddChild(todo.id, title.trim(), points);
    setTitle("");
    setPoints("");
    setOpen(false);
  }

  return (
    <li>
      <div className="todo-item">
        <div className={`todo-row ${todo.completed ? "done" : ""}`}>
          <input
            type="checkbox"
            checked={todo.completed}
            onChange={(event) => onToggle(todo, event)}
          />
          <button
            type="button"
            className="title title-button"
            onClick={() => onView(todo)}
            title="View task text"
          >
            {todo.title}
          </button>
          {todo.points != null ? <span className="points-pill">{todo.points} pts</span> : null}
          <div className="todo-actions">
            <button type="button" onClick={() => setOpen((value) => !value)}>
              + subtask
            </button>
            <button type="button" onClick={() => onDelete(todo.id)}>
              delete
            </button>
          </div>
        </div>
        {open ? (
          <form className="subtask-form" onSubmit={submit}>
            <input
              className="inline-input"
              placeholder="Subtask title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <input
              className="inline-input"
              type="number"
              min="0"
              placeholder="Points"
              value={points}
              onChange={(event) => setPoints(event.target.value)}
            />
            <button className="primary" type="submit">
              Add
            </button>
          </form>
        ) : null}
      </div>
      {todo.children?.length ? (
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

export default function TodoTree({ todos, onToggle, onDelete, onAddChild, onView }) {
  if (!todos.length) {
    return <p className="muted">No tasks yet. Create a parent task, then nest subtasks under it.</p>;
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
