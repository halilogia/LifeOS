import { describe, it, expect, vi } from "vitest";
import {
  createGameAssetsService,
  getFabMonthlyFreeDeals,
} from "@/services/gameAssetsService.js";
import type { IGameAssetsCacheRepository } from "@/domain/repositories/IGameAssetsCacheRepository.js";
import type { GameAssetItem, CachedGameAssets } from "@/types/gameAssets.js";

describe("gameAssetsService", () => {
  const createMockRepo = (initialCache: CachedGameAssets | null = null) => {
    let cache = initialCache;
    let claimed: string[] = [];

    const repo: IGameAssetsCacheRepository = {
      getAssetsCache: vi.fn(async () => cache),
      setAssetsCache: vi.fn(async (data: GameAssetItem[]) => {
        cache = { timestamp: Date.now(), data };
      }),
      loadClaimedAssetIds: vi.fn(async () => claimed),
      saveClaimedAssetIds: vi.fn(async (ids: string[]) => {
        claimed = ids;
      }),
    };
    return repo;
  };

  it("exposes curated quick developer asset hubs", () => {
    const repo = createMockRepo();
    const service = createGameAssetsService(repo);
    const hubs = service.getAssetHubs();

    expect(hubs.length).toBeGreaterThanOrEqual(5);
    expect(hubs.some((h) => h.name.includes("Fab"))).toBe(true);
    expect(hubs.some((h) => h.name.includes("Unity"))).toBe(true);
    expect(hubs.some((h) => h.name.includes("Itch.io"))).toBe(true);
    expect(hubs.some((h) => h.name.includes("Steam"))).toBe(true);
    // GamerPower loot must NOT be in dev hubs
    expect(hubs.some((h) => h.name.toLowerCase().includes("gamerpower"))).toBe(false);
  });

  it("loads and saves claimed asset IDs", async () => {
    const repo = createMockRepo();
    const service = createGameAssetsService(repo);

    expect(await service.loadClaimedAssetIds()).toEqual([]);
    await service.saveClaimedAssetIds(["asset-1", "asset-2"]);
    expect(await service.loadClaimedAssetIds()).toEqual(["asset-1", "asset-2"]);
  });

  it("returns unexpired valid cache without re-fetching", async () => {
    const sampleItem: GameAssetItem = {
      id: "test-1",
      title: "Test 2D Pack",
      link: "https://example.com/asset",
      thumbnail: "https://example.com/thumb.png",
      description: "A cool test pack",
      source: "itch",
      category: "2d",
      worth: "$19.99",
      discountPercent: 100,
    };

    const repo = createMockRepo({
      timestamp: Date.now() - 5000,
      data: [sampleItem],
    });

    const service = createGameAssetsService(repo);
    const result = await service.fetchAllAssets();

    expect(result).toHaveLength(1);
    expect(result[0].title).toBe("Test 2D Pack");
    expect(result[0].worth).toBe("$19.99");
    expect(result[0].discountPercent).toBe(100);
  });

  it("rejects stale cache containing consumer game loot or non-dev items", async () => {
    const lootItem = {
      id: "gp-loot-1",
      title: "Dead by Daylight Key",
      link: "https://example.com/loot",
      thumbnail: "",
      description: "in-game loot",
      source: "gamerpower" as any,
      category: "loot" as any,
      worth: "N/A",
      discountPercent: 100,
    };

    const repo = createMockRepo({
      timestamp: Date.now() - 1000,
      data: [lootItem as any],
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        text: async () => "",
      }))
    );

    try {
      const service = createGameAssetsService(repo);
      const result = await service.fetchAllAssets();
      // GamerPower loot must be completely rejected
      expect(result.some((r) => r.title.includes("Dead by Daylight"))).toBe(false);
      // Fallback includes Epic Fab free packs
      expect(result.some((r) => r.source === "fab")).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps genuine 100% discounted or free on-sale Itch dev assets", async () => {
    const xml = (title: string, price: string, full: string, pct: number, extraTag = "") =>
      `<item><guid>https://a.itch.io/${title}</guid><title>${title} ${extraTag}</title><plainTitle>${title}</plainTitle><link>https://a.itch.io/${title}</link><description>developer asset pack</description><price>${price}</price><fullPrice>${full}</fullPrice><discountpercent>${pct}</discountpercent><saleends>Thu, 29 Oct 2026 22:00:00 GMT</saleends><platforms><windows>yes</windows></platforms></item>`;
    const body = `<rss><channel>${xml("Adventurers", "$0.00", "$0.00", 50, "[Free]")}${xml("PaidTool", "$1.50", "$3.00", 50)}${xml("DungeonPack", "0.00€", "4.00€", 100)}${xml("FullPricePaid", "$10.00", "$10.00", 0)}</channel></rss>`;

    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      text: async () => (String(url).endsWith("page=1") ? body : ""),
    }));
    vi.stubGlobal("fetch", fetchMock);

    try {
      const service = createGameAssetsService(createMockRepo());
      const items = await service.fetchItchAssets();
      expect(fetchMock).toHaveBeenCalledTimes(4);
      expect(items.map((i) => i.title).sort()).toEqual(["Adventurers", "DungeonPack"]);
      expect(items.every((i) => i.discountPercent === 100)).toBe(true);
      expect(items[0].source).toBe("itch");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("provides monthly free Epic Fab developer packs", () => {
    const fabDeals = getFabMonthlyFreeDeals();
    expect(fabDeals.length).toBeGreaterThanOrEqual(3);
    expect(fabDeals.every((d) => d.source === "fab")).toBe(true);
    expect(fabDeals.every((d) => d.discountPercent === 100)).toBe(true);
    expect(fabDeals.every((d) => d.price === "$0.00")).toBe(true);
  });
});
