# KNOWLEDGE.md — LifeOS

> Durable, hard-won knowledge. Anything learned the hard way that would cost
> time to rediscover belongs here. Detail archives: `brain/knowledge.md`,
> `docs/KNOWLEDGE.md`. Architecture truth: `src/ARCHITECTURE.md`.

## 1. What LifeOS Actually Is

A privacy-first Chrome extension that replaces the New Tab page with a personal
operating system. Preact + TypeScript + Vite, no backend, no telemetry.
All user data lives in `chrome.storage.sync` / `chrome.storage.local`.
25+ feature views (KPSS, BIST, Pomodoro, Prayer, Notes, SRS, Detox, Media,
Network, CityPulse, GameAssets, Arcade, AIChat, SidePanel Copilot).

## 2. Architectural Invariants

- **Data flow is one-way:** `components → presentation/hooks → services →
  infrastructure → chrome.*`. A component touching `chrome.storage` or `fetch`
  directly is a defect, not a shortcut.
- **Domain is pure.** `src/domain/` must never import `chrome.*`, DOM or React.
- **`onMessage` listeners are never `async`.** Use `(msg, sender, sendResponse)`
  + `return true`.
- **God files are banned.** Anything drifting past ~300 lines gets split by
  responsibility (BIST → 5 alt-hooks, Pomodoro → 4 slices, DOM Agent → 3 modules).
- **CSS is global.** `vite` builds with `cssCodeSplit: false`. Never put layout
  on `body`, `#app` or `.container` in `base.css` — scope layout per view class.

## 3. Verified Gotchas

| Symptom | Real cause |
| --- | --- |
| Settings screen shows raw keys / nothing | Undefined i18n key silently renders `undefined`; `t` is typed `Record<string,string>` so TS can't catch it. Run `node scripts/i18nHealthCheck.mjs`. |
| `findDeadFiles` reports prompt folders as "empty" | `?raw` `.md` imports are invisible to static analysis; the script counts every file type on purpose. |
| Hang on list render | Skeleton loaders are required for lists; spinners were removed for that reason. |
| Layout leaks between views | A global selector was added to `base.css`. Move it into the view CSS. |
| Numbers jitter while updating | Missing `font-variant-numeric: tabular-nums`. |
| KPSS topic test refills from archive | Removed by user request. Topic tests must **always** call AI; the past-exam archive serves only the "Çıkmış Sorular" room. |

## 4. Domain Rules Worth Remembering

- KPSS topic test: past questions are sent as `exclude` **and** few-shot, first
  question synchronous (no blank screen), remaining `count-1` in background.
- External quiz flow never uses a prompt — the user enters correct/total
  manually, and only the score is stored (`questions: []`).
- BIST gains/losses always carry an explicit `+` / `−` sign, not colour alone.
- `chrome.storage.sync` has a 100 KB / 8 KB-per-item budget. Large blobs
  (media, arcade, network history) go to `local`.

## 5. Verification Contract

```
npx tsc --noEmit            → exit 0
npx eslint src              → 0 errors
node scripts/findDeadFiles.mjs   → 0 files
node scripts/i18nHealthCheck.mjs → no missing keys
npm run build               → newtab + background + content
```

`npm run check` chains all of the above plus analysers. Any doc claim that is not
backed by one of these is a guess — mark it as one.
