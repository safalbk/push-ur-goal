export function toDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseDateKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key, amount) {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + amount);
  return toDateKey(date);
}

export function rangeDates(endKey, days) {
  const dates = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    dates.push(addDays(endKey, -i));
  }
  return dates;
}

export function monthBounds(key) {
  const date = parseDateKey(key);
  const start = toDateKey(new Date(date.getFullYear(), date.getMonth(), 1));
  const end = toDateKey(new Date(date.getFullYear(), date.getMonth() + 1, 0));
  return { start, end };
}

export function isDateKey(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}
