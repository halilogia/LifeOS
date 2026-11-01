import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe("Game Pass catalog", () => {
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
