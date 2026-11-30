import {
  CATEGORY_META,
  createEmptyState,
  createSampleState,
  formatCurrency,
  loadState,
  saveState,
  setSaveHook,
  setStorageUser,
} from "./storage.js";
import {
  authEnabled,
  deleteMyAccount,
  flushCloud,
  onSyncStatus,
  pullCloud,
  scheduleCloudPush,
  signOutUser,
} from "./auth.js";
import { ensureLoggedIn } from "./auth-ui.js";
import { renderBarChart, renderDonutChart } from "./charts.js";
import {
  generateAIReply,
  parseBankMessages,
  renderMarkdown,
  tryParseNaturalCommand,
} from "./ai-engine.js";

let state = createSampleState(); // replaced in boot() once we know who is logged in
let currentView = "overview";
let currentTodoFilter = "all";
let pinnedTaskId = null;

// Focus Timer State
let timerSeconds = 25 * 60;
let timerInterval = null;

const VIEW_META = {
  overview: {
    title: "Overview",
    subtitle: "Your financial pulse, daily focus & AI copilot",
  },
  expenses: {
    title: "Expenses",
    subtitle: "Track spending, categories & export your ledger",
  },
  todos: {
    title: "To-Do & Focus",
    subtitle: "Prioritize tasks and pair them with deep work sprints",
  },
  messages: {
    title: "Messages (SMS)",
    subtitle: "Scan bank & UPI alerts for Credit & Debit tracking and budget reminders",
  },
  borrow: {
    title: "Borrow & Lend",
    subtitle: "Track money you borrowed or someone asked from you (Udhar)",
  },
  ai: {
    title: "Sia",
    subtitle: "Your personal AI — see where you spend more, log ₹ expenses & plan tasks",
  },
};

function showToast(message) {
  const container = document.getElementById("toast-container");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

async function sendOSNotification(title, body) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    if (navigator.serviceWorker?.controller) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, { body, icon: "./icon.svg", badge: "./icon.svg" });
    } else {
      new Notification(title, { body, icon: "./icon.svg" });
    }
  } catch {
    // Ignore notification errors in restricted contexts
  }
}

const actions = {
  addExpense({ title, amount, category, date, note = "" }) {
    const exp = {
      id: crypto.randomUUID(),
      title: title.trim(),
      amount: Number(amount),
      category: category || "Other",
      date: date || new Date().toISOString().slice(0, 10),
      note: note.trim(),
    };
    state.expenses.unshift(exp);
    saveState(state);
    renderAll();
    showToast(`Logged ${formatCurrency(exp.amount)} · ${exp.title}`);
    checkBudgetReminder(true);
    return exp;
  },

  deleteExpense(id) {
    state.expenses = state.expenses.filter((e) => e.id !== id);
    saveState(state);
    renderAll();
  },

  addTodo({ title, priority = "medium", tag = "Personal", due = "" }) {
    const todo = {
      id: crypto.randomUUID(),
      title: title.trim(),
      priority,
      tag,
      due,
      done: false,
    };
    state.todos.unshift(todo);
    saveState(state);
    renderAll();
    showToast(`Added task: ${todo.title}`);
    return todo;
  },

  toggleTodo(id) {
    const todo = state.todos.find((t) => t.id === id);
    if (todo) {
      todo.done = !todo.done;
      saveState(state);
      renderAll();
    }
  },

  deleteTodo(id) {
    state.todos = state.todos.filter((t) => t.id !== id);
    if (pinnedTaskId === id) {
      pinnedTaskId = null;
      updateFocusTaskLabel();
    }
    saveState(state);
    renderAll();
  },

  pinTask(id) {
    pinnedTaskId = id;
    updateFocusTaskLabel();
    showToast("Pinned task to Focus Timer");
  },
};

function applyTheme() {
  document.documentElement.setAttribute("data-theme", state.theme);
  const icon = document.getElementById("theme-icon");
  const label = document.getElementById("theme-label");
  if (state.theme === "obsidian") {
    icon.textContent = "☀";
    label.textContent = "Alabaster Light";
  } else {
    icon.textContent = "☾";
    label.textContent = "Obsidian Velvet";
  }
}

function switchView(viewName) {
  currentView = viewName;
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.getElementById(`view-${viewName}`)?.classList.add("active");

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });

  const meta = VIEW_META[viewName] || VIEW_META.overview;
  document.getElementById("page-title").textContent = meta.title;
  document.getElementById("page-subtitle").textContent = meta.subtitle;

  if (viewName === "ai") {
    document.getElementById("copilot-drawer").classList.remove("open");
  }
  document.getElementById("sidebar").classList.remove("mobile-open");
}

function renderOverview() {
  const totalSpent = state.expenses.reduce((s, e) => s + Number(e.amount), 0);
  const budget = Number(state.budget) || 2000;
  const remaining = budget - totalSpent;
  const pct = Math.min(100, Math.round((totalSpent / budget) * 100));

  document.getElementById("kpi-total-spent").textContent = formatCurrency(totalSpent);
  document.getElementById("kpi-budget-pct").textContent = `${pct}% of budget`;
  document.getElementById("kpi-budget-bar").style.width = `${pct}%`;
  document.getElementById("kpi-budget-amount").textContent = formatCurrency(budget);
  document.getElementById("kpi-remaining").textContent = formatCurrency(remaining);

  const dayOfMonth = new Date().getDate();
  document.getElementById("kpi-daily-avg").textContent = formatCurrency(totalSpent / Math.max(1, dayOfMonth));

  const byCat = {};
  for (const e of state.expenses) byCat[e.category] = (byCat[e.category] || 0) + Number(e.amount);
  const topCat = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0]?.[0] || "—";
  document.getElementById("kpi-top-cat").textContent = topCat;

  const totalTodos = state.todos.length;
  const doneTodos = state.todos.filter((t) => t.done).length;
  const taskPct = totalTodos > 0 ? Math.round((doneTodos / totalTodos) * 100) : 0;
  const highPending = state.todos.filter((t) => !t.done && t.priority === "high").length;

  document.getElementById("kpi-task-ratio").textContent = `${doneTodos} / ${totalTodos}`;
  document.getElementById("kpi-task-pct").textContent = `${taskPct}%`;
  document.getElementById("kpi-task-bar").style.width = `${taskPct}%`;
  document.getElementById("kpi-high-priority").textContent = `${highPending} high priority pending`;

  // Messages Credit / Debit Overview KPI
  const msgs = state.messages || [];
  const totalCredit = msgs.filter((m) => m.type === "credit").reduce((s, m) => s + Number(m.amount), 0);
  const totalDebit = msgs.filter((m) => m.type === "debit").reduce((s, m) => s + Number(m.amount), 0);
  document.getElementById("kpi-msg-access-chip").textContent = state.messagesAccessGranted ? "Access On" : "Access Off";
  document.getElementById("kpi-net-flow").textContent = formatCurrency(totalCredit - totalDebit);
  document.getElementById("kpi-total-credit").textContent = formatCurrency(totalCredit);
  document.getElementById("kpi-total-debit").textContent = formatCurrency(totalDebit);

  renderDonutChart(
    document.getElementById("overview-donut-wrap"),
    document.getElementById("overview-donut-legend"),
    state.expenses
  );
  renderBarChart(
    document.getElementById("overview-bar-wrap"),
    document.getElementById("week-total-pill"),
    state.expenses
  );

  // Recent expenses
  const recentEl = document.getElementById("overview-recent-expenses");
  const recent = state.expenses.slice(0, 4);
  recentEl.innerHTML = recent.length
    ? recent.map((e) => expenseRowHTML(e, false)).join("")
    : `<div class="empty-state">No expenses yet. Click + Add to log one!</div>`;

  // Priority todos
  const todoEl = document.getElementById("overview-priority-todos");
  const pending = state.todos.filter((t) => !t.done).slice(0, 4);
  todoEl.innerHTML = pending.length
    ? pending.map((t) => todoRowHTML(t, false)).join("")
    : `<div class="empty-state">All caught up! Add a task to stay focused.</div>`;
}

function expenseRowHTML(exp, showDelete = true) {
  const meta = CATEGORY_META[exp.category] || CATEGORY_META.Other;
  const clarifyTag = exp.needsClarification ? ` · <strong style="color:var(--indigo)">Needs name/category</strong>` : "";
  return `
    <div class="list-row">
      <div class="row-left">
        <div class="cat-badge">${meta.icon}</div>
        <div style="min-width:0">
          <div class="row-title">${escapeHTML(exp.title)}</div>
          <div class="row-meta">${exp.category} · ${exp.date}${exp.note ? ` · ${escapeHTML(exp.note)}` : ""}${clarifyTag}</div>
        </div>
      </div>
      <div class="row-right">
        <span class="row-amount">-${formatCurrency(exp.amount)}</span>
        ${
          showDelete
            ? `<button class="icon-edit" data-edit-exp="${exp.id}" title="Edit Expense">✎</button>
               <button class="icon-del" data-del-exp="${exp.id}" title="Delete">✕</button>`
            : ""
        }
      </div>
    </div>
  `;
}

function todoRowHTML(todo, showActions = true) {
  return `
    <div class="list-row ${todo.done ? "todo-done" : ""}">
      <div class="row-left">
        <button class="todo-check ${todo.done ? "checked" : ""}" data-toggle-todo="${todo.id}" aria-label="Toggle task">
          ${todo.done ? "✓" : ""}
        </button>
        <div style="min-width:0">
          <div class="row-title">${escapeHTML(todo.title)}</div>
          <div class="row-meta">${todo.tag}${todo.due ? ` · Due ${todo.due}` : ""}</div>
        </div>
      </div>
      <div class="row-right">
        <span class="priority-pill prio-${todo.priority}">${todo.priority}</span>
        ${
          showActions
            ? `<button class="btn-xs btn-ghost" data-pin-todo="${todo.id}" title="Pin to Focus Timer">⏱</button>
               <button class="icon-del" data-del-todo="${todo.id}" title="Delete">✕</button>`
            : ""
        }
      </div>
    </div>
  `;
}

function renderExpensesView() {
  const query = document.getElementById("exp-search").value.toLowerCase().trim();
  const cat = document.getElementById("exp-filter-cat").value;

  const filtered = state.expenses.filter((e) => {
    const matchCat = cat === "All" || e.category === cat;
    const matchQ = !query || e.title.toLowerCase().includes(query) || (e.note || "").toLowerCase().includes(query);
    return matchCat && matchQ;
  });

  const sum = filtered.reduce((s, e) => s + Number(e.amount), 0);
  document.getElementById("ledger-summary").textContent = `${filtered.length} transaction(s) · ${formatCurrency(sum)}`;

  const listEl = document.getElementById("expense-ledger-list");
  listEl.innerHTML = filtered.length
    ? filtered.map((e) => expenseRowHTML(e, true)).join("")
    : `<div class="empty-state">No matching expenses found.</div>`;
}

function renderTodosView() {
  const filtered = state.todos.filter((t) => {
    if (currentTodoFilter === "pending") return !t.done;
    if (currentTodoFilter === "completed") return t.done;
    return true;
  });

  const listEl = document.getElementById("todo-full-list");
  listEl.innerHTML = filtered.length
    ? filtered.map((t) => todoRowHTML(t, true)).join("")
    : `<div class="empty-state">No tasks in this view.</div>`;
}

function renderChats() {
  const containers = [
    document.getElementById("ai-full-messages"),
    document.getElementById("ai-drawer-messages"),
  ];

  const html = state.chatHistory
    .map((msg) => {
      if (msg.role === "user") {
        return `<div class="msg msg-user">${escapeHTML(msg.text)}</div>`;
      }
      const badge = msg.badge ? `<div class="action-badge">${escapeHTML(msg.badge)}</div>` : "";
      return `<div class="msg msg-ai">${renderMarkdown(msg.text)}${badge}</div>`;
    })
    .join("");

  for (const el of containers) {
    if (!el) continue;
    el.innerHTML = html;
    el.scrollTop = el.scrollHeight;
  }

  const modeLabel =
    state.aiProvider === "local"
      ? "Smart Local Engine · Offline & Instant"
      : `${state.aiProvider.toUpperCase()} Connected · Live Mode`;
  document.getElementById("ai-mode-status").textContent = modeLabel;
  document.getElementById("drawer-ai-status").textContent = state.aiProvider === "local" ? "Built-in Engine" : state.aiProvider.toUpperCase();
}

function renderMessagesView() {
  const granted = !!state.messagesAccessGranted;
  document.getElementById("grant-msg-access-btn").hidden = granted;
  document.getElementById("revoke-msg-access-btn").hidden = !granted;
  document.getElementById("msg-permission-desc").textContent = granted
    ? "Messages Access is active. GenEx can scan transaction alerts to track Credit vs Debit and alert you if you exceed your monthly budget."
    : "Grant GenEx permission to scan bank & transaction messages so it can automatically separate Credits and Debits and warn you before you exceed your monthly budget.";

  const msgs = state.messages || [];
  const credits = msgs.filter((m) => m.type === "credit");
  const debits = msgs.filter((m) => m.type === "debit");
  const totalCredit = credits.reduce((s, m) => s + Number(m.amount), 0);
  const totalDebit = debits.reduce((s, m) => s + Number(m.amount), 0);

  document.getElementById("msg-total-credit").textContent = formatCurrency(totalCredit);
  document.getElementById("msg-total-debit").textContent = formatCurrency(totalDebit);
  document.getElementById("msg-credit-count").textContent = `${credits.length} credit message(s)`;
  document.getElementById("msg-debit-count").textContent = `${debits.length} debit message(s)`;
  document.getElementById("msg-net-balance").textContent = formatCurrency(totalCredit - totalDebit);

  const totalSpent = state.expenses.reduce((s, e) => s + Number(e.amount), 0);
  const budget = Number(state.budget) || 2000;
  document.getElementById("msg-budget-status").textContent =
    totalSpent > budget
      ? `Over budget by ${formatCurrency(totalSpent - budget)}`
      : `${formatCurrency(budget - totalSpent)} left in monthly budget`;

  document.getElementById("msg-ledger-summary").textContent = `${msgs.length} message(s) scanned`;
  const listEl = document.getElementById("messages-ledger-list");
  listEl.innerHTML = msgs.length
    ? msgs
        .map(
          (m) => `
      <div class="list-row">
        <div class="row-left">
          <div class="cat-badge">${m.type === "credit" ? "↙" : "↗"}</div>
          <div style="min-width:0">
            <div class="row-title">${escapeHTML(m.title)}</div>
            <div class="row-meta">${m.type.toUpperCase()} · ${m.category} · ${m.date}</div>
          </div>
        </div>
        <div class="row-right">
          <span class="row-amount ${m.type === "credit" ? "text-sage" : "text-amber"}">
            ${m.type === "credit" ? "+" : "-"}${formatCurrency(m.amount)}
          </span>
        </div>
      </div>`
        )
        .join("")
    : `<div class="empty-state">No messages scanned yet. Grant access and paste bank SMS or click "Sync Sample Bank SMS".</div>`;
}

function checkBudgetReminder(notifyToast = false) {
  const totalSpent = state.expenses.reduce((s, e) => s + Number(e.amount), 0);
  const budget = Number(state.budget) || 2000;
  const pct = budget > 0 ? Math.round((totalSpent / budget) * 100) : 0;

  const banner = document.getElementById("budget-alert-banner");
  const titleEl = document.getElementById("budget-banner-title");
  const textEl = document.getElementById("budget-banner-text");

  if (totalSpent > budget) {
    banner.hidden = false;
    banner.classList.add("over-budget");
    titleEl.textContent = `Over Monthly Budget (${pct}%)`;
    textEl.textContent = `Reminder: You have spent ${formatCurrency(totalSpent)}, which is ${formatCurrency(totalSpent - budget)} above your ${formatCurrency(budget)} monthly budget.`;
    if (notifyToast) {
      showToast(`⚠ Over Budget! You exceeded ${formatCurrency(budget)}`);
      sendOSNotification("GenEx Budget Alert", `You spent ${formatCurrency(totalSpent)}, exceeding your ${formatCurrency(budget)} budget!`);
    }
  } else if (pct >= 80) {
    banner.hidden = false;
    banner.classList.remove("over-budget");
    titleEl.textContent = `Approaching Monthly Budget (${pct}%)`;
    textEl.textContent = `Reminder: You have used ${formatCurrency(totalSpent)} of ${formatCurrency(budget)}. Only ${formatCurrency(budget - totalSpent)} remaining.`;
    if (notifyToast) {
      showToast(`⚠ Budget Reminder: ${pct}% of monthly budget used`);
      sendOSNotification("GenEx Budget Reminder", `You have used ${pct}% (${formatCurrency(totalSpent)}) of your monthly budget.`);
    }
  } else {
    banner.hidden = true;
    banner.classList.remove("over-budget");
  }
}

function renderBorrowView() {
  const borrows = state.borrows || [];
  const activeOwe = borrows.filter((b) => b.type === "borrowed" && !b.settled);
  const activeLent = borrows.filter((b) => b.type === "lent" && !b.settled);

  const totalOwe = activeOwe.reduce((s, b) => s + Number(b.amount), 0);
  const totalLent = activeLent.reduce((s, b) => s + Number(b.amount), 0);

  document.getElementById("borrow-total-owe").textContent = formatCurrency(totalOwe);
  document.getElementById("borrow-total-lent").textContent = formatCurrency(totalLent);
  document.getElementById("borrow-owe-count").textContent = `${activeOwe.length} active entry(s)`;
  document.getElementById("borrow-lent-count").textContent = `${activeLent.length} active entry(s)`;
  document.getElementById("borrow-ledger-summary").textContent = `${borrows.length} total entry(s)`;

  const listEl = document.getElementById("borrow-ledger-list");
  listEl.innerHTML = borrows.length
    ? borrows
        .map(
          (b) => `
      <div class="list-row ${b.settled ? "todo-done" : ""}">
        <div class="row-left">
          <button class="todo-check ${b.settled ? "checked" : ""}" data-toggle-borrow="${b.id}" title="Mark Settled">
            ${b.settled ? "✓" : ""}
          </button>
          <div style="min-width:0">
            <div class="row-title">${escapeHTML(b.person)}</div>
            <div class="row-meta">${b.type === "borrowed" ? "You borrowed" : "Asked from you"} · ${b.date}${b.note ? ` · ${escapeHTML(b.note)}` : ""}</div>
          </div>
        </div>
        <div class="row-right">
          <span class="row-amount ${b.type === "lent" ? "text-sage" : "text-amber"}">${formatCurrency(b.amount)}</span>
          <button class="icon-del" data-del-borrow="${b.id}" title="Delete">✕</button>
        </div>
      </div>`
        )
        .join("")
    : `<div class="empty-state">No borrow or lend entries yet.</div>`;
}

function checkUncategorizedExpenses() {
  const uncat = state.expenses.filter((e) => e.needsClarification);
  const banner = document.getElementById("clarify-banner");
  if (uncat.length === 0) {
    banner.hidden = true;
    return;
  }
  const first = uncat[0];
  banner.hidden = false;
  document.getElementById("clarify-banner-title").textContent = `Where did you spend ${formatCurrency(first.amount)}? (${uncat.length} pending)`;
  document.getElementById("clarify-banner-text").textContent = `"${first.title}" was detected without a clear category. Name what you bought (e.g., Tea, General Store).`;
}

function openClarifyModal(exp) {
  if (!exp) return;
  document.getElementById("clarify-exp-id").value = exp.id;
  document.getElementById("clarify-prompt-desc").textContent = `You paid ${formatCurrency(exp.amount)} ("${exp.title}"). Please write where you spent this money (e.g., Tea) and choose a category.`;
  document.getElementById("clarify-exp-title").value = "";
  document.getElementById("clarify-exp-category").value = "Food";
  document.getElementById("clarify-modal").hidden = false;
  document.getElementById("clarify-exp-title").focus();
}

function renderBadges() {
  document.getElementById("nav-expense-count").textContent = state.expenses.length;
  document.getElementById("nav-todo-count").textContent = state.todos.filter((t) => !t.done).length;
  document.getElementById("nav-msg-status").textContent = state.messagesAccessGranted ? "On" : "Off";
  document.getElementById("nav-borrow-count").textContent = (state.borrows || []).filter((b) => !b.settled).length;
}

function renderAll() {
  renderBadges();
  renderOverview();
  renderExpensesView();
  renderTodosView();
  renderMessagesView();
  renderBorrowView();
  renderChats();
  checkBudgetReminder(false);
  checkUncategorizedExpenses();
}

async function handleAIChatSubmit(text) {
  const trimmed = text.trim();
  if (!trimmed) return;

  state.chatHistory.push({ role: "user", text: trimmed });
  renderChats();

  const reply = await generateAIReply(trimmed, state, actions);
  state.chatHistory.push({ role: "ai", text: reply.text, badge: reply.badge });
  saveState(state);
  renderChats();
}

function updateFocusTaskLabel() {
  const label = document.getElementById("focus-active-task");
  const task = state.todos.find((t) => t.id === pinnedTaskId);
  label.textContent = task ? task.title : "No task pinned";
}

function updateTimerDisplay() {
  const mins = String(Math.floor(timerSeconds / 60)).padStart(2, "0");
  const secs = String(timerSeconds % 60).padStart(2, "0");
  document.getElementById("sidebar-timer-display").textContent = `${mins}:${secs}`;
}

function toggleTimer() {
  const btn = document.getElementById("timer-toggle-btn");
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
    btn.textContent = "Start";
    return;
  }
  btn.textContent = "Pause";
  timerInterval = setInterval(() => {
    timerSeconds--;
    updateTimerDisplay();
    if (timerSeconds <= 0) {
      clearInterval(timerInterval);
      timerInterval = null;
      btn.textContent = "Start";
      timerSeconds = 25 * 60;
      updateTimerDisplay();
      showToast("Focus sprint complete! Great job.");
    }
  }, 1000);
}

function exportCSV() {
  const headers = ["Date", "Title", "Category", "Amount", "Note"];
  const rows = state.expenses.map((e) => [
    e.date,
    `"${(e.title || "").replace(/"/g, '""')}"`,
    e.category,
    e.amount,
    `"${(e.note || "").replace(/"/g, '""')}"`,
  ]);
  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `genex-expenses-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("Exported expenses CSV");
}

function escapeHTML(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function initEvents() {
  // Navigation
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.querySelectorAll("[data-goto]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.goto));
  });

  document.getElementById("overview-add-expense-btn").addEventListener("click", () => {
    switchView("expenses");
    document.getElementById("exp-title").focus();
  });

  document.getElementById("overview-add-todo-btn").addEventListener("click", () => {
    switchView("todos");
    document.getElementById("todo-title").focus();
  });

  // Mobile Menu
  document.getElementById("mobile-menu-btn").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("mobile-open");
  });

  // Theme Toggle
  document.getElementById("theme-toggle-btn").addEventListener("click", () => {
    state.theme = state.theme === "obsidian" ? "alabaster" : "obsidian";
    saveState(state);
    applyTheme();
  });

  // Copilot Drawer
  document.getElementById("toggle-copilot-btn").addEventListener("click", () => {
    if (currentView === "ai") return;
    document.getElementById("copilot-drawer").classList.toggle("open");
  });
  document.getElementById("close-copilot-btn").addEventListener("click", () => {
    document.getElementById("copilot-drawer").classList.remove("open");
  });

  // Expense Form
  document.getElementById("exp-date").value = new Date().toISOString().slice(0, 10);
  document.getElementById("expense-form").addEventListener("submit", (e) => {
    e.preventDefault();
    actions.addExpense({
      title: document.getElementById("exp-title").value,
      amount: document.getElementById("exp-amount").value,
      category: document.getElementById("exp-category").value,
      date: document.getElementById("exp-date").value,
      note: document.getElementById("exp-note").value,
    });
    e.target.reset();
    document.getElementById("exp-date").value = new Date().toISOString().slice(0, 10);
  });

  document.getElementById("exp-search").addEventListener("input", renderExpensesView);
  document.getElementById("exp-filter-cat").addEventListener("change", renderExpensesView);
  document.getElementById("export-csv-btn").addEventListener("click", exportCSV);

  // Todo Form & Filters
  document.getElementById("todo-form").addEventListener("submit", (e) => {
    e.preventDefault();
    actions.addTodo({
      title: document.getElementById("todo-title").value,
      priority: document.getElementById("todo-priority").value,
      tag: document.getElementById("todo-tag").value,
      due: document.getElementById("todo-due").value,
    });
    e.target.reset();
  });

  document.getElementById("todo-filter-tabs").addEventListener("click", (e) => {
    const btn = e.target.closest(".tab-pill");
    if (!btn) return;
    currentTodoFilter = btn.dataset.filter;
    document.querySelectorAll(".tab-pill").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    renderTodosView();
  });

  document.getElementById("clear-completed-btn").addEventListener("click", () => {
    state.todos = state.todos.filter((t) => !t.done);
    saveState(state);
    renderAll();
    showToast("Cleared completed tasks");
  });

  // Delegated list actions (edit/delete expense, toggle/delete/pin todo, borrow/lend, prompt chips)
  document.addEventListener("click", (e) => {
    const editExp = e.target.closest("[data-edit-exp]");
    if (editExp) {
      const exp = state.expenses.find((x) => x.id === editExp.dataset.editExp);
      if (exp) {
        document.getElementById("edit-exp-id").value = exp.id;
        document.getElementById("edit-exp-title").value = exp.title;
        document.getElementById("edit-exp-amount").value = exp.amount;
        document.getElementById("edit-exp-category").value = exp.category;
        document.getElementById("edit-exp-date").value = exp.date;
        document.getElementById("edit-exp-note").value = exp.note || "";
        document.getElementById("edit-expense-modal").hidden = false;
      }
      return;
    }

    const delExp = e.target.closest("[data-del-exp]");
    if (delExp) return actions.deleteExpense(delExp.dataset.delExp);

    const togTodo = e.target.closest("[data-toggle-todo]");
    if (togTodo) return actions.toggleTodo(togTodo.dataset.toggleTodo);

    const delTodo = e.target.closest("[data-del-todo]");
    if (delTodo) return actions.deleteTodo(delTodo.dataset.delTodo);

    const pinTodo = e.target.closest("[data-pin-todo]");
    if (pinTodo) return actions.pinTask(pinTodo.dataset.pinTodo);

    const togBorrow = e.target.closest("[data-toggle-borrow]");
    if (togBorrow) {
      const item = (state.borrows || []).find((b) => b.id === togBorrow.dataset.toggleBorrow);
      if (item) {
        item.settled = !item.settled;
        saveState(state);
        renderAll();
      }
      return;
    }

    const delBorrow = e.target.closest("[data-del-borrow]");
    if (delBorrow) {
      state.borrows = (state.borrows || []).filter((b) => b.id !== delBorrow.dataset.delBorrow);
      saveState(state);
      renderAll();
      return;
    }

    const presetBtn = e.target.closest(".preset-chip");
    if (presetBtn) {
      document.getElementById("setting-budget").value = presetBtn.dataset.budget;
      return;
    }

    const chip = e.target.closest(".chip-prompt");
    if (chip) return handleAIChatSubmit(chip.dataset.prompt);
  });

  // Edit Expense Modal Submit
  const editModal = document.getElementById("edit-expense-modal");
  document.getElementById("close-edit-exp-modal").addEventListener("click", () => (editModal.hidden = true));
  document.getElementById("cancel-edit-exp-modal").addEventListener("click", () => (editModal.hidden = true));
  document.getElementById("edit-expense-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = document.getElementById("edit-exp-id").value;
    const exp = state.expenses.find((x) => x.id === id);
    if (exp) {
      exp.title = document.getElementById("edit-exp-title").value.trim();
      exp.amount = Number(document.getElementById("edit-exp-amount").value);
      exp.category = document.getElementById("edit-exp-category").value;
      exp.date = document.getElementById("edit-exp-date").value;
      exp.note = document.getElementById("edit-exp-note").value.trim();
      exp.needsClarification = false;
      saveState(state);
      renderAll();
      showToast("Expense updated");
    }
    editModal.hidden = true;
  });

  // Clarify UPI / SMS Expense Modal
  const clarifyModal = document.getElementById("clarify-modal");
  document.getElementById("clarify-banner-btn").addEventListener("click", () => {
    const first = state.expenses.find((e) => e.needsClarification);
    openClarifyModal(first);
  });
  document.getElementById("close-clarify-modal").addEventListener("click", () => (clarifyModal.hidden = true));
  document.getElementById("skip-clarify-btn").addEventListener("click", () => (clarifyModal.hidden = true));
  document.getElementById("clarify-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = document.getElementById("clarify-exp-id").value;
    const exp = state.expenses.find((x) => x.id === id);
    if (exp) {
      exp.title = document.getElementById("clarify-exp-title").value.trim();
      exp.category = document.getElementById("clarify-exp-category").value;
      exp.note = `Clarified (${exp.note || "UPI"})`;
      exp.needsClarification = false;
      saveState(state);
      renderAll();
      showToast(`Categorized as ${exp.title} · ${exp.category}`);
    }
    clarifyModal.hidden = true;
    const nextUncat = state.expenses.find((x) => x.needsClarification);
    if (nextUncat) openClarifyModal(nextUncat);
  });

  // Borrow & Lend Form
  document.getElementById("borrow-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const entry = {
      id: crypto.randomUUID(),
      person: document.getElementById("borrow-person").value.trim(),
      amount: Number(document.getElementById("borrow-amount").value),
      type: document.getElementById("borrow-type").value,
      note: document.getElementById("borrow-note").value.trim(),
      date: new Date().toISOString().slice(0, 10),
      settled: false,
    };
    state.borrows = [entry, ...(state.borrows || [])];
    saveState(state);
    renderAll();
    e.target.reset();
    showToast(`Added ${entry.type === "borrowed" ? "Borrowed" : "Lent"} entry for ${entry.person}`);
  });

  // AI Forms
  document.getElementById("ai-full-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("ai-full-input");
    const val = input.value;
    input.value = "";
    handleAIChatSubmit(val);
  });

  document.getElementById("ai-drawer-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("ai-drawer-input");
    const val = input.value;
    input.value = "";
    handleAIChatSubmit(val);
  });

  const clearChat = () => {
    state.chatHistory = [
      { role: "ai", text: "Started a fresh conversation. How can I help with your budget or tasks?", badge: null },
    ];
    saveState(state);
    renderChats();
  };
  document.getElementById("ai-clear-chat-btn").addEventListener("click", clearChat);
  document.getElementById("drawer-clear-btn").addEventListener("click", clearChat);

  // Focus Timer
  document.getElementById("timer-toggle-btn").addEventListener("click", toggleTimer);
  document.getElementById("timer-reset-btn").addEventListener("click", () => {
    clearInterval(timerInterval);
    timerInterval = null;
    timerSeconds = 25 * 60;
    document.getElementById("timer-toggle-btn").textContent = "Start";
    updateTimerDisplay();
  });

  // Quick Add Modal (Ctrl+K)
  const quickModal = document.getElementById("quick-modal");
  const openQuick = () => {
    quickModal.hidden = false;
    document.getElementById("quick-add-input").focus();
  };
  const closeQuick = () => (quickModal.hidden = true);

  document.getElementById("quick-add-btn").addEventListener("click", openQuick);
  document.getElementById("close-quick-modal").addEventListener("click", closeQuick);
  document.getElementById("cancel-quick-modal").addEventListener("click", closeQuick);
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openQuick();
    }
    if (e.key === "Escape") {
      closeQuick();
      document.getElementById("settings-modal").hidden = true;
    }
  });

  document.getElementById("quick-add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("quick-add-input");
    const val = input.value.trim();
    if (!val) return;
    const parsed = tryParseNaturalCommand(val, actions);
    if (!parsed) {
      // Fallback: treat as a quick task
      actions.addTodo({ title: val, priority: "medium", tag: "Personal" });
    }
    input.value = "";
    closeQuick();
  });

  // Settings Modal
  const settingsModal = document.getElementById("settings-modal");
  const providerSel = document.getElementById("setting-ai-provider");
  const apiKeyField = document.getElementById("api-key-field");

  const openSettings = () => {
    document.getElementById("setting-budget").value = state.budget;
    providerSel.value = state.aiProvider;
    document.getElementById("setting-api-key").value = state.apiKey || "";
    apiKeyField.hidden = providerSel.value === "local";
    settingsModal.hidden = false;
  };

  providerSel.addEventListener("change", () => {
    apiKeyField.hidden = providerSel.value === "local";
  });

  document.getElementById("ai-settings-btn").addEventListener("click", openSettings);
  document.getElementById("edit-budget-btn").addEventListener("click", openSettings);
  document.getElementById("budget-banner-adjust-btn").addEventListener("click", openSettings);
  document.getElementById("close-settings-modal").addEventListener("click", () => (settingsModal.hidden = true));
  document.getElementById("cancel-settings-modal").addEventListener("click", () => (settingsModal.hidden = true));

  // Messages Access Permission & SMS Scanner
  const permModal = document.getElementById("messages-permission-modal");
  const grantMessagesAccess = () => {
    state.messagesAccessGranted = true;
    state.permissionPrompted = true;
    saveState(state);
    permModal.hidden = true;
    renderAll();
    showToast("Messages Access granted for Credit/Debit tracking");
  };
  const denyMessagesAccess = () => {
    state.permissionPrompted = true;
    saveState(state);
    permModal.hidden = true;
  };

  document.getElementById("allow-perm-btn").addEventListener("click", grantMessagesAccess);
  document.getElementById("deny-perm-btn").addEventListener("click", denyMessagesAccess);
  document.getElementById("close-perm-modal").addEventListener("click", denyMessagesAccess);
  document.getElementById("grant-msg-access-btn").addEventListener("click", grantMessagesAccess);
  document.getElementById("revoke-msg-access-btn").addEventListener("click", () => {
    state.messagesAccessGranted = false;
    saveState(state);
    renderAll();
    showToast("Messages Access revoked");
  });

  const notifBtn = document.getElementById("enable-notif-btn");
  const updateNotifBtn = () => {
    if (!("Notification" in window)) {
      notifBtn.textContent = "Notifications Unsupported";
      notifBtn.disabled = true;
      return;
    }
    if (Notification.permission === "granted") {
      notifBtn.textContent = "✓ Notifications Active";
    }
  };
  updateNotifBtn();
  notifBtn.addEventListener("click", async () => {
    if (!("Notification" in window)) return;
    const perm = await Notification.requestPermission();
    updateNotifBtn();
    if (perm === "granted") {
      showToast("Notification Service enabled!");
      sendOSNotification("GenEx Notifications Active", "You will receive alerts when approaching or exceeding your monthly budget.");
    } else {
      showToast("Notification permission was not granted");
    }
  });

  const processScannedMessages = (rawText) => {
    if (!state.messagesAccessGranted) {
      permModal.hidden = false;
      showToast("Please grant Messages Access first");
      return;
    }
    const items = parseBankMessages(rawText);
    if (items.length === 0) {
      showToast("No valid credit/debit amounts found in messages");
      return;
    }
    state.messages = [...items, ...(state.messages || [])];
    let debitCount = 0;
    let creditCount = 0;
    for (const item of items) {
      if (item.type === "debit") {
        debitCount++;
        state.expenses.unshift({
          id: crypto.randomUUID(),
          title: item.title,
          amount: item.amount,
          category: item.category,
          date: item.date,
          note: item.needsClarification ? "UPI SMS · Needs category" : "Synced from SMS",
          needsClarification: !!item.needsClarification,
        });
      } else {
        creditCount++;
      }
    }
    saveState(state);
    renderAll();
    showToast(`Synced ${creditCount} credit(s) & ${debitCount} debit(s)`);
    checkBudgetReminder(true);
    const firstUncat = state.expenses.find((x) => x.needsClarification);
    if (firstUncat) openClarifyModal(firstUncat);
  };

  document.getElementById("sms-scan-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const area = document.getElementById("sms-raw-input");
    processScannedMessages(area.value);
    area.value = "";
  });

  document.getElementById("sync-sample-sms-btn").addEventListener("click", () => {
    const sample = [
      "Your A/C XX42 is credited with Rs.15,000.00 Salary Deposit",
      "Paid Rs.10.00 to Ramesh Kumar via UPI",
      "Debited Rs.180.00 at Metro Rail",
      "Credited Rs.50.00 Cashback Reward",
      "Paid Rs.450.00 Electricity Bill",
    ].join("\n");
    processScannedMessages(sample);
  });

  document.getElementById("clear-messages-btn").addEventListener("click", () => {
    state.messages = [];
    saveState(state);
    renderAll();
    showToast("Cleared scanned messages");
  });

  if (!state.permissionPrompted && !state.messagesAccessGranted) {
    permModal.hidden = false;
  } else {
    const firstUncat = state.expenses.find((x) => x.needsClarification);
    if (firstUncat) openClarifyModal(firstUncat);
  }

  document.getElementById("settings-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const rawBudget = Number(document.getElementById("setting-budget").value) || 10000;
    state.budget = Math.min(50000, Math.max(500, rawBudget));
    state.aiProvider = providerSel.value;
    state.apiKey = document.getElementById("setting-api-key").value.trim();
    saveState(state);
    renderAll();
    settingsModal.hidden = true;
    showToast(`Budget set to ${formatCurrency(state.budget)}`);
  });

  document.getElementById("load-demo-btn").addEventListener("click", () => {
    state = createSampleState();
    saveState(state);
    applyTheme();
    renderAll();
    settingsModal.hidden = true;
    showToast("Sample data loaded");
  });

  document.getElementById("reset-all-btn").addEventListener("click", () => {
    state = { ...createSampleState(), expenses: [], todos: [] };
    saveState(state);
    renderAll();
    settingsModal.hidden = true;
    showToast("Workspace cleared");
  });
}

boot();

// Register Service Worker for PWA & Offline Support
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

// Handle Android/OS Share Target (e.g. sharing a bank/UPI SMS or notification to GenEx)
function handleSharedText() {
const urlParams = new URLSearchParams(window.location.search);
const sharedText = urlParams.get("share_text") || urlParams.get("share_title");
if (sharedText && sharedText.trim()) {
  const items = parseBankMessages(sharedText);
  if (items.length > 0) {
    state.messages = [...items, ...(state.messages || [])];
    for (const item of items) {
      if (item.type === "debit") {
        state.expenses.unshift({
          id: crypto.randomUUID(),
          title: item.title,
          amount: item.amount,
          category: item.category,
          date: item.date,
          note: "Shared to GenEx",
          needsClarification: !!item.needsClarification,
        });
      }
    }
    saveState(state);
    renderAll();
    showToast("Imported shared transaction!");
  }
  window.history.replaceState({}, document.title, window.location.pathname);
}
}

// ---------- Startup: login (if configured) -> load this person's data -> render ----------
async function boot() {
  let user = null;
  try {
    if (authEnabled) {
      user = await ensureLoggedIn();
      setStorageUser(user.id);
      state = loadState();
      await syncFromCloud(user);
      setSaveHook((s) => scheduleCloudPush(user.id, s));
    } else {
      state = loadState();
    }
    applyTheme();
    initEvents();
    updateTimerDisplay();
    renderAll();
    setupAccountUI(user);
    handleSharedText();
  } finally {
    document.body.classList.remove("booting");
  }
}

// Newest copy wins: compare the last-modified time on this device with the cloud copy.
async function syncFromCloud(user) {
  try {
    const row = await pullCloud(user.id);
    const cloud = row && row.data;
    if (cloud && Object.keys(cloud).length && (cloud._modifiedAt || 0) >= (state._modifiedAt || 0)) {
      state = { ...createEmptyState(), ...cloud, apiKey: state.apiKey || "" };
      saveState(state, true);
    } else {
      scheduleCloudPush(user.id, state); // cloud empty or older -> upload this device's data
    }
  } catch {
    // Offline or temporary error: keep working with local data; it syncs on the next save.
  }
}

function setupAccountUI(user) {
  if (!user) return;
  document.getElementById("account-box").hidden = false;
  document.getElementById("account-email").textContent = user.email || "";
  const labels = {
    saving: "Saving…",
    synced: "✓ Saved to your account",
    offline: "Offline — will sync when you're back online",
    error: "Couldn't sync — retrying",
  };
  onSyncStatus((st) => {
    document.getElementById("sync-status").textContent = labels[st] || "";
  });

  document.getElementById("signout-btn").addEventListener("click", async () => {
    const ok = await flushCloud();
    if (!ok && !confirm("Some recent changes haven't synced yet and will be lost if you sign out. Sign out anyway?")) return;
    localStorage.removeItem(`genex_state_v2_${user.id}`);
    await signOutUser();
    location.reload();
  });

  document.getElementById("delete-account-btn").addEventListener("click", async () => {
    if (!confirm("Delete your account and ALL your data permanently? This cannot be undone.")) return;
    try {
      await deleteMyAccount();
      localStorage.removeItem(`genex_state_v2_${user.id}`);
      location.reload();
    } catch {
      showToast("Couldn't delete the account. Check your connection and try again.");
    }
  });
}
