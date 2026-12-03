# 🏛️ Architecture & System Design - LifeOS

> **Not:** Detaylı canlı mimari harita için ayrıca [src/ARCHITECTURE.md](./src/ARCHITECTURE.md) dosyasını inceleyebilirsiniz.

## 📌 1. Project Overview
LifeOS (ZenTodo), Chrome New Tab sayfasını kişisel bir işletim sistemine, odaklanma merkezine, KPSS sınav salonuna, borsa takip ekranına ve yapay zeka çalışma asistanına dönüştüren yüksek performanslı bir Manifest V3 Chrome eklentisidir.

## 🛠️ 2. Technology Stack
- **Framework & UI**: Preact / React 19 + TypeScript + Vite
- **Styling**: Vanilla CSS (Modular CSS per view, CSS variables, Glassmorphism, Dark Theme)
- **Charts & Maps**: D3.js (`d3-geo`, GeoJSON) + KaTeX (Mathematical rendering)
- **State Management**: Custom Hook Layer + Zustand Slices (`pomodoroStore`, `kpssStore`, etc.)
- **Storage Layer**: Chrome Extension Storage API (`chrome.storage.local`, `chrome.storage.sync`, `appDataFolder` Google Drive sync)
- **Testing**: Vitest

## 📐 3. Layered Architecture

```mermaid
flowchart TB
    subgraph UI["🎨 UI View Layer (src/components/)"]
        Views["KpssView, PomodoroView, BistView, DetoxView, CityPulseView, ArcadeView..."]
    end

    subgraph Presentation["⚡ Presentation & State Layer (src/presentation/hooks/)"]
        Hooks["useKpssQuiz, useBist, usePomodoro, useCityPulse, useNotes, useTodos..."]
        Stores["Zustand Slices (pomodoroStore, kpssQuizStore, kpssChartSettingsStore...)"]
    end

    subgraph ServiceLayer["🌐 Domain & Service Layer (src/services/)"]
        Services["kpssService, bistService, gamesService, cityPulseService, aiService..."]
    end

    subgraph Infra["💾 Infrastructure & Storage (src/infrastructure/repositories/)"]
        Repos["ChromeStorageCache, IndexedDB, GoogleDriveSyncProfile..."]
    end

    UI --> Presentation
    Presentation --> ServiceLayer
    ServiceLayer --> Infra
```

## 📂 4. Project Layout
```text
src/
├── background/                 # Chrome Service Worker (Alarms, sync, webRequest)
├── offscreen/                  # Offscreen audio & background parsing
├── sidepanel/                  # Chrome SidePanel AI chat & quick tools
├── components/                 # View components & presentational UI
│   ├── kpss/                   # KPSS quiz, exam archive, study targets
│   ├── bist/                   # Stock portfolio, watchlists, alarms
│   ├── citypulse/              # Istanbul cultural event discovery
│   ├── pomodoro/               # Pomodoro timer, stopwatch, zen sounds
│   └── settings/               # Categorized settings & sync config
├── presentation/               # Custom hooks & Zustand state stores
├── services/                   # Business logic, caching, external API services
├── infrastructure/             # Storage repositories & drive sync
├── types/                      # Domain & API TypeScript interfaces
└── i18n/                       # Modular translation system (TR / EN)
```

<!-- ARCH-AUTO:START (tools/generate_architecture.py --sync; elle düzenlemeyin) -->
## Source inventory

- Source files: **785**; non-empty LOC: **104711**
- Test files: **34**

| Directory | Files | LOC |
|---|---:|---:|
| (root) | 3 | 268 |
| .hermes | 2 | 58 |
| archive | 13 | 1510 |
| archives | 42 | 12436 |
| dist_backup_20261030 | 66 | 1699 |
| scripts | 19 | 1430 |
| src | 614 | 84603 |
| tests | 26 | 2707 |
<!-- ARCH-AUTO:END -->
