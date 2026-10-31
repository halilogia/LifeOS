import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { initKariyerKapisiTracker } from "@/content/govjobs/kariyerKapisiTracker.js";
import {
  VISITED_GOV_JOBS_STORAGE_KEY,
  MAX_VISITED_GOV_JOBS,
  type GovJobItem,
} from "@/types/govJobs.js";

const BADGE_CLASS = "lifeos-gov-visited-badge";

interface FakeEl {
  tagName: string;
  innerText: string;
  href?: string;
  parent?: FakeEl;
  closest: (sel: string) => FakeEl | null;
  appendChild: (child: unknown) => void;
}

interface FakeRow extends FakeEl {
  cells: FakeEl[];
  link: FakeEl | null;
  badgeCount: number;
  querySelectorAll: (sel: string) => FakeEl[];
  querySelector: (sel: string) => unknown;
}

function makeEl(tag: string, text: string, href?: string): FakeEl {
  const el: FakeEl = {
    tagName: tag,
    innerText: text,
    href,
    closest: () => null,
    appendChild: () => undefined,
  };
  return el;
}

/** Kariyer Kapısı style table row: [kurum, unvan, bitiş, başvur]. */
function makeRow(opts: {
  institution: string;
  title: string;
  deadline: string;
  href: string;
  extra?: string;
}): FakeRow {
  const tdInstitution = makeEl("TD", opts.institution);
  const tdTitle = makeEl("TD", opts.title);
  const tdDeadline = makeEl("TD", opts.deadline);
  const anchor = makeEl("A", "Başvur", opts.href);
  const tds = [tdInstitution, tdTitle, tdDeadline];
  const row: FakeRow = {
    tagName: "TR",
    innerText: [opts.institution, opts.title, opts.deadline, opts.extra ?? ""].join("\n"),
    cells: [...tds, anchor],
    link: anchor,
    badgeCount: 0,
    closest: (sel) => (sel.includes("tr") ? row : null),
    appendChild: () => undefined,
    querySelectorAll(sel) {
      if (sel === "td") return tds;
      return row.cells;
    },
    querySelector(sel) {
      if (sel.startsWith(`.${BADGE_CLASS}`)) {
        return row.badgeCount > 0 ? {} : null;
      }
      if (sel.includes("a[href]")) return anchor;
      // markElementAsVisited target: second td; badge is appended to it
      tdTitle.appendChild = () => {
        row.badgeCount += 1;
      };
      return tdTitle;
    },
  };
  anchor.closest = (sel) => (sel.includes("tr") ? row : sel.includes("a") ? anchor : null);
  anchor.parent = row;
  return row;
}

interface Harness {
  rows: FakeRow[];
  click: (target: FakeEl) => void;
  flushObserver: () => void;
  styleInjected: () => boolean;
}

function setupDom(hostname: string, rows: FakeRow[], readyState = "complete"): Harness {
  const listeners: Record<string, Array<(evt: unknown) => void>> = {};
  const injected: Record<string, unknown> = {};
  let mutationCb: (() => void) | null = null;

  const doc = {
    readyState,
    head: { appendChild: (el: { id: string }) => { injected[el.id] = el; } },
    documentElement: { appendChild: (el: { id: string }) => { injected[el.id] = el; } },
    body: {},
    getElementById: (id: string) => injected[id] ?? null,
    createElement: () => ({ id: "", textContent: "", className: "", title: "" }),
    querySelectorAll: () => rows,
    addEventListener: (type: string, cb: (evt: unknown) => void) => {
      (listeners[type] ??= []).push(cb);
    },
  };

  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", { location: { hostname, href: `https://${hostname}/isealim` } });
  vi.stubGlobal(
    "MutationObserver",
    class {
      constructor(cb: () => void) {
        mutationCb = cb;
      }
      observe() {}
      disconnect() {}
    },
  );

  return {
    rows,
    click: (target) => listeners.click?.forEach((cb) => cb({ target })),
    flushObserver: () => {
      mutationCb?.();
      vi.advanceTimersByTime(300);
    },
    styleInjected: () => "lifeos-gov-tracker-styles" in injected,
  };
}

function storageGet(): Promise<GovJobItem[]> {
  return new Promise((resolve) => {
    chrome.storage.local.get([VISITED_GOV_JOBS_STORAGE_KEY], (res) => {
      resolve((res[VISITED_GOV_JOBS_STORAGE_KEY] as GovJobItem[]) ?? []);
    });
  });
}

function storageSet(items: GovJobItem[]): void {
  chrome.storage.local.set({ [VISITED_GOV_JOBS_STORAGE_KEY]: items });
}

const flush = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

describe("kariyerKapisiTracker", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    chrome.storage.local.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("does nothing on non-matching hosts", () => {
    const h = setupDom("example.com", []);
    initKariyerKapisiTracker();
    expect(h.styleInjected()).toBe(false);
  });

  it("activates on kariyerkapisi.gov.tr and injects badge styles", () => {
    const h = setupDom("kariyerkapisi.gov.tr", []);
    initKariyerKapisiTracker();
    expect(h.styleInjected()).toBe(true);
  });

  it("saves the clicked posting into chrome.storage.local and marks the row", async () => {
    const row = makeRow({
      institution: "Adalet Bakanlığı",
      title: "Zabıt Katibi",
      deadline: "13.11.2026",
      href: "https://kariyerkapisi.gov.tr/isealim/ilan?id=ABC12345",
      extra: "KPSS P93 en az 70 puan 5 personel alınacaktır",
    });
    const h = setupDom("kariyerkapisi.gov.tr", [row]);
    initKariyerKapisiTracker();
    await flush();

    h.click(row.link as FakeEl);

    const stored = await storageGet();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      id: "kk-abc12345",
      title: "Zabıt Katibi",
      institution: "Adalet Bakanlığı",
      deadline: "2026-11-13",
      source: "kariyerkapisi",
      kpssScoreType: "KPSS P93",
    });
    expect(stored[0].visitedAt).toBeGreaterThan(0);
    expect(row.badgeCount).toBe(1);
  });

  it("de-duplicates by id and caps the list at MAX_VISITED_GOV_JOBS", async () => {
    const seeded: GovJobItem[] = Array.from({ length: MAX_VISITED_GOV_JOBS }, (_, i) => ({
      id: `seed-${i}`,
      title: `T${i}`,
      institution: "K",
      category: "memur",
      publishDate: "2026-01-01",
      deadline: "",
      link: `https://kariyerkapisi.gov.tr/isealim/seed-${i}`,
      source: "kariyerkapisi",
      daysLeft: 0,
      isExpired: false,
    }));
    storageSet(seeded);

    const row = makeRow({
      institution: "Sağlık Bakanlığı",
      title: "Hemşire",
      deadline: "01.12.2026",
      href: "https://kariyerkapisi.gov.tr/isealim/ilan?id=NEW99999",
    });
    const h = setupDom("kariyerkapisi.gov.tr", [row]);
    initKariyerKapisiTracker();
    await flush();

    h.click(row.link as FakeEl);
    h.click(row.link as FakeEl);

    const stored = await storageGet();
    expect(stored).toHaveLength(MAX_VISITED_GOV_JOBS);
    expect(stored[0].id).toBe("kk-new99999");
    expect(stored.filter((j) => j.id === "kk-new99999")).toHaveLength(1);
  });

  it("badges already visited rows on initial scan and after DOM mutations", async () => {
    const href = "https://kariyerkapisi.gov.tr/isealim/ilan?id=VISIT001";
    const visitedRow = makeRow({
      institution: "TÜBİTAK",
      title: "Uzman Yardımcısı",
      deadline: "20.12.2026",
      href,
    });
    storageSet([
      {
        id: "kk-visit001",
        title: "Uzman Yardımcısı",
        institution: "TÜBİTAK",
        category: "memur",
        publishDate: "2026-01-01",
        deadline: "2026-12-20",
        link: href,
        source: "kariyerkapisi",
        daysLeft: 0,
        isExpired: false,
        visitedAt: 1,
      },
    ]);

    const h = setupDom("kariyerkapisi.gov.tr", [visitedRow]);
    initKariyerKapisiTracker();
    await flush();
    expect(visitedRow.badgeCount).toBe(1);

    // New page of results (pagination) is rendered: observer triggers a rescan
    const nextRow = makeRow({
      institution: "TÜBİTAK",
      title: "Uzman Yardımcısı",
      deadline: "20.12.2026",
      href,
    });
    h.rows.push(nextRow);
    h.flushObserver();
    expect(nextRow.badgeCount).toBe(1);
  });

  it("ignores clicks that are not on a link or button", async () => {
    const row = makeRow({
      institution: "DSİ",
      title: "Mühendis",
      deadline: "01.12.2026",
      href: "https://kariyerkapisi.gov.tr/isealim/ilan?id=PLAIN001",
    });
    const h = setupDom("kariyerkapisi.gov.tr", [row]);
    initKariyerKapisiTracker();
    await flush();

    const plain = makeEl("TD", "Mühendis");
    plain.closest = (sel) => (sel.includes("tr") ? row : null);
    h.click(plain);

    expect(await storageGet()).toHaveLength(0);
  });
});
