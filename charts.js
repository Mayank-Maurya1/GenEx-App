import { CATEGORY_META, formatCurrency } from "./storage.js";

export function renderDonutChart(containerEl, legendEl, expenses) {
  const totals = {};
  let grandTotal = 0;
  for (const exp of expenses) {
    totals[exp.category] = (totals[exp.category] || 0) + Number(exp.amount);
    grandTotal += Number(exp.amount);
  }

  const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);

  if (grandTotal === 0 || entries.length === 0) {
    containerEl.innerHTML = `<div class="empty-state">No data yet</div>`;
    legendEl.innerHTML = `<div class="empty-state">Log an expense to see breakdown</div>`;
    return;
  }

  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const segments = entries
    .map(([cat, val]) => {
      const pct = val / grandTotal;
      const dash = pct * circumference;
      const color = (CATEGORY_META[cat] || CATEGORY_META.Other).color;
      const circle = `<circle
        cx="84" cy="84" r="${radius}"
        fill="transparent"
        stroke="${color}"
        stroke-width="18"
        stroke-dasharray="${dash} ${circumference - dash}"
        stroke-dashoffset="${-offset}"
        stroke-linecap="butt"
      />`;
      offset += dash;
      return circle;
    })
    .join("");

  containerEl.innerHTML = `
    <svg width="168" height="168" viewBox="0 0 168 168" aria-label="Spending by category">
      <g transform="rotate(-90 84 84)">
        ${segments}
      </g>
      <text x="84" y="79" text-anchor="middle" fill="currentColor" font-size="11" opacity="0.65">TOTAL</text>
      <text x="84" y="98" text-anchor="middle" fill="currentColor" font-size="15" font-weight="600" font-family="JetBrains Mono, monospace">
        ${formatCurrency(grandTotal)}
      </text>
    </svg>
  `;

  legendEl.innerHTML = entries
    .slice(0, 5)
    .map(([cat, val]) => {
      const color = (CATEGORY_META[cat] || CATEGORY_META.Other).color;
      const pct = Math.round((val / grandTotal) * 100);
      return `
        <div class="legend-row">
          <div class="legend-left">
            <span class="legend-dot" style="background:${color}"></span>
            <span>${cat}</span>
          </div>
          <span class="legend-val">${formatCurrency(val)} <small style="opacity:.6">(${pct}%)</small></span>
        </div>
      `;
    })
    .join("");
}

export function renderBarChart(containerEl, pillEl, expenses) {
  const days = [];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", { weekday: "short" });
    days.push({ iso, label, total: 0 });
  }

  for (const exp of expenses) {
    const match = days.find((d) => d.iso === exp.date);
    if (match) match.total += Number(exp.amount);
  }

  const max = Math.max(...days.map((d) => d.total), 10);
  const weekTotal = days.reduce((sum, d) => sum + d.total, 0);
  if (pillEl) pillEl.textContent = formatCurrency(weekTotal);

  containerEl.innerHTML = days
    .map((d) => {
      const heightPct = Math.round((d.total / max) * 100);
      return `
        <div class="bar-col" title="${d.iso}: ${formatCurrency(d.total)}">
          <span class="bar-amt">${d.total > 0 ? `₹${Math.round(d.total)}` : ""}</span>
          <div class="bar-track">
            <div class="bar-fill" style="height: ${heightPct}%"></div>
          </div>
          <span class="bar-label">${d.label}</span>
        </div>
      `;
    })
    .join("");
}
