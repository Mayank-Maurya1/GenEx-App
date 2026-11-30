import { formatCurrency } from "./storage.js";

const CATEGORY_KEYWORDS = {
  Food: ["coffee", "tea", "chai", "samosa", "lunch", "dinner", "breakfast", "food", "swiggy", "zomato", "sushi", "pizza", "burger", "ramen", "cafe", "restaurant", "snack", "snacks", "drink", "biryani"],
  "General Store": ["general store", "kirana", "groceries", "grocery", "milk", "bread", "ration", "supermarket", "dmart", "mart", "vegetables"],
  Transport: ["uber", "ola", "rapido", "auto", "rickshaw", "taxi", "cab", "metro", "subway", "bus", "train", "petrol", "fuel", "parking", "flight", "commute"],
  Shopping: ["amazon", "flipkart", "myntra", "clothes", "shoes", "shirt", "jacket", "bag", "book", "electronics", "shopping", "gift"],
  Bills: ["rent", "electricity", "water", "internet", "wifi", "jio", "airtel", "recharge", "phone", "bill", "subscription", "netflix", "spotify", "utility", "utilities"],
  Entertainment: ["movie", "cinema", "pvr", "inox", "concert", "game", "games", "ticket", "tickets", "party"],
  Health: ["gym", "pharmacy", "medical", "medicine", "doctor", "dentist", "yoga", "fitness", "vitamins", "health"],
};

function inferCategory(text) {
  const lower = text.toLowerCase();
  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
    if (words.some((w) => lower.includes(w))) return cat;
  }
  return "Other";
}

function inferTag(text) {
  const lower = text.toLowerCase();
  if (/(bill|rent|tax|budget|bank|invoice|pay|udhar|borrow)/.test(lower)) return "Finance";
  if (/(gym|walk|run|doctor|dentist|health|sleep|meditate)/.test(lower)) return "Health";
  if (/(meeting|email|project|report|client|deck|code|review)/.test(lower)) return "Work";
  return "Personal";
}

function isoOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function tryParseNaturalCommand(input, actions) {
  const text = input.trim();
  const lower = text.toLowerCase();

  // 1. Check for To-Do creation intent
  const todoMatch = text.match(/^(?:add\s+task|new\s+task|task|todo|remind\s+me\s+to|remember\s+to)[:\s-]+(.+)$/i);
  if (todoMatch) {
    let rawTitle = todoMatch[1].trim();
    let priority = "medium";
    if (/\bhigh\s*priority\b|\burgent\b|\bimportant\b/i.test(rawTitle)) priority = "high";
    else if (/\blow\s*priority\b/i.test(rawTitle)) priority = "low";

    let due = isoOffset(0);
    if (/\btomorrow\b/i.test(rawTitle)) due = isoOffset(1);

    const cleanedTitle = rawTitle
      .replace(/\b(high|medium|low)\s*priority\b/gi, "")
      .replace(/\b(today|tomorrow)\b/gi, "")
      .replace(/\s{2,}/g, " ")
      .trim();

    const tag = inferTag(cleanedTitle);
    const todo = actions.addTodo({
      title: cleanedTitle.charAt(0).toUpperCase() + cleanedTitle.slice(1),
      priority,
      tag,
      due,
    });

    return {
      text: `Got it! I added **${todo.title}** to your To-Do list (${priority} priority, tagged *${tag}*, due ${due}).`,
      badge: `✓ Added Task: ${todo.title}`,
    };
  }

  // 2. Check for Expense logging intent (supports ₹, Rs, rupees, $, or spent/paid verb)
  const hasSpendVerb = /\b(spent|paid|bought|cost|expense|log)\b/i.test(lower);
  const currencyMatch = text.match(/(?:₹|rs\.?|inr|\$)\s*(\d+(?:\.\d{1,2})?)/i) || text.match(/(\d+(?:\.\d{1,2})?)\s*(?:rupees|rs\.?|inr)/i);
  const verbAmountMatch = text.match(/\b(?:spent|paid|bought|cost|log)\s+(?:₹|rs\.?|inr|\$)?\s*(\d+(?:\.\d{1,2})?)/i);

  if (currencyMatch || (hasSpendVerb && verbAmountMatch)) {
    const amountStr = (currencyMatch || verbAmountMatch)[1];
    const amount = parseFloat(amountStr);
    if (!isNaN(amount) && amount > 0) {
      let title = text
        .replace(/(?:₹|rs\.?|inr|\$)\s*\d+(?:\.\d{1,2})?/gi, "")
        .replace(/\b\d+(?:\.\d{1,2})?\s*(?:rupees|rs\.?|inr)\b/gi, "")
        .replace(/\b(i\s+)?(spent|paid|bought|for|on|at|log|expense|yesterday|today)\b/gi, " ")
        .replace(/\b\d+(?:\.\d{1,2})?\b/g, "")
        .replace(/\s{2,}/g, " ")
        .trim();

      if (!title) title = "Quick Expense";
      title = title.charAt(0).toUpperCase() + title.slice(1);

      const category = inferCategory(text);
      const date = /\byesterday\b/i.test(lower) ? isoOffset(-1) : isoOffset(0);

      const exp = actions.addExpense({ title, amount, category, date, note: "Logged via Sia" });
      return {
        text: `Logged **${formatCurrency(exp.amount)}** for **${exp.title}** under *${exp.category}* (${exp.date}).`,
        badge: `✓ Logged ${formatCurrency(exp.amount)} · ${exp.category}`,
      };
    }
  }

  return null;
}

export function parseBankMessages(rawText) {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const today = new Date().toISOString().slice(0, 10);
  const parsed = [];

  for (const line of lines) {
    const amountMatch =
      line.match(/(?:₹|Rs\.?|INR|\$|USD)\s*([\d,]+(?:\.\d{1,2})?)/i) ||
      line.match(/([\d,]+(?:\.\d{1,2})?)/);
    if (!amountMatch) continue;
    const amount = parseFloat(amountMatch[1].replace(/,/g, ""));
    if (isNaN(amount) || amount <= 0) continue;

    const isCredit = /\b(credit|credited|received|deposit|deposited|refund|cashback|salary|added)\b/i.test(line);
    const type = isCredit ? "credit" : "debit";

    const inferredCat = type === "credit" ? "Income" : inferCategory(line);
    const isUpiPersonOnly = type === "debit" && inferredCat === "Other" && /\b(upi|to|vpa|@)\b/i.test(line);

    let title = line
      .replace(/(?:₹|Rs\.?|INR|\$|USD)\s*[\d,]+(?:\.\d{1,2})?/gi, "")
      .replace(/\b(your\s+a\/c|account|xx\d+|is|was|with|has\s+been)\b/gi, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (!title) title = type === "credit" ? "Bank Credit" : "Bank Debit";
    if (title.length > 48) title = title.slice(0, 45) + "...";

    parsed.push({
      id: crypto.randomUUID(),
      type,
      amount,
      title,
      category: inferredCat,
      date: today,
      raw: line,
      needsClarification: isUpiPersonOnly,
    });
  }
  return parsed;
}

function buildLocalResponse(input, state) {
  const lower = input.toLowerCase();
  const totalSpent = state.expenses.reduce((s, e) => s + Number(e.amount), 0);
  const remaining = state.budget - totalSpent;
  const pct = state.budget > 0 ? Math.round((totalSpent / state.budget) * 100) : 0;

  const totalCredit = (state.messages || [])
    .filter((m) => m.type === "credit")
    .reduce((s, m) => s + Number(m.amount), 0);
  const totalDebit = (state.messages || [])
    .filter((m) => m.type === "debit")
    .reduce((s, m) => s + Number(m.amount), 0);

  const byCat = {};
  for (const e of state.expenses) {
    byCat[e.category] = (byCat[e.category] || 0) + Number(e.amount);
  }
  const sortedCats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);

  const pendingTodos = state.todos.filter((t) => !t.done);
  const highTodos = pendingTodos.filter((t) => t.priority === "high");

  if (/(where.*spend|spend\s+more|most|top\s+category|which\s+category|money\s+go)/.test(lower)) {
    if (sortedCats.length === 0) {
      return { text: "You haven't logged any expenses yet! Once you add some, I'll show you exactly where your money goes.", badge: null };
    }
    const [topCat, topAmt] = sortedCats[0];
    const topPct = totalSpent > 0 ? Math.round((topAmt / totalSpent) * 100) : 0;
    const breakdown = sortedCats
      .map(([cat, val]) => `- **${cat}**: ${formatCurrency(val)} (${Math.round((val / totalSpent) * 100)}%)`)
      .join("\n");

    return {
      text: `Your highest spending category is **${topCat}** — you spent **${formatCurrency(topAmt)}** there (${topPct}% of your total **${formatCurrency(totalSpent)}**).\n\n**Full Category Breakdown:**\n${breakdown}`,
      badge: `Top: ${topCat}`,
    };
  }

  if (/(credit|debit|sms|message|messages|income)/.test(lower)) {
    const accessNote = state.messagesAccessGranted
      ? "Messages Access is **Granted**."
      : "Messages Access is currently **Off** — grant it in the **Messages (SMS)** tab to scan bank alerts.";
    return {
      text: `${accessNote}\n\n- **Total Credited**: ${formatCurrency(totalCredit)}\n- **Total Debited (from SMS)**: ${formatCurrency(totalDebit)}\n- **Total Monthly Expenses**: ${formatCurrency(totalSpent)} of ${formatCurrency(state.budget)} (${pct}%)`,
      badge: null,
    };
  }

  if (/(spend|spent|summary|budget|expense|how much|money|finance)/.test(lower)) {
    const topLines = sortedCats
      .slice(0, 4)
      .map(([cat, val]) => `- **${cat}**: ${formatCurrency(val)}`)
      .join("\n");

    let advice = "You're pacing comfortably within your budget.";
    if (pct > 100) advice = `⚠ **Budget Alert**: You are **${formatCurrency(Math.abs(remaining))} above** your monthly budget!`;
    else if (pct >= 80) advice = `⚠ **Budget Reminder**: You've used **${pct}%** of your monthly budget. Keep discretionary spending lean.`;

    return {
      text: `Here is your live financial snapshot:\n\n- **Total Spent**: ${formatCurrency(totalSpent)} (${pct}% of ${formatCurrency(state.budget)})\n- **Remaining**: ${formatCurrency(remaining)}\n- **SMS Credit / Debit**: ${formatCurrency(totalCredit)} / ${formatCurrency(totalDebit)}\n\n**Top Categories:**\n${topLines || "- No expenses logged yet"}\n\n${advice}`,
      badge: null,
    };
  }

  if (/(task|todo|focus|pending|do today|priority)/.test(lower)) {
    if (pendingTodos.length === 0) {
      return {
        text: "Your To-Do list is completely clear! You can add a new task anytime by typing `Task: Your task here`.",
        badge: null,
      };
    }
    const list = pendingTodos
      .slice(0, 5)
      .map((t) => `- [${t.priority.toUpperCase()}] **${t.title}** (${t.tag})`)
      .join("\n");
    return {
      text: `You have **${pendingTodos.length} pending task(s)** (${highTodos.length} high priority):\n\n${list}\n\nTip: Pin your top task to the **Focus Timer** in the sidebar for a 25-minute deep work sprint.`,
      badge: null,
    };
  }

  if (/(advice|tip|help|what can you do|hi|hello|hey|sia)/.test(lower)) {
    return {
      text: `Hi! I'm **Sia** — your personal finance, credit/debit & productivity assistant in **GenEx**.\n\nHere's what you can ask me:\n- **See top spending**: *"Where do I spend more?"*\n- **Log expenses**: *"Spent 10 rupees on tea"* or *"Paid ₹120 for auto"*\n- **Check messages**: *"How much credit vs debit?"*\n- **Create tasks**: *"Task: Pay electric bill tomorrow high priority"*`,
      badge: null,
    };
  }

  return {
    text: `I heard: *"${input}"*.\n\nRight now you've spent **${formatCurrency(totalSpent)}** of your **${formatCurrency(state.budget)}** budget and have **${pendingTodos.length} pending tasks**. Ask me \`Where do I spend more?\` or say \`Spent 10 rupees on tea\`!`,
    badge: null,
  };
}

async function callExternalLLM(input, state) {
  const endpoint =
    state.aiProvider === "openrouter"
      ? "https://openrouter.ai/api/v1/chat/completions"
      : "https://api.openai.com/v1/chat/completions";

  const model = state.aiProvider === "openrouter" ? "openai/gpt-4o-mini" : "gpt-4o-mini";
  const totalSpent = state.expenses.reduce((s, e) => s + Number(e.amount), 0);
  const pending = state.todos.filter((t) => !t.done).map((t) => `${t.title} (${t.priority})`).join(", ");

  const systemPrompt = `You are Sia, a concise, helpful personal finance & productivity assistant inside GenEx (an Indian INR expense tracker, SMS credit/debit scanner, borrow/lend tracker, and to-do app).
User context: Monthly budget ${formatCurrency(state.budget)}, Total spent ${formatCurrency(totalSpent)}, Pending tasks: ${pending || "None"}.
Keep answers concise, formatted with simple markdown.`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${state.apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: input },
      ],
      temperature: 0.6,
    }),
  });

  if (!res.ok) throw new Error(`API ${res.status}`);
  const data = await res.json();
  const reply = data?.choices?.[0]?.message?.content;
  if (!reply) throw new Error("Empty response");
  return { text: reply, badge: `✦ ${state.aiProvider.toUpperCase()}` };
}

export async function generateAIReply(input, state, actions) {
  const commandResult = tryParseNaturalCommand(input, actions);
  if (commandResult) return commandResult;

  if (state.aiProvider !== "local" && state.apiKey?.trim()) {
    try {
      return await callExternalLLM(input, state);
    } catch {
      const fallback = buildLocalResponse(input, state);
      return {
        text: `${fallback.text}\n\n*(Note: External API call failed; answered with built-in Sia engine.)*`,
        badge: null,
      };
    }
  }

  return buildLocalResponse(input, state);
}

export function renderMarkdown(md) {
  const escaped = md
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const lines = escaped.split("\n");
  let html = "";
  let inList = false;

  const formatInline = (str) =>
    str
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/`(.+?)`/g, "<code>$1</code>");

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("- ")) {
      if (!inList) {
        html += "<ul>";
        inList = true;
      }
      html += `<li>${formatInline(trimmed.slice(2))}</li>`;
    } else {
      if (inList) {
        html += "</ul>";
        inList = false;
      }
      if (trimmed.length > 0) {
        html += `<p>${formatInline(trimmed)}</p>`;
      }
    }
  }
  if (inList) html += "</ul>";
  return html;
}
