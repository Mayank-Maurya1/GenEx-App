let STORAGE_KEY = "genex_india_state_v1";
let accountMode = false;
let saveHook = null;

// When a person is logged in, every account gets its own storage slot on the device.
export function setStorageUser(userId) {
  STORAGE_KEY = `genex_state_v2_${userId}`;
  accountMode = true;
}
export function setSaveHook(fn) { saveHook = fn; }

export const CATEGORY_META = {
  Food: { icon: "☕", color: "#e8b86d" },
  "General Store": { icon: "🛒", color: "#fb923c" },
  Transport: { icon: "🛺", color: "#818cf8" },
  Bills: { icon: "⚡", color: "#38bdf8" },
  Shopping: { icon: "🛍", color: "#f472b6" },
  Entertainment: { icon: "🎬", color: "#a78bfa" },
  Health: { icon: "🌿", color: "#6ee7b7" },
  Other: { icon: "◎", color: "#9ca3af" },
};

function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function createSampleState() {
  return {
    theme: "obsidian",
    budget: 10000,
    aiProvider: "local",
    apiKey: "",
    messagesAccessGranted: false,
    permissionPrompted: false,
    messages: [],
    borrows: [
      { id: crypto.randomUUID(), person: "Amit Verma", amount: 250, type: "lent", note: "Lunch UPI split", date: todayISO(-1), settled: false },
      { id: crypto.randomUUID(), person: "Priya Nair", amount: 150, type: "borrowed", note: "Auto fare", date: todayISO(-2), settled: false },
    ],
    expenses: [
      { id: crypto.randomUUID(), title: "UPI to Ramesh Kumar", amount: 10, category: "Other", date: todayISO(0), note: "Paid via UPI (Tap edit to name item)", needsClarification: true },
      { id: crypto.randomUUID(), title: "Chai & Samosa", amount: 45, category: "Food", date: todayISO(0), note: "Evening snack", needsClarification: false },
      { id: crypto.randomUUID(), title: "Metro & Auto Ride", amount: 120, category: "Transport", date: todayISO(-1), note: "Office commute", needsClarification: false },
      { id: crypto.randomUUID(), title: "Kirana & Groceries", amount: 640, category: "General Store", date: todayISO(-2), note: "Weekly ration", needsClarification: false },
      { id: crypto.randomUUID(), title: "Jio Fiber & Electricity", amount: 999, category: "Bills", date: todayISO(-3), note: "Monthly bill", needsClarification: false },
      { id: crypto.randomUUID(), title: "Medical & Pharmacy", amount: 310, category: "Health", date: todayISO(-4), note: "Vitamins", needsClarification: false },
    ],
    todos: [
      { id: crypto.randomUUID(), title: "Pay electricity & WiFi bill", priority: "high", tag: "Finance", due: todayISO(0), done: false },
      { id: crypto.randomUUID(), title: "Finish weekly project report", priority: "high", tag: "Work", due: todayISO(0), done: false },
      { id: crypto.randomUUID(), title: "30-minute evening walk", priority: "medium", tag: "Health", due: todayISO(0), done: true },
      { id: crypto.randomUUID(), title: "Collect ₹250 from Amit", priority: "low", tag: "Finance", due: todayISO(1), done: false },
    ],
    chatHistory: [
      {
        role: "ai",
        text: "Namaste! I'm **Sia**, your personal finance & productivity assistant inside **GenEx**.\n\nAsk me things like:\n- *\"Where do I spend more?\"*\n- *\"Spent 10 rupees on tea\"*\n- *\"How much credit vs debit?\"*\n- *\"Remind me to pay rent tomorrow high priority\"*",
        badge: null,
      },
    ],
  };
}

export function createEmptyState() {
  return { ...createSampleState(), borrows: [], expenses: [], todos: [] };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = accountMode ? createEmptyState() : createSampleState();
      saveState(fresh, true);
      return fresh;
    }
    const parsed = JSON.parse(raw);
    return { ...createSampleState(), ...parsed };
  } catch {
    return createSampleState();
  }
}

// silent = true: write locally only (used when loading data that came from the cloud).
export function saveState(state, silent = false) {
  if (!silent) state._modifiedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (!silent && saveHook) saveHook(state);
}

export function formatCurrency(num) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num || 0);
}
