/**
 * gameAssetsService
 * Service layer for game development assets & developer deals.
 * Exclusively aggregates normally-paid game dev assets (2D art, 3D models, audio, UI, textures)
 * that are currently on sale, using the real original price and discount from Itch.io.
 * Consumer games and in-game loot are explicitly excluded.
 */

import type {
  GameAssetItem,
  AssetCategory,
  AssetHubShortcut,
  CachedGameAssets,
} from "@/types/gameAssets.js";
import type { IGameAssetsCacheRepository } from "@/domain/repositories/IGameAssetsCacheRepository.js";
import { ChromeStorageGameAssetsRepository } from "@/infrastructure/persistence/repositories/ChromeStorageGameAssetsRepository.js";
import { logger } from "@/utils/logger.js";

const ASSETS_CACHE_EXPIRY = 20 * 60 * 1000; // 20 minutes

/**
 * Curated game development asset hubs & portals
 */
export const ASSET_HUBS: AssetHubShortcut[] = [
  {
    name: "Epic Fab Limited-Time Free",
    url: "https://www.fab.com/limited-time-free",
    description: "Unreal Engine & Fab monthly 100% free developer packs",
    badge: "Free Rotation",
    category: "all",
  },
  {
    name: "Itch.io Dev Asset Sales",
    url: "https://itch.io/game-assets/on-sale",
    description: "Indie assets, 3D models and audio packs currently on sale",
    badge: "On Sale",
    category: "all",
  },
  {
    name: "Unity Publisher of the Week",
    url: "https://assetstore.unity.com/publisher-sale",
    description: "Unity Asset Store weekly developer discounts and free claimables",
    badge: "Weekly Deal",
    category: "all",
  },
  {
    name: "Steam Game Dev Specials",
    url: "https://store.steampowered.com/search/?tags=493&maxprice=free",
    description: "Steam game development software, engines, and free tools",
    badge: "Free Tools",
    category: "all",
  },
  {
    name: "Fab Monthly Developer Drops",
    url: "https://www.fab.com",
    description: "Unreal Engine & Unity 3D models, textures, VFX and shaders",
    badge: "Free Packs",
    category: "all",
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
    lower.includes("obj") ||
    lower.includes("rigged") ||
    lower.includes("animation") ||
    lower.includes("character")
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
    lower.includes("voice") ||
    lower.includes("ambient")
  ) {
    return "audio";
  }
  if (
    lower.includes("ui") ||
    lower.includes("gui") ||
    lower.includes("icon") ||
    lower.includes("hud") ||
    lower.includes("font") ||
    lower.includes("button") ||
    lower.includes("vector")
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
  rawTitle: string;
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
    rawTitle: string;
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
        const rawTitle = item.querySelector("title")?.textContent?.trim() || "";
        const title =
          item.querySelector("plainTitle")?.textContent?.trim() ||
          rawTitle;
        const link = item.querySelector("link")?.textContent?.trim() || "";
        const guid = item.querySelector("guid")?.textContent?.trim() || link;
        let image =
          item.querySelector("imageurl")?.textContent?.trim() ||
          item.querySelector("enclosure")?.getAttribute("url") ||
          "";
        const rawDesc =
          item.querySelector("description")?.textContent?.trim() || "";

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
            rawTitle,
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

    const rawTitle = getTag("title");
    const title = getTag("plainTitle") || rawTitle;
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
        rawTitle,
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

/**
 * Parses a real sale into verified deal data.
 * Returns null unless itch.io provides a genuine original price that is higher
 * than the current price. Pay-what-you-want listings report $0.00 for both
 * prices, so they are rejected instead of being mislabelled as 100% off.
 */
export function analyzeAssetDeal(p: {
  price?: string;
  fullPrice?: string;
  discountPercent?: number;
}): { originalPrice: number; currentPrice: number; discountPercent: number } | null {
  const originalPrice = parsePriceNumber(p.fullPrice);
  const currentPrice = parsePriceNumber(p.price);
  if (!Number.isFinite(originalPrice) || originalPrice <= 0) {return null;}
  if (!Number.isFinite(currentPrice) || currentPrice >= originalPrice) {return null;}

  const computed = Math.round((1 - currentPrice / originalPrice) * 100);
  const discountPercent =
    p.discountPercent && p.discountPercent > 0 ? p.discountPercent : computed;
  if (discountPercent <= 0) {return null;}

  return {
    originalPrice,
    currentPrice,
    discountPercent: Math.min(discountPercent, 100),
  };
}

/**
 * Validates that cached items are real, currently discounted developer assets.
 */
function isValidDevAssetCache(cached: CachedGameAssets | null): boolean {
  if (!cached || !Array.isArray(cached.data) || cached.data.length === 0) {
    return false;
  }
  return cached.data.every((item) => {
    const src = item.source as string;
    const cat = item.category as string;
    // Reject game loot, CC0 leftovers and the legacy fabricated Fab entries
    if (
      src === "gamerpower" ||
      src === "kenney" ||
      src === "opengameart" ||
      src === "fab" ||
      cat === "loot"
    ) {
      return false;
    }
    return (
      item.discountPercent > 0 &&
      item.discountPercent <= 100 &&
      parsePriceNumber(item.worth) > 0
    );
  });
}

export function createGameAssetsService(
  cacheRepo: IGameAssetsCacheRepository,
) {
  return {
    /**
     * Fetches genuinely discounted developer assets from the Itch.io on-sale feed.
     */
    async fetchItchAssets(): Promise<GameAssetItem[]> {
      try {
        const feeds = [1, 2, 3, 4].map(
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
              if (seenUrls.has(p.link)) {continue;}
              const deal = analyzeAssetDeal(p);
              if (!deal) {continue;}
              seenUrls.add(p.link);

              const platformList = (p.platforms || "")
                .split(", ")
                .filter(Boolean)
                .map((k) => PLATFORM_LABELS[k.toLowerCase()] || k);

              items.push({
                id: `itch-${p.guid || p.link}`,
                title: p.title,
                link: p.link,
                thumbnail: p.image || "",
                description: p.description,
                source: "itch",
                category: inferCategoryFromText(p.title + " " + p.description),
                worth: p.fullPrice!,
                discountPercent: deal.discountPercent,
                endDate: p.saleEnds,
                platforms: ["Itch.io", ...platformList].join(", "),
                type: "Geliştirici Paketi",
                license: "Itch.io İndirim Kampanyası",
                publishedDate: p.pubDate,
                author: p.author,
                price: p.price,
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
     * Master fetch with cache for verified Itch.io developer deals.
     */
    async fetchAllAssets(forceFresh = false): Promise<GameAssetItem[]> {
      if (!forceFresh) {
        const cached = await cacheRepo.getAssetsCache();
        if (
          cached &&
          Date.now() - cached.timestamp < ASSETS_CACHE_EXPIRY &&
          isValidDevAssetCache(cached)
        ) {
          return cached.data;
        }
      }

      try {
        const allItems = await this.fetchItchAssets();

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
        if (isValidDevAssetCache(cached)) {
          return cached!.data;
        }

        return [];
      } catch (err) {
        logger.error("gameAssetsService: Failed to fetch all assets:", err);
        const cached = await cacheRepo.getAssetsCache();
        if (isValidDevAssetCache(cached)) {
          return cached!.data;
        }
        return [];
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
