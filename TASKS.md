# TASKS.md — LifeOS

> Live checklist. Deep backlog and history: `brain/task.md`,
> `brain/plans/` (implementation plans). Completed work: `CHANGELOG.md`.
> Rules: one task = one verifiable outcome. No task without an acceptance check.

## Now

- [ ] **BIST alarms → Chrome Notifications.** Wire `useStockRules` triggers to
      `chrome.notifications`; dedupe per symbol per day.
      *Done when:* a rule fires a native notification and does not repeat after a
      service-worker restart.
- [ ] **CityPulse calendar sync.** Push selected city events into the internal
      calendar view; keep source event IDs for idempotent re-sync.
      *Done when:* re-running sync creates zero duplicates.
- [ ] **KPSS exam analytics.** Per-subject net trend + wrong-topic clustering on
      the results screen.
      *Done when:* charts read from stored results only, no recomputation on render.

## Next

- [ ] Split `ROADMAP.md` (229 lines) into quarterly files under `docs/roadmap/`
      to respect the 200-line standard.
- [ ] Side-panel Copilot: surface agent action failures inline instead of silent
      console logs.
- [ ] Accessibility pass: `:focus-visible` coverage on every interactive control
      in newtab and popup.
- [ ] Media module: virtualise the grid above 300 items.

## Guardrails (never skipped)

- [ ] `npm run check` green before any commit.
- [ ] `src/ARCHITECTURE.md` updated in the same commit as any file move/add.
- [ ] No new file above ~200 lines; split by responsibility first.
- [ ] No raw hex in components — tokens only (`DESIGN.md`).

## Done (recent)

- [x] God-file refactoring across BIST, Pomodoro, SidePanel, DOM Agent.
- [x] Two-layer `DESIGN.md` drift shield with real token values.
- [x] GPL-3.0 licence integration.
- [x] Universal PDF ingestion via `unpdf`.
