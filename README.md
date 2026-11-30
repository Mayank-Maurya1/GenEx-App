# GenEx — Smart Expense Tracker, Sia AI & Focus App

> **A fully offline-first Progressive Web App (PWA) for Android, iOS & Windows.**
> Built in pure HTML + CSS + JavaScript. No frameworks, no npm, no build step needed.

---

## What Is GenEx?

**GenEx** is a personal finance and productivity app designed for Indian users.
It tracks your ₹ expenses, scans UPI/bank SMS alerts for Credits and Debits,
lets you manage Borrow & Lend (Udhar), runs a To-Do + Focus Timer, and has
**Sia** — a built-in AI assistant — that tells you exactly where your money goes.

---

## Features

| Feature | Details |
|---------|---------|
| **Sia AI Assistant** | Ask "Where do I spend more?", log expenses in natural language ("Spent 10 rupees on tea"), get budget advice |
| **₹ Expense Tracker** | Log, edit, delete expenses with categories (Food, Kirana, Auto, Bills, etc.) |
| **UPI / SMS Scanner** | Paste bank or UPI messages — auto-separates Credit vs Debit, asks you to name uncategorized UPI payments |
| **Budget Alerts** | Set ₹500–₹50,000 monthly budget; get in-app banner + OS push notifications at 80% and 100% |
| **Borrow & Lend (Udhar)** | Track money borrowed or lent to people, mark as settled |
| **To-Do & Focus Timer** | Priority tasks (High/Medium/Low) with 25-min Pomodoro focus timer |
| **Dual Themes** | Obsidian Velvet (dark) and Alabaster Light (warm cream) |
| **PWA — Installs like an app** | Works offline, installs to home screen on Android/iOS/Windows |
| **Android Share Target** | Share a bank SMS directly to GenEx from any app |
| **OpenAI / OpenRouter support** | Optionally connect your own API key for GPT-powered Sia replies |

---

## Project File Structure

```
genex-app/
├── index.html        ← Main application shell (all views)
├── download.html     ← Public download & portfolio landing page
├── styles.css        ← Full design system (Obsidian + Alabaster themes)
├── app.js            ← App controller, all logic, events, Notification Service
├── ai-engine.js      ← Sia AI: NLP expense parser, spending analyzer, chat
├── storage.js        ← Local state (one slot per user), INR (₹) currency formatting
├── auth.js / auth-ui.js ← Email-OTP login + per-user cloud sync (Supabase)
├── config.js         ← Your Supabase URL + anon key go here
├── supabase/setup.sql← Database table + security rules (run once)
├── vendor/supabase.js← Supabase client library (bundled so the app works offline)
├── charts.js         ← SVG Donut chart + 7-Day bar chart
├── manifest.json     ← PWA manifest (icons, Share Target, theme colour)
├── sw.js             ← Service Worker (offline cache, push notifications)
├── icon.svg          ← App icon (vector)
├── icon-192.png / icon-512.png / icon-maskable-512.png  ← PNG icons for PWABuilder & Play Store
├── privacy.html      ← Privacy policy (required by Play Store)
├── .nojekyll         ← Lets GitHub Pages serve .well-known/ folder
├── README.md         ← This file
└── .gitignore        ← Git ignore rules
```

## How to Run Locally

No install needed. Just Python (already on most systems):

```bash
# Windows PowerShell
python -m http.server 8123 -d "path\to\genex-app"

# macOS / Linux Terminal
cd genex-app && python3 -m http.server 8123
```

Open **http://localhost:8123** in your browser.
Open **http://localhost:8123/download.html** for the install/share page.

---

## How to Download this App.

Your live URL: `https://Mayank-Maurya1.github.io/genex-app/download.html`

**Share this link with anyone.** Android users tap "Install App" in Chrome.
iPhone users tap Share → Add to Home Screen in Safari.

---

## Notification Service (No Twilio / No Backend)

GenEx uses the **Web Push / Notification API** (browser-native, free, no server):
- User clicks "Enable Notifications" in the Messages (SMS) tab
- Browser asks for permission (like WhatsApp)
- GenEx sends OS-level push notifications when budget reaches 80% or 100%
- On Android PWA, these appear in the notification bar

---

## Sia AI — How It Works

Sia is a local NLP engine built into `ai-engine.js`. It:
- Parses natural language: `"Spent 10 rupees on tea"` → logs ₹10 under Food
- Analyses your spending: `"Where do I spend more?"` → category breakdown
- Understands tasks: `"Task: Pay rent tomorrow high priority"` → adds to To-Do
- Optionally uses OpenAI or OpenRouter API if user adds their own key in Settings

---

## Tech Stack

- **Frontend:** Pure HTML5, CSS3, ES Modules (no React, no Vue, no npm)
- **Storage:** localStorage on device + optional Supabase cloud save (per-user, Row Level Security)
- **Charts:** Hand-coded SVG (no Chart.js dependency)
- **AI:** Built-in NLP + optional OpenAI / OpenRouter API
- **PWA:** Web App Manifest + Service Worker
- **Notifications:** Web Notifications API + Service Worker Push

---

## Made By Mayank Maurya

Built as a personal finance & productivity app for Indian users.
AI Assistant: **Sia** | App Name: **GenEx**
Currency: Indian Rupee (₹) | Language: English + Hindi-aware categories
