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

---

## Login (Email OTP) & Cloud Save — Supabase setup

GenEx can require login with an email one-time code and save each user's data separately in the cloud. If you leave `config.js` empty the app runs in plain offline mode (no login).

1. Create a free project at supabase.com (pick the Mumbai region for Indian users).
2. **SQL Editor** → paste everything from `supabase/setup.sql` → Run.
3. **Authentication → Email Templates** → edit **Magic Link** (and **Confirm signup**) and put the code in the body, e.g. `<h2>Your GenEx code</h2><p>{{ .Token }}</p>`. Without `{{ .Token }}` users get a link, not a code.
4. **Project Settings → API**: copy the Project URL and the `anon` / publishable key into `config.js`. (Never the `service_role` key.)
5. Before real users: **Authentication → SMTP Settings** → add your own SMTP (Resend, Brevo, etc.). The built-in sender is only for testing and has a very low email limit.
6. **Authentication → URL Configuration**: set Site URL to your GitHub Pages address.

---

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

## How to Deploy (Free — GitHub Pages)

1. Create a repo on github.com (name it `genex-app`, set Public)
2. Run in terminal:
   ```bash
   git init
   git add .
   git commit -m "feat: GenEx v1"
   git remote add origin https://github.com/YOUR_USERNAME/genex-app.git
   git branch -M main
   git push -u origin main
   ```
3. Go to repo → Settings → Pages → Source: main / (root) → Save
4. Your live URL: `https://YOUR_USERNAME.github.io/genex-app/download.html`

**Share this link with anyone.** Android users tap "Install App" in Chrome.
iPhone users tap Share → Add to Home Screen in Safari.

---

## How to Update

> Every time you change code, bump `CACHE_NAME` in `sw.js` (`genex-cache-v2` → `v3` …) so installed apps refresh.

```bash
git add .
git commit -m "update: what changed"
git push
```

GitHub Pages auto-deploys in ~30 seconds.

---

## How to Convert to Android APK / Play Store

1. Deploy to GitHub Pages (above)
2. Go to **https://www.pwabuilder.com**
3. Enter your GitHub Pages URL → Package for Stores → Google Play → Generate
4. You get an `.aab` file → upload to Google Play Console ($25 one-time fee)
5. Fill store listing → submit for review → live in 3–7 days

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

## For AI Assistants / Developers Reading This

To deploy this project:

1. This is a **static site** — host on any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages)
2. No build step, no `npm install`, no backend
3. Set document root to the folder containing `index.html`
4. For HTTPS (required for PWA features), use GitHub Pages or Netlify
5. For Android APK generation, use PWABuilder with the HTTPS URL
6. For Play Store, upload the generated `.aab` to Google Play Console

**Netlify drag-and-drop deploy:**
- Go to app.netlify.com/drop
- Drag the entire project folder onto the page
- Done — HTTPS URL in 10 seconds

---

## Made By

Built as a personal finance & productivity app for Indian users.
AI Assistant: **Sia** | App Name: **GenEx**
Currency: Indian Rupee (₹) | Language: English + Hindi-aware categories
