export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const ACCESS_KEY = "pug-access-token";
const REFRESH_KEY = "pug-refresh-token";
const ACCESS_EXP_KEY = "pug-access-expires";
const REFRESH_EXP_KEY = "pug-refresh-expires";

let pendingRequests = 0;
const busyListeners = new Set();
let refreshPromise = null;

function notifyBusy() {
  for (const listener of busyListeners) listener(pendingRequests);
}

export function subscribeApiBusy(listener) {
  busyListeners.add(listener);
  listener(pendingRequests);
  return () => busyListeners.delete(listener);
}

export function getStoredSession() {
  return {
    accessToken: localStorage.getItem(ACCESS_KEY) || "",
    refreshToken: localStorage.getItem(REFRESH_KEY) || "",
    accessExpiresAt: localStorage.getItem(ACCESS_EXP_KEY) || "",
    refreshExpiresAt: localStorage.getItem(REFRESH_EXP_KEY) || "",
  };
}

export function saveSession(session) {
  localStorage.setItem(ACCESS_KEY, session.accessToken || "");
  localStorage.setItem(REFRESH_KEY, session.refreshToken || "");
  localStorage.setItem(ACCESS_EXP_KEY, session.accessExpiresAt || "");
  localStorage.setItem(REFRESH_EXP_KEY, session.refreshExpiresAt || "");
}

export function clearSession() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(ACCESS_EXP_KEY);
  localStorage.removeItem(REFRESH_EXP_KEY);
}

function accessExpiresSoon() {
  const expiresAt = Date.parse(localStorage.getItem(ACCESS_EXP_KEY) || "");
  return !Number.isFinite(expiresAt) || expiresAt - Date.now() < 15000;
}

async function refreshSession() {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    if (!refreshToken) throw new Error("Not logged in");
    const response = await fetch("/api/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      clearSession();
      throw new Error(data.error || "Not logged in");
    }
    saveSession(data);
    return data;
  })().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

async function request(path, options = {}, retry = true) {
  pendingRequests += 1;
  notifyBusy();
  try {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    const isAuthPath = path.startsWith("/api/auth/");
    if (!isAuthPath && accessExpiresSoon() && localStorage.getItem(REFRESH_KEY)) {
      await refreshSession();
    }
    const accessToken = localStorage.getItem(ACCESS_KEY);
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    const response = await fetch(path, {
      ...options,
      headers,
    });
    const data = await response.json().catch(() => ({}));

    if (response.status === 401 && retry && !isAuthPath && localStorage.getItem(REFRESH_KEY)) {
      await refreshSession();
      return request(path, options, false);
    }

    if (!response.ok) {
      throw new Error(data.error || "Request failed");
    }
    return data;
  } finally {
    pendingRequests = Math.max(0, pendingRequests - 1);
    notifyBusy();
  }
}

export async function restoreSession() {
  const session = getStoredSession();
  if (!session.accessToken && !session.refreshToken) return null;

  try {
    if (session.accessToken && !accessExpiresSoon()) {
      const me = await request("/api/auth/me");
      return me.user;
    }
    if (session.refreshToken) {
      const refreshed = await refreshSession();
      return refreshed.user;
    }
  } catch {
    clearSession();
  }
  return null;
}

export const api = {
  register: async ({ email, password, name }) => {
    const data = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, name }),
    });
    saveSession(data);
    return data.user;
  },
  login: async ({ email, password }) => {
    const data = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    saveSession(data);
    return data.user;
  },
  logout: async () => {
    const refreshToken = localStorage.getItem(REFRESH_KEY) || "";
    try {
      await request("/api/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refreshToken }),
      });
    } finally {
      clearSession();
    }
  },
  profile: () => request(`/api/profile?today=${todayKey()}`),
  markWelcomeSeen: () =>
    request("/api/welcome/seen", {
      method: "POST",
      body: JSON.stringify({ today: todayKey() }),
    }),
  updateProfile: (name) =>
    request("/api/profile", { method: "PATCH", body: JSON.stringify({ name }) }),
  todos: () => request("/api/todos"),
  completedTodos: ({ from, to } = {}) => {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    const query = params.toString();
    return request(`/api/todos/completed${query ? `?${query}` : ""}`);
  },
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
