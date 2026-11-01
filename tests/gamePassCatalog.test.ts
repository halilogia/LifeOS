import { afterEach, describe, expect, it, vi } from "vitest";

// Product loading is tested independently from the plan index's network requests.
vi.mock("../src/features/gamepass/plans.js", () => ({
  fetchGamePassIndex: async () => {
    const response = await fetch("https://catalog.gamepass.com/sigls/v3?market=TR", { signal: AbortSignal.timeout(20000) });
    if (!response.ok) { throw new Error(`Game Pass HTTP ${response.status}`); }
    const data = await response.json();
    return { ids: Array.isArray(data) ? data.flatMap((entry) => typeof entry?.id === "string" ? [entry.id] : []) : [], plans: [], checkedAt: Date.now() };
  },
}));

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.resetModules(); vi.useRealTimers(); });

describe("Game Pass catalog", () => {
  it("loads four batches concurrently and reports progress", async () => {
    const ids = Array.from({ length: 251 }, (_, i) => String(i).padStart(12, "0"));
    const pending: (() => void)[] = [];
    let active = 0;
    let maxActive = 0;
    const fetch = vi.fn(async (url: string) => {
      if (url.includes("sigls")) { return { ok: true, json: async () => ids.map((id) => ({ id })) }; }
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise<void>((resolve) => pending.push(resolve));
      active--;
      const batch = new URL(url).searchParams.get("bigIds")!.split(",");
      return { ok: true, json: async () => ({ Products: batch.map((id) => ({
        ProductId: id, LocalizedProperties: [{ ProductTitle: `Game ${id}` }],
      })) }) };
    });
    vi.stubGlobal("fetch", fetch);
    const { fetchGamePassCatalog } = await import("../src/features/gamepass/catalog.js");
    const progress = vi.fn();
    const result = fetchGamePassCatalog("pc", progress);
    await vi.waitFor(() => expect(pending).toHaveLength(4));
    expect(fetch).toHaveBeenCalledTimes(5);
    pending.splice(0).forEach((resolve) => resolve());
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    pending.splice(0).forEach((resolve) => resolve());
    expect(await result).toHaveLength(251);
    expect(maxActive).toBe(4);
    expect(progress).toHaveBeenLastCalledWith(251, 251);
  });

  it("stores cover images and reuses the snapshot after a module reload", async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    const fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => [{ id: "ABC123456789" }] })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ Products: [{ ProductId: "ABC123456789",
        LocalizedProperties: [{ ProductTitle: "Halo", Images: [
          { ImagePurpose: "Thumbnail", Uri: "https://example.com/thumb.jpg" },
          { ImagePurpose: "Poster", Uri: "//example.com/poster.jpg" },
        ] }],
      }] }) });
    vi.stubGlobal("fetch", fetch);
    const catalog = await import("../src/features/gamepass/catalog.js");
    const games = await catalog.fetchGamePassCatalog("pc");
    expect(games[0].imageUrl).toBe("https://example.com/poster.jpg");
    vi.resetModules();
    const reloaded = await import("../src/features/gamepass/catalog.js");
    expect(await reloaded.fetchGamePassCatalog("pc")).toEqual(games);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("ends a stalled lookup within the shared 20 second deadline", async () => {
    vi.useFakeTimers();
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation((milliseconds) => {
      setTimeout(() => deadline.abort(new DOMException("Timed out", "TimeoutError")), milliseconds);
      return deadline.signal;
    });
    vi.stubGlobal("fetch", vi.fn((_url, { signal }: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
    ));
    const { fetchGamePassCatalog } = await import("../src/features/gamepass/catalog.js");
    const lookup = fetchGamePassCatalog("pc");
    const assertion = expect(lookup).rejects.toThrow("Timed out");
    expect(timeout).toHaveBeenCalledWith(20000);
    await vi.advanceTimersByTimeAsync(20000);
    await assertion;
  });

  it("matches title words regardless of accents and punctuation", async () => {
    const { searchGamePassCatalog } = await import("../src/features/gamepass/catalog.js");
    const games = [{ id: "ABC123456789", title: "Senua’s Saga: Hellblade II" }];
    expect(searchGamePassCatalog(games, "senua hellblade")).toEqual(games);
    expect(searchGamePassCatalog(games, "   ")).toEqual([]);
    expect(searchGamePassCatalog(games, "halo")).toEqual([]);
  });

  it("loads catalog members only and reuses a complete cached snapshot", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => [{ title: "Catalog" }, { id: "ABC123456789" }] })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ Products: [
        { ProductId: "ABC123456789", LocalizedProperties: [{ ProductTitle: "Halo" }] },
        { ProductId: "XYZ123456789", LocalizedProperties: [{ ProductTitle: "Other" }] },
      ] }) });
    vi.stubGlobal("fetch", fetch);
    const { fetchGamePassCatalog } = await import("../src/features/gamepass/catalog.js");
    expect(await fetchGamePassCatalog("pc")).toEqual([{ id: "ABC123456789", title: "Halo" }]);
    await fetchGamePassCatalog("pc");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][0]).toContain("market=TR");
  });

  it("rejects partial product responses instead of reporting a false absence", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => [{ id: "ABC123456789" }] })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ Products: [] }) }));
    const { fetchGamePassCatalog } = await import("../src/features/gamepass/catalog.js");
    await expect(fetchGamePassCatalog("pc")).rejects.toThrow("Missing Game Pass product");
  });

  it("rejects service errors and empty catalogs", async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, json: async () => [] });
    vi.stubGlobal("fetch", fetch);
    const { fetchGamePassCatalog } = await import("../src/features/gamepass/catalog.js");
    await expect(fetchGamePassCatalog("pc")).rejects.toThrow("503");
    await expect(fetchGamePassCatalog("pc")).rejects.toThrow("Empty Game Pass catalog");
  });
});
