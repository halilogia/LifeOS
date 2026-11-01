import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe("Game Pass subscription index", () => {
  function response(url: string) {
    const params = new URL(url).searchParams;
    const essential = params.get("subscriptionContext") === "cfq7ttc0k5dj";
    return { ok: true, json: async () => [
      { siglId: params.get("id") },
      { id: "ABC123456789" },
      ...(!essential ? [{ id: "XYZ123456789" }] : []),
    ] };
  }

  it("deduplicates totals while preserving exact subscription membership", async () => {
    const fetch = vi.fn(async (url: string) => response(url));
    vi.stubGlobal("fetch", fetch);
    const { fetchGamePassIndex } = await import("../src/features/gamepass/plans.js");
    const [index, shared] = await Promise.all([fetchGamePassIndex("pc"), fetchGamePassIndex("pc")]);
    expect(shared).toBe(index);
    expect(index.ids).toHaveLength(2);
    expect(index.plans.filter((plan) => plan.ids.includes("XYZ123456789")).map((plan) => plan.name))
      .toEqual(["Game Pass Ultimate", "Game Pass Premium", "PC Game Pass"]);
    expect(index.plans.find((plan) => plan.name === "Game Pass Essential")?.ids).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(4);
    for (const [url] of fetch.mock.calls) {
      expect(url).toContain("market=TR");
      expect(url).toContain("platformContext=pc");
    }
    await fetchGamePassIndex("pc");
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("uses console plan and platform contexts for Xbox", async () => {
    const fetch = vi.fn(async (url: string) => response(url));
    vi.stubGlobal("fetch", fetch);
    const { fetchGamePassIndex } = await import("../src/features/gamepass/plans.js");
    const index = await fetchGamePassIndex("console");
    expect(index.plans.map((plan) => plan.name)).toContain("Game Pass for Console");
    expect(index.plans.map((plan) => plan.name)).not.toContain("PC Game Pass");
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get("platformContext")).toBe("ConsoleGen8;ConsoleGen9");
  });

  it("rejects incomplete indexes rather than displaying false totals or plan labels", async () => {
    const fetch = vi.fn(async (url: string) => new URL(url).searchParams.get("subscriptionContext") === "cfq7ttc0k5dj"
      ? { ok: false, status: 503, json: async () => [] } : response(url));
    vi.stubGlobal("fetch", fetch);
    const { fetchGamePassIndex } = await import("../src/features/gamepass/plans.js");
    await expect(fetchGamePassIndex("pc")).rejects.toThrow("503");
    fetch.mockImplementation(async (url: string) => response(url));
    expect((await fetchGamePassIndex("pc")).ids).toHaveLength(2);
  });

  it("accepts an empty tier only with valid catalog metadata", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const result = response(url);
      if (new URL(url).searchParams.get("subscriptionContext") === "cfq7ttc0k5dj") {
        return { ok: true, json: async () => [{ siglId: new URL(url).searchParams.get("id") }] };
      }
      return result;
    }));
    const { fetchGamePassIndex } = await import("../src/features/gamepass/plans.js");
    const index = await fetchGamePassIndex("pc");
    expect(index.plans.find((plan) => plan.name === "Game Pass Essential")?.ids).toEqual([]);
  });
});
