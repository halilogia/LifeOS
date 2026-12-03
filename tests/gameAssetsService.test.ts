import { describe, it, expect, vi } from "vitest";
import {
  analyzeAssetDeal,
  createGameAssetsService,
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
      // No fabricated Fab fallback may be injected
      expect(result.some((r) => r.source === "fab")).toBe(false);
      expect(result).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("rejects pay-what-you-want listings that report the same original and current price", () => {
    expect(
      analyzeAssetDeal({ price: "$0.00", fullPrice: "$0.00", discountPercent: 50 }),
    ).toBeNull();
    expect(
      analyzeAssetDeal({ price: "$10.00", fullPrice: "$10.00", discountPercent: 0 }),
    ).toBeNull();
    expect(analyzeAssetDeal({ price: "", fullPrice: "$9.99" })).toBeNull();
  });

  it("derives the real discount and original price from verified sale data", () => {
    expect(
      analyzeAssetDeal({ price: "$1.50", fullPrice: "$3.00", discountPercent: 50 }),
    ).toEqual({ originalPrice: 3, currentPrice: 1.5, discountPercent: 50 });
    expect(
      analyzeAssetDeal({ price: "0.00€", fullPrice: "19.95€", discountPercent: 100 }),
    ).toEqual({ originalPrice: 19.95, currentPrice: 0, discountPercent: 100 });
  });

  it("keeps only genuine paid assets on sale with real prices", async () => {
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
      expect(items.map((i) => i.title).sort()).toEqual(["DungeonPack", "PaidTool"]);
      expect(items.every((i) => i.source === "itch")).toBe(true);
      expect(items.every((i) => i.worth !== "$9.99")).toBe(true);

      const paidTool = items.find((i) => i.title === "PaidTool")!;
      expect(paidTool.worth).toBe("$3.00");
      expect(paidTool.price).toBe("$1.50");
      expect(paidTool.discountPercent).toBe(50);

      const dungeonPack = items.find((i) => i.title === "DungeonPack")!;
      expect(dungeonPack.worth).toBe("4.00€");
      expect(dungeonPack.price).toBe("0.00€");
      expect(dungeonPack.discountPercent).toBe(100);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
