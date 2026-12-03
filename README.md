<div align="center">

# 🧠 LifeOS

**Privacy-first personal dashboard, productivity suite, and autonomous AI assistant Chrome extension.**  
Built with Clean Architecture to unify focus timers, knowledge management, financial tracking, and web utilities inside a single New Tab, Popup, and Side Panel experience.

[![Version](https://img.shields.io/badge/Version-1.0.0-0ea5e9.svg)](package.json)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178c6?logo=typescript&logoColor=white)](tsconfig.json)
[![Preact](https://img.shields.io/badge/Preact-10-673ab8?logo=preact&logoColor=white)](package.json)
[![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)](vite.config.ts)

<br>

<img src="screenshots/sidepanel.png" alt="LifeOS Side Panel" width="380" /> <img src="screenshots/popup.png" alt="LifeOS Popup" width="380" />

</div>

---

## ✨ Overview & Features

LifeOS replaces the default browser New Tab and adds a synchronized Popup and Side Panel across **21 modular views**:

- **🎯 Focus & Productivity:**
  - **Pomodoro & Web Audio Synthesizers:** Customizable Focus / Short Break / Long Break timers with circular SVG progress and offline procedural ambient audio (wind, rain, lo-fi vinyl piano, white noise).
  - **Tasks, Routines & Kanban:** Daily focus card, recurring routines, Eisenhower Matrix & drag-and-drop Kanban board, full-screen Calendar, and 84-day GitHub-style habit streak heatmap.
  - **Alarms & Synced Stopwatch:** Multi-alarm manager and live stopwatch synced across tabs and popup.
- **📚 Knowledge, Notes & Study:**
  - **Journal & Cornell Notes:** Rich note cards with one-click `.md` export and AI chat commands.
  - **Wikipedia-Style Study Reader:** Interactive `[[Wikilinks]]`, auto-generated Table of Contents, reading time/word stats, and backlinks infobox.
  - **KPSS Prep & Exam Hall:** Topic checklists, Canvas study charts, AI placement quizzes, and past exam practice (`2009–2021`) with completion date forecasting.
  - **Hifz & SRS Flashcards:** Memorization checklist with Mushaf page viewer, plus Spaced Repetition vocabulary decks (`A1–C1`, `GRE`, Phrasal Verbs, Irregular Verbs).
- **🤖 Companion AI Assistant (New Tab & Side Panel):**
  - **Multimodal & Streaming:** Token-streaming responses, multi-session management, queued messages, `/` command autocomplete, and PDF/image/code attachments via drag-and-drop or `Ctrl+V`.
  - **Extensible Action Registry (`AiFeatureRegistry`):** 10 modular domain actions (tasks, notes, KPSS, stocks, prayer, media, pomodoro, routines, memory, navigation) plus a **DOM Agent** (`/form`, `/post`) for web form filling.
- **📈 Borsa Istanbul (BIST) Portfolio & Strategy:**
  - Live BIST stock & IPO tracking, cash/asset allocation pie chart, realized P/L history, and interactive candlestick charts (`1M`, `3M`, `6M`, `1Y`).
  - 30-day OHLC AI analysis (`stockAiService.ts`), automated sell/alert rules (`stockRuleEngine.ts`: stop-loss, take-profit, trailing stop), and 3-minute background desktop notifications.
- **🎮 Media, Gaming & Developer Hubs:**
  - **Media Vault:** Track movies, series, books, and games with progress metrics, quotes, and JSON export.
  - **Arcade & Free Games:** Built-in HTML5 mini-games (Neon Snake, Knight Runner, Galaxy Defender), local dev iframe runner, hourly Steam/Epic/GOG free-game alerts, and live CC0/open-source game asset feeds.
- **🌐 System, Utilities & Security:**
  - **Network Diagnostics:** User-triggered ping/latency, IPv4 vs IPv6 checks, DNS-over-HTTPS verification, bandwidth test, and copyable Markdown reports.
  - **RSS Reader, City Pulse & Public Jobs:** Background-synced RSS 2.0/Atom reader, cultural events feed with Google Calendar export, and live public job listings.
  - **Digital Detox & Tab Sleeper:** Container-hiding social media feed blocker (X, Instagram, YouTube, TikTok, Facebook), screen-time tracker, and opt-in background tab memory saver.
  - **Hardened & Localized:** DOM XSS escaping, Zod schema validation on backup imports, and EN/TR Proxy-fallback localization.

---

## 🛠️ Tech Stack

| Category | Technologies |
| :--- | :--- |
| **UI & State** | Preact `10`, TypeScript `6`, Zustand `5`, CSS3 |
| **Build & Platform** | Vite `8` (`@preact/preset-vite`), Chrome Extensions Manifest V3 (`newtab`, `popup`, `sidepanel`, `offscreen`) |
| **Data & Rendering** | Zod `4`, `d3-geo`, `topojson-client`, `katex`, `unpdf` |
| **Quality & Testing** | Vitest `4`, ESLint `10`, `typescript-eslint`, custom static/i18n analyzers |

---

## 🚀 Installation & Quick Start

### Prerequisites

- **Node.js** (LTS recommended) and **npm**
- Google Chrome (or Chromium-based browser)

### 1. Install Dependencies & Build

```bash
git clone https://github.com/halilogia/LifeOS.git
cd LifeOS
npm install
npm run build
```

### 2. Load into Chrome

1. Open `chrome://extensions/` in Chrome.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select the generated `dist/` directory.

### Development & Verification Commands

```bash
npm run dev            # Start Vite development server
npm run typecheck      # Run TypeScript type checking (tsc --noEmit)
npm run lint           # Run ESLint across src/
npm run test           # Run Vitest unit test suite
npm run check          # Full pipeline: typecheck, lint, test, build, dead-file & i18n checks
npm run generate:tree  # Regenerate project_tree.md
```

---

## 📁 Project Structure

```text
LifeOS/
├── public/                 # Chrome extension manifest.json & chrome-shim.js
├── src/
│   ├── application/        # Application-layer use cases & orchestrators
│   ├── background/         # MV3 service worker (alarms, notifications, sync)
│   ├── components/         # Shared UI components
│   ├── content/            # Content scripts (Digital Detox & DOM agent)
│   ├── domain/             # Core entities, rules & domain interfaces
│   ├── features/           # Feature modules (21 views)
│   ├── infrastructure/     # Storage, API clients, adapters
│   ├── offscreen/          # Offscreen document for background audio/processing
│   ├── presentation/       # View models & UI state bindings
│   ├── services/           # AI, stock rules, and domain services
│   ├── sidepanel/          # Chrome Side Panel entry
│   ├── types/              # Shared TypeScript definitions
│   ├── utils/              # Helpers, i18n proxy & sanitizers
│   ├── App.tsx             # Main New Tab root
│   └── popup.tsx           # Extension popup root
├── scripts/                # Build fixtures, analyzers, dead-file & i18n checks
├── tests/                  # Vitest test suite
├── newtab.html / popup.html / sidepanel.html / offscreen.html
├── vite.config.ts
└── vitest.config.ts
```

---

## 📚 Documentation & License

- [ARCHITECTURE.md](ARCHITECTURE.md) — Clean Architecture layers & module boundaries
- [DESIGN.md](DESIGN.md) — Visual design system & component guidelines
- [CHANGELOG.md](CHANGELOG.md) — Version history
- [ROADMAP.md](ROADMAP.md) & [TASKS.md](TASKS.md) — Scope, milestones, and active tasks
- [KNOWLEDGE.md](KNOWLEDGE.md) — Engineering notes & invariants

Licensed under the **GNU General Public License v3.0** — see [LICENSE](LICENSE) for details.
