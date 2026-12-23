export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

let pendingRequests = 0;
const busyListeners = new Set();

function notifyBusy() {
  for (const listener of busyListeners) listener(pendingRequests);
}

export function subscribeApiBusy(listener) {
  busyListeners.add(listener);
  listener(pendingRequests);
  return () => busyListeners.delete(listener);
}

async function request(path, options = {}) {
  pendingRequests += 1;
  notifyBusy();
  try {
    const response = await fetch(path, {
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || "Request failed");
    }
    return data;
  } finally {
    pendingRequests = Math.max(0, pendingRequests - 1);
    notifyBusy();
  }
}

export const api = {
  profile: () => request(`/api/profile?today=${todayKey()}`),
  updateProfile: (name) =>
    request("/api/profile", { method: "PATCH", body: JSON.stringify({ name }) }),
  todos: () => request("/api/todos"),
  createTodo: (payload) =>
    request("/api/todos", { method: "POST", body: JSON.stringify(payload) }),
  updateTodo: (id, payload) =>
    request(`/api/todos/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ ...payload, today: todayKey() }),
    }),
  deleteTodo: (id) => request(`/api/todos/${id}`, { method: "DELETE" }),
  activities: () => request("/api/activities"),
  createActivity: (payload) =>
    request("/api/activities", { method: "POST", body: JSON.stringify(payload) }),
  updateActivity: (id, payload) =>
    request(`/api/activities/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteActivity: (id) => request(`/api/activities/${id}`, { method: "DELETE" }),
  toggleActivity: (id, date) =>
    request(`/api/activities/${id}/toggle`, {
      method: "POST",
      body: JSON.stringify({ date, today: todayKey() }),
    }),
  analytics: (range) => request(`/api/analytics?range=${range}&today=${todayKey()}`),
  streaks: () => request(`/api/streaks?today=${todayKey()}`),
  updateSettings: (settings) =>
    request("/api/settings", {
      method: "PATCH",
      body: JSON.stringify(typeof settings === "string" ? { defaultRange: settings } : settings),
    }),
  databaseStats: () => request("/api/database"),
  resetDatabase: () =>
    request("/api/database/reset", {
      method: "POST",
      body: JSON.stringify({ confirm: "RESET" }),
    }),
  deleteDatabase: () =>
    request("/api/database/delete", {
      method: "POST",
      body: JSON.stringify({ confirm: "DELETE" }),
    }),
};
