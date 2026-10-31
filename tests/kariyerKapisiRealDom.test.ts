import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { initKariyerKapisiTracker } from "@/content/govjobs/kariyerKapisiTracker.js";
import {
  VISITED_GOV_JOBS_STORAGE_KEY,
  type GovJobItem,
} from "@/types/govJobs.js";
import {
  generateGovJobId,
  extractEducationLevel,
  extractKpssScoreType,
  extractKpssMinScore,
} from "@/content/govjobs/kariyerKapisiParser.js";

const BADGE_CLASS = "lifeos-gov-visited-badge";

interface FakeEl {
  tagName: string;
  innerText: string;
  href?: string;
  className?: string;
  classList?: { contains: (cls: string) => boolean };
  parent?: FakeEl;
  closest: (sel: string) => FakeEl | null;
  appendChild: (child: unknown) => void;
  querySelectorAll?: (sel: string) => FakeEl[];
  querySelector?: (sel: string) => unknown;
}

function makeDiv(text = "", cls = ""): FakeEl {
  const el: FakeEl = {
    tagName: "DIV",
    innerText: text,
    className: cls,
    classList: { contains: (c: string) => cls.split(" ").includes(c) },
    closest: () => null,
    appendChild: () => undefined,
  };
  return el;
}

describe("Kariyer Kapısı Real DOM & Detail Page", () => {
  let storageMap: Record<string, unknown> = {};

  beforeEach(() => {
    storageMap = {};
    (globalThis as unknown as { chrome: unknown }).chrome = {
      storage: {
        local: {
          get: vi.fn((keys: string[], cb: (res: Record<string, unknown>) => void) => {
            const out: Record<string, unknown> = {};
            for (const k of keys) {
              out[k] = storageMap[k];
            }
            cb(out);
          }),
          set: vi.fn((patch: Record<string, unknown>, cb?: () => void) => {
            Object.assign(storageMap, patch);
            cb?.();
          }),
        },
      },
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("generateGovJobId captures GUID from ?i= parameter", () => {
    const link = "https://kariyerkapisi.gov.tr/IlanDetay?i=b420042d-d6c5-43ea-95d6-d0a07e0c4643";
    const id = generateGovJobId("Personel Alımı", "Milli Saraylar", link);
    expect(id).toBe("kk-b420042d-d6c5-43ea-95d6-d0a07e0c4643");
  });

  it("extractEducationLevel detects Lisans and Ön Lisans correctly", () => {
    expect(extractEducationLevel("En az 4 yıllık lisans mezunu olmak")).toBe("Lisans");
    expect(extractEducationLevel("Meslek yüksekokulu ön lisans mezunları")).toBe("Ön Lisans");
    expect(extractEducationLevel("Lise veya dengi ortaöğretim okulu")).toBe("Ortaöğretim");
  });

  it("captures Bootstrap row on #pnlIlanlar click and saves to storage", async () => {
    const href = "https://kariyerkapisi.gov.tr/IlanDetay?i=d15bf948-2b8d-4e92-9cb7-28d8b2d18445";
    const instCol = makeDiv("MİLLİ SARAYLAR İDARESİ BAŞKANLIĞI\nPERSONEL DAİRESİ BAŞKANLIĞI", "col-md-3");
    const titleCol = makeDiv("MİLLİ SARAYLAR - 158 Sözleşmeli Personel Alımı İlanı", "col-md-4");
    const dateCol = makeDiv("22 Ekim 2026\nPerşembe", "col-md-2");
    const btn = {
      tagName: "A",
      innerText: "Başvur",
      href,
      closest: () => null,
      appendChild: () => undefined,
    } as FakeEl;

    let badges = 0;
    titleCol.appendChild = () => {
      badges += 1;
    };

    const row: FakeEl = {
      tagName: "DIV",
      className: "row",
      innerText: [instCol.innerText, titleCol.innerText, dateCol.innerText, "KPSS P3 en az 70 puan alımı"].join("\n"),
      closest: (sel: string) => (sel.includes("row") || sel.includes("#pnlIlanlar") ? row : null),
      appendChild: () => undefined,
      querySelectorAll: () => [],
      querySelector: (sel: string) => {
        if (sel.startsWith(`.${BADGE_CLASS}`)) return badges > 0 ? {} : null;
        if (sel.includes("a[href]")) return btn;
        if (sel.includes("col-md-4")) return titleCol;
        if (sel.includes("col-md-3")) return instCol;
        if (sel.includes("col-md-2")) return dateCol;
        return titleCol;
      },
    };

    btn.closest = (sel: string) => {
      if (sel.includes("row") || sel.includes("#pnlIlanlar")) return row;
      if (sel.includes("a")) return btn;
      return null;
    };

    const listeners: Record<string, Array<(evt: unknown) => void>> = {};
    const doc = {
      readyState: "complete",
      head: { appendChild: () => undefined },
      documentElement: { appendChild: () => undefined },
      body: {},
      getElementById: () => null,
      createElement: () => ({ id: "", textContent: "", className: "", title: "" }),
      querySelectorAll: (sel: string) => (sel.includes("row") ? [row] : []),
      addEventListener: (evt: string, cb: (e: unknown) => void) => {
        listeners[evt] = listeners[evt] || [];
        listeners[evt].push(cb);
      },
    };

    (globalThis as unknown as { window: unknown }).window = {
      location: { hostname: "kariyerkapisi.gov.tr", pathname: "/isealim", search: "", href: "https://kariyerkapisi.gov.tr/isealim" },
      addEventListener: () => undefined,
    };
    (globalThis as unknown as { document: unknown }).document = doc;

    initKariyerKapisiTracker();
    await new Promise((r) => setTimeout(r, 20));

    // Simulate clicking the "Başvur" button
    const clickListeners = listeners["click"] || [];
    for (const cl of clickListeners) {
      cl({ target: btn });
    }

    const saved = storageMap[VISITED_GOV_JOBS_STORAGE_KEY] as GovJobItem[];
    expect(saved).toBeDefined();
    expect(saved).toHaveLength(1);
    expect(saved[0].id).toBe("kk-d15bf948-2b8d-4e92-9cb7-28d8b2d18445");
    expect(saved[0].title).toBe("MİLLİ SARAYLAR - 158 Sözleşmeli Personel Alımı İlanı");
    expect(saved[0].institution).toContain("MİLLİ SARAYLAR");
    expect(saved[0].kpssScoreType).toBe("KPSS P3");
    expect(saved[0].kpssMinScore).toBe(70);
    expect(badges).toBe(1);
  });
});
