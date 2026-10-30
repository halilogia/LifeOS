/**
 * gameAssetsService
 * Service layer for the 100% Off Game Assets & Dev Deals module.
 * Aggregates normally-paid assets that are currently 100% discounted
 * (Itch.io on-sale feeds, GamerPower loot giveaways) with caching and offline fallback.
 */

import type {
  GameAssetItem,
  AssetCategory,
  AssetHubShortcut,
} from "@/types/gameAssets.js";
import type { IGameAssetsCacheRepository } from "@/domain/repositories/IGameAssetsCacheRepository.js";
import { ChromeStorageGameAssetsRepository } from "@/infrastructure/persistence/repositories/ChromeStorageGameAssetsRepository.js";
import { logger } from "@/utils/logger.js";

const ASSETS_CACHE_EXPIRY = 20 * 60 * 1000; // 20 minutes

/**
 * Curated 100% off / deal portals
 */
export const ASSET_HUBS: AssetHubShortcut[] = [
  {
    name: "Epic Fab Limited-Time Free",
    url: "https://www.fab.com/limited-time-free",
    description: "Unreal Engine & Fab monthly 100% free developer packs",
    badge: "100% Off",
    category: "all",
  },
  {
    name: "Itch.io 100% Off Sales",
    url: "https://itch.io/game-assets/on-sale",
    description: "Indie assets and audio packs currently 100% off",
    badge: "100% Off",
    category: "all",
  },
  {
    name: "Unity Publisher of the Week",
    url: "https://assetstore.unity.com/publisher-sale",
    description:
      "Unity Asset Store weekly developer discounts and free claimables",
    badge: "Weekly Deal",
    category: "all",
  },
  {
    name: "GamerPower Loot & Assets",
    url: "https://www.gamerpower.com/loot",
    description: "Active DLC, asset pack and developer loot giveaways",
    badge: "Giveaways",
    category: "loot",
  },
  {
    name: "Steam Free Specials & DLC",
    url: "https://store.steampowered.com/search/?maxprice=free&specials=1",
    description: "Steam 100% off promotional specials and free DLCs",
    badge: "Steam Free",
    category: "all",
  },
  {
    name: "GamerPower Free Keys & Loot",
    url: "https://www.gamerpower.com/giveaways?type=loot&platform=pc",
    description: "Free limited-time developer keys, sound packs and loot",
    badge: "Free Claim",
    category: "loot",
  },
];

function inferCategoryFromText(text: string): AssetCategory {
  const lower = text.toLowerCase();
  if (
    lower.includes("3d") ||
    lower.includes("model") ||
    lower.includes("mesh") ||
    lower.includes("low poly") ||
    lower.includes("gltf") ||
    lower.includes("fbx") ||
    lower.includes("obj")
  ) {
    return "3d";
  }
  if (
    lower.includes("audio") ||
    lower.includes("sound") ||
    lower.includes("music") ||
    lower.includes("sfx") ||
    lower.includes("ost") ||
    lower.includes("track") ||
    lower.includes("voice")
  ) {
    return "audio";
  }
  if (
    lower.includes("ui") ||
    lower.includes("gui") ||
    lower.includes("icon") ||
    lower.includes("hud") ||
    lower.includes("font") ||
    lower.includes("button")
  ) {
    return "ui";
  }
  if (
    lower.includes("texture") ||
    lower.includes("material") ||
    lower.includes("pbr") ||
    lower.includes("shader") ||
    lower.includes("seamless") ||
    lower.includes("hdri")
  ) {
    return "textures";
  }
  if (
    lower.includes("loot") ||
    lower.includes("dlc") ||
    lower.includes("pack") ||
    lower.includes("giveaway")
  ) {
    return "loot";
  }
  return "2d";
}

function cleanHtmlDescription(rawHtml: string): string {
  if (!rawHtml) {return "";}
  return rawHtml
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
}

function parseXmlUsingDomOrRegex(xmlText: string): Array<{
  title: string;
  link: string;
  guid: string;
  image: string;
  description: string;
  category?: string;
  pubDate?: string;
  author?: string;
  price?: string;
  fullPrice?: string;
  discountPercent?: number;
  saleEnds?: string;
  platforms?: string;
}> {
  const results: Array<{
    title: string;
    link: string;
    guid: string;
    image: string;
    description: string;
    category?: string;
    pubDate?: string;
    author?: string;
    price?: string;
    fullPrice?: string;
    discountPercent?: number;
    saleEnds?: string;
    platforms?: string;
  }> = [];

  if (typeof DOMParser !== "undefined") {
    try {
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlText, "text/xml");
      const items = xmlDoc.querySelectorAll("item");
      items.forEach((item) => {
        const title =
          item.querySelector("plainTitle")?.textContent?.trim() ||
          item.querySelector("title")?.textContent?.trim() ||
          "";
        const link = item.querySelector("link")?.textContent?.trim() || "";
        const guid = item.querySelector("guid")?.textContent?.trim() || link;
        let image =
          item.querySelector("imageurl")?.textContent?.trim() ||
          item.querySelector("enclosure")?.getAttribute("url") ||
          "";
        const rawDesc =
          item.querySelector("description")?.textContent?.trim() || "";

        // If no imageurl, try extracting <img> src from description
        if (!image && rawDesc) {
          const imgMatch = rawDesc.match(/<img[^>]+src=["']([^"']+)["']/i);
          if (imgMatch) {
            image = imgMatch[1];
          }
        }

        const category =
          item.querySelector("category")?.textContent?.trim() || undefined;
        const pubDate =
          item.querySelector("pubDate")?.textContent?.trim() || undefined;
        const author =
          item.querySelector("creator")?.textContent?.trim() ||
          item.querySelector("author")?.textContent?.trim() ||
          undefined;
        const price =
          item.querySelector("price")?.textContent?.trim() || undefined;
        const fullPrice =
          item.querySelector("fullPrice")?.textContent?.trim() || undefined;
        const discountRaw = item
          .querySelector("discountpercent")
          ?.textContent?.trim();
        const saleEnds =
          item.querySelector("saleends")?.textContent?.trim() || undefined;
        const platformsEl = item.querySelector("platforms");
        const platforms = platformsEl
          ? Array.from(platformsEl.children)
              .filter((c) => c.textContent?.trim().toLowerCase() === "yes")
              .map((c) => c.tagName)
              .join(", ") || undefined
          : undefined;

        if (title && link) {
          results.push({
            title,
            link,
            guid,
            image,
            description: cleanHtmlDescription(rawDesc),
            category,
            pubDate,
            author,
            price,
            fullPrice,
            discountPercent: discountRaw ? Number(discountRaw) : undefined,
            saleEnds,
            platforms,
          });
        }
      });
      return results;
    } catch (e) {
      logger.warn("DOMParser failed, falling back to regex parser", e);
    }
  }

  // Regex fallback
  const itemMatches = xmlText.match(/<item[\s\S]*?>[\s\S]*?<\/item>/gi) || [];
  for (const itemXml of itemMatches) {
    const getTag = (tag: string) => {
      const m = itemXml.match(
        new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"),
      );
      if (!m) {return "";}
      return m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1").trim();
    };
    const getAttr = (tag: string, attr: string) => {
      const m = itemXml.match(new RegExp(`<${tag}[^>]*${attr}=["']([^"']+)["']`, "i"));
      return m ? m[1] : "";
    };

    const title = getTag("plainTitle") || getTag("title");
    const link = getTag("link");
    const guid = getTag("guid") || link;
    let image = getTag("imageurl") || getAttr("enclosure", "url");
    const rawDesc = getTag("description");
    if (!image && rawDesc) {
      const imgMatch = rawDesc.match(/<img[^>]+src=["']([^"']+)["']/i);
      if (imgMatch) {image = imgMatch[1];}
    }
    const category = getTag("category") || undefined;
    const pubDate = getTag("pubDate") || undefined;
    const author = getTag("creator") || getTag("author") || undefined;
    const price = getTag("price") || undefined;
    const fullPrice = getTag("fullPrice") || undefined;
    const discountRaw = getTag("discountpercent");
    const saleEnds = getTag("saleends") || undefined;
    const platformsXml = getTag("platforms");
    const platforms =
      Array.from(platformsXml.matchAll(/<(\w+)>\s*yes\s*<\/\1>/gi))
        .map((m) => m[1])
        .join(", ") || undefined;

    if (title && link) {
      results.push({
        title,
        link,
        guid,
        image,
        description: cleanHtmlDescription(rawDesc),
        category,
        pubDate,
        author,
        price,
        fullPrice,
        discountPercent: discountRaw ? Number(discountRaw) : undefined,
        saleEnds,
        platforms,
      });
    }
  }

  return results;
}

const PLATFORM_LABELS: Record<string, string> = {
  windows: "Windows",
  osx: "macOS",
  linux: "Linux",
  android: "Android",
  ios: "iOS",
  web: "Web",
};

function parsePriceNumber(price?: string): number {
  if (!price) {return NaN;}
  if (/^free$/i.test(price.trim())) {return 0;}
  return parseFloat(price.replace(/[^0-9.,]/g, "").replace(",", "."));
}

/** True when an Itch sale item is a paid asset that is currently 100% off. */

function isValidDealCache(cached: CachedGameAssets | null): boolean {
  if (!cached || !Array.isArray(cached.data) || cached.data.length === 0) {
    return false;
  }
  return cached.data.every(
    (item) =>
      item.discountPercent === 100 &&
      (item.source as string) !== "kenney" &&
      (item.source as string) !== "opengameart",
  );
}

export function isFullyDiscounted(p: {
  price?: string;
  fullPrice?: string;
  discountPercent?: number;
}): boolean {
  if (p.discountPercent === 100) {return true;}
  return parsePriceNumber(p.fullPrice) > 0 && parsePriceNumber(p.price) === 0;
}

export function createGameAssetsService(
  cacheRepo: IGameAssetsCacheRepository,
) {
  return {
    /**
     * Fetches normally-paid Itch.io assets that are currently 100% off
     */
    async fetchItchAssets(): Promise<GameAssetItem[]> {
      try {
        const feeds = [1, 2, 3].map(
          (page) => `https://itch.io/game-assets/on-sale.xml?page=${page}`,
        );

        const responses = await Promise.allSettled(
          feeds.map((url) =>
            fetch(url, { headers: { "User-Agent": "Mozilla/5.0 LifeOS" } }).then(
              (r) => (r.ok ? r.text() : ""),
            ),
          ),
        );

        const items: GameAssetItem[] = [];
        const seenUrls = new Set<string>();

        for (const res of responses) {
          if (res.status === "fulfilled" && res.value) {
            const parsed = parseXmlUsingDomOrRegex(res.value);
            for (const p of parsed) {
              if (seenUrls.has(p.link) || !isFullyDiscounted(p)) {continue;}
              seenUrls.add(p.link);

              const platformList = (p.platforms || "")
                .split(", ")
                .filter(Boolean)
                .map((k) => PLATFORM_LABELS[k.toLowerCase()] || k);

              items.push({
                id: `itch-${p.guid || p.link}`,
                title: p.title,
                link: p.link,
                thumbnail:
                  p.image ||
                  "https://img.itch.zone/aW1hZ2UyL2phbS80MTM1ODIvMjUyNDU0MTEucG5n/original/elNgTZ.png",
                description: p.description,
                source: "itch",
                category: inferCategoryFromText(p.title + " " + p.description),
                worth: p.fullPrice || p.price || "N/A",
                discountPercent: 100,
                endDate: p.saleEnds,
                platforms: ["Itch.io", ...platformList].join(", "),
                type: "Asset Pack",
                license: "100% Off Sale",
                publishedDate: p.pubDate,
                price: p.price || "$0.00",
                isPermanent: false,
              });
            }
          }
        }
        return items;
      } catch (err) {
        logger.error("gameAssetsService: Failed to fetch Itch assets:", err);
        return [];
      }
    },

    /**
     * Fetches limited-time free DLC, loot and asset giveaways from GamerPower
     */
    async fetchGamerPowerLoot(): Promise<GameAssetItem[]> {
      try {
        const res = await fetch(
          "https://www.gamerpower.com/api/giveaways?type=loot",
        );
        if (!res.ok) {return [];}
        const data = await res.json();
        if (!Array.isArray(data)) {return [];}

        return data.map((item: Record<string, unknown>) => {
          const title = (item.title as string) || "Free Loot Pack";
          const description =
            (item.description as string) || (item.instructions as string) || "";
          const inferred = inferCategoryFromText(title + " " + description);
          return {
            id: `gp-${item.id}`,
            title,
            link:
              (item.open_giveaway_url as string) ||
              (item.gamerpower_url as string) ||
              "https://www.gamerpower.com",
            thumbnail:
              (item.thumbnail as string) || (item.image as string) || "",
            description,
            source: "gamerpower" as const,
            category: inferred === "2d" ? ("loot" as const) : inferred,
            worth: (item.worth as string) || "N/A",
            discountPercent: 100,
            endDate: (item.end_date as string) || undefined,
            platforms: (item.platforms as string) || "PC",
            instructions: (item.instructions as string) || undefined,
            type: (item.type as string) || "Loot",
            license: "Limited-Time Giveaway",
            publishedDate: (item.published_date as string) || undefined,
            price: "$0.00",
            isPermanent: false,
          };
        });
      } catch (err) {
        logger.error("gameAssetsService: Failed to fetch GamerPower loot:", err);
        return [];
      }
    },

    /**
     * Master fetch with cache and multi-source aggregation
     */
    async fetchAllAssets(forceFresh = false): Promise<GameAssetItem[]> {
      if (!forceFresh) {
        const cached = await cacheRepo.getAssetsCache();
        if (
          cached &&
          Date.now() - cached.timestamp < ASSETS_CACHE_EXPIRY &&
          isValidDealCache(cached)
        ) {
          return cached.data;
        }
      }

      try {
        const [gpRes, itchRes] = await Promise.allSettled([
          this.fetchGamerPowerLoot(),
          this.fetchItchAssets(),
        ]);

        const allItems: GameAssetItem[] = [];
        if (gpRes.status === "fulfilled") {allItems.push(...gpRes.value);}
        if (itchRes.status === "fulfilled") {allItems.push(...itchRes.value);}

        // Deduplicate by URL/ID
        const uniqueMap = new Map<string, GameAssetItem>();
        for (const item of allItems) {
          if (!uniqueMap.has(item.id)) {
            uniqueMap.set(item.id, item);
          }
        }
        const merged = Array.from(uniqueMap.values());

        if (merged.length > 0) {
          await cacheRepo.setAssetsCache(merged);
          return merged;
        }

        // Fallback to expired cache if fetch yielded 0 items
        const cached = await cacheRepo.getAssetsCache();
        if (isValidDealCache(cached)) {
          return cached!.data;
        }

        return [];
      } catch (err) {
        logger.error("gameAssetsService: Failed to fetch all assets:", err);
        const cached = await cacheRepo.getAssetsCache();
        if (isValidDealCache(cached)) {
          return cached!.data;
        }
        throw err;
      }
    },

    /**
     * Claimed assets management
     */
    loadClaimedAssetIds(): Promise<string[]> {
      return cacheRepo.loadClaimedAssetIds();
    },

    saveClaimedAssetIds(ids: string[]): Promise<void> {
      return cacheRepo.saveClaimedAssetIds(ids);
    },

    getAssetHubs(): AssetHubShortcut[] {
      return ASSET_HUBS;
    },
  };
}

export type GameAssetsService = ReturnType<typeof createGameAssetsService>;

const _defaultCacheRepo = new ChromeStorageGameAssetsRepository();
export const gameAssetsService = createGameAssetsService(_defaultCacheRepo);
