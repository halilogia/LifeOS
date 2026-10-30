import { describe, it, expect, vi } from "vitest";
import {
  createGameAssetsService,
  ASSET_HUBS,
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

  it("exposes curated quick asset hubs", () => {
    const repo = createMockRepo();
    const service = createGameAssetsService(repo);
    const hubs = service.getAssetHubs();

    expect(hubs.length).toBeGreaterThanOrEqual(6);
    expect(hubs.some((h) => h.name.includes("Fab"))).toBe(true);
    expect(hubs.some((h) => h.name.includes("Unity"))).toBe(true);
    expect(hubs.some((h) => h.name.includes("Itch.io"))).toBe(true);
    expect(hubs.some((h) => h.name.includes("GamerPower"))).toBe(true);
  });

  it("loads and saves claimed asset IDs", async () => {
    const repo = createMockRepo();
    const service = createGameAssetsService(repo);

    expect(await service.loadClaimedAssetIds()).toEqual([]);
    await service.saveClaimedAssetIds(["asset-1", "asset-2"]);
    expect(await service.loadClaimedAssetIds()).toEqual(["asset-1", "asset-2"]);
  });

  it("returns unexpired cache if available without re-fetching", async () => {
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
      timestamp: Date.now() - 5000, // 5 seconds ago
      data: [sampleItem],
    });

    const service = createGameAssetsService(repo);
    const result = await service.fetchAllAssets();

    expect(result).toHaveLength(1);
    expect(result[0].title).toBe("Test 2D Pack");
    expect(result[0].worth).toBe("$19.99");
    expect(result[0].discountPercent).toBe(100);
  });

  it("rejects stale cache containing old sources and fetches fresh", async () => {
    const staleItem = {
      id: "kenney-1",
      title: "Old Kenney Pack",
      link: "https://kenney.nl/assets/pack",
      thumbnail: "",
      description: "old",
      source: "kenney" as any,
      category: "2d" as const,
      worth: "N/A",
      discountPercent: 100,
    };

    const repo = createMockRepo({
      timestamp: Date.now() - 1000,
      data: [staleItem as any],
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("gamerpower")) {
          return {
            ok: true,
            json: async () => [
              {
                id: 101,
                title: "Fresh Deal",
                worth: "$10.00",
                thumbnail: "",
                description: "deal",
                platforms: "PC",
                type: "DLC",
                status: "Active",
              },
            ],
          };
        }
        return { ok: true, text: async () => "" };
      })
    );

    try {
      const service = createGameAssetsService(repo);
      const result = await service.fetchAllAssets();
      expect(result.some((r) => r.title === "Fresh Deal")).toBe(true);
      expect(result.some((r) => r.title === "Old Kenney Pack")).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps only 100% discounted Itch items", async () => {
    const xml = (title: string, price: string, full: string, pct: number) =>
      `<item><guid>https://a.itch.io/${title}</guid><title>${title}</title><plainTitle>${title}</plainTitle><link>https://a.itch.io/${title}</link><description>pack</description><price>${price}</price><fullPrice>${full}</fullPrice><discountpercent>${pct}</discountpercent><saleends>Thu, 29 Oct 2026 22:00:00 GMT</saleends><platforms><windows>yes</windows></platforms></item>`;
    const body = `<rss><channel>${xml("A", "$0.00", "$9.99", 100)}${xml("B", "$1.50", "$3.00", 50)}${xml("C", "0.00€", "4.00€", 99)}${xml("D", "$0.00", "$0.00", 50)}</channel></rss>`;
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      text: async () => (String(url).endsWith("page=1") ? body : ""),
    }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const service = createGameAssetsService(createMockRepo());
      const items = await service.fetchItchAssets();
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(items.map((i) => i.title).sort()).toEqual(["A", "C"]);
      expect(items.every((i) => i.discountPercent === 100)).toBe(true);
      expect(items[0].source).toBe("itch");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("maps GamerPower loot to deal fields", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => [
          {
            id: 1,
            title: "Castle Pack DLC",
            worth: "$4.99",
            end_date: "2026-11-02 23:59:00",
            platforms: "PC, Steam",
            instructions: "Claim it",
            type: "DLC",
            open_giveaway_url: "https://gp/x",
          },
        ],
      })),
    );
    try {
      const service = createGameAssetsService(createMockRepo());
      const [item] = await service.fetchGamerPowerLoot();
      expect(item.source).toBe("gamerpower");
      expect(item.worth).toBe("$4.99");
      expect(item.discountPercent).toBe(100);
      expect(item.endDate).toBe("2026-11-02 23:59:00");
      expect(item.platforms).toBe("PC, Steam");
      expect(item.type).toBe("DLC");
      expect(item.isPermanent).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
