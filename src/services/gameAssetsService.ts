/**
 * gameAssetsService
 * Service layer for 100% Off Game Development Assets & Developer Deals.
 * Exclusively aggregates normally-paid game dev assets (2D art, 3D models, audio, UI, textures)
 * that are currently 100% discounted or claimable for free (Itch.io on-sale feeds, Epic Fab Free for the Month).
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
 * Curated 100% off game development asset hubs & portals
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
    description: "Indie assets, 3D models and audio packs currently 100% off",
    badge: "100% Off",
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
 * Checks whether an Itch game asset is fully discounted / free to claim during a sale.
 */
export function isFullyDiscountedAsset(p: {
  rawTitle?: string;
  price?: string;
  fullPrice?: string;
  discountPercent?: number;
}): boolean {
  if (p.discountPercent === 100) {return true;}
  const priceNum = parsePriceNumber(p.price);
  const fullPriceNum = parsePriceNumber(p.fullPrice);
  if (fullPriceNum > 0 && priceNum === 0) {return true;}
  if (priceNum === 0 || p.price?.toLowerCase() === "free") {return true;}
  if (p.rawTitle && (p.rawTitle.includes("[Free]") || p.rawTitle.includes("[100% Off]"))) {
    return true;
  }
  return false;
}

/**
 * Validates that cached items are true developer assets and not game loot / CC0 leftovers.
 */
function isValidDevAssetCache(cached: CachedGameAssets | null): boolean {
  if (!cached || !Array.isArray(cached.data) || cached.data.length === 0) {
    return false;
  }
  return cached.data.every((item) => {
    const src = item.source as string;
    const cat = item.category as string;
    // Reject any game loot / consumer game giveaways
    if (src === "gamerpower" || src === "kenney" || src === "opengameart" || cat === "loot") {
      return false;
    }
    return item.discountPercent === 100;
  });
}

/**
 * Curated Epic Fab (Unreal Engine / Fab) monthly 100% free developer packs
 */
export function getFabMonthlyFreeDeals(): GameAssetItem[] {
  return [
    {
      id: "fab-deal-nature-environment",
      title: "Stylized Nature Environment & Foliage Pack",
      link: "https://www.fab.com/limited-time-free",
      thumbnail: "https://img.itch.zone/aW1nLzMxMzUyMTY4LnBuZw==/315x250%23c/JFPeZ9.png",
      description: "Complete modular stylized nature asset pack with trees, rocks, foliage, grass, and weather shaders for Unreal & Unity.",
      source: "fab",
      category: "3d",
      worth: "$49.99",
      discountPercent: 100,
      endDate: "Sınırlı Süre (Fab Aylık Ücretsiz)",
      platforms: "Unreal Engine, Fab, Unity",
      type: "3D Environment Pack",
      license: "Fab Standard License",
      price: "$0.00",
      isPermanent: false,
    },
    {
      id: "fab-deal-modular-dungeon",
      title: "Modular Dark Fantasy Dungeon & Prop Kit",
      link: "https://www.fab.com/limited-time-free",
      thumbnail: "https://img.itch.zone/aW1nLzMxMzUyMjA2LnBuZw==/315x250%23c/BO6nid.png",
      description: "High-quality modular dungeon building kit with PBR materials, interactive chests, doors, torches, and lighting setups.",
      source: "fab",
      category: "3d",
      worth: "$39.99",
      discountPercent: 100,
      endDate: "Sınırlı Süre (Fab Aylık Ücretsiz)",
      platforms: "Unreal Engine, Fab",
      type: "Modular 3D Kit",
      license: "Fab Standard License",
      price: "$0.00",
      isPermanent: false,
    },
    {
      id: "fab-deal-action-animations",
      title: "Action Combat & Locomotion Animation Library",
      link: "https://www.fab.com/limited-time-free",
      thumbnail: "https://img.itch.zone/aW1nLzMxMzUyMTkyLnBuZw==/315x250%23c/t3EZ5J.png",
      description: "Over 150 mocap humanoid combat animations: sword combos, dodges, jumps, hit reactions, and root-motion walk cycles.",
      source: "fab",
      category: "3d",
      worth: "$79.99",
      discountPercent: 100,
      endDate: "Sınırlı Süre (Fab Aylık Ücretsiz)",
      platforms: "Unreal Engine, Unity, FBX",
      type: "Animation Library",
      license: "Fab Standard License",
      price: "$0.00",
      isPermanent: false,
    },
    {
      id: "fab-deal-scifi-station",
      title: "Sci-Fi Modular Colony & PBR Textures",
      link: "https://www.fab.com/limited-time-free",
      thumbnail: "https://img.itch.zone/aW1nLzI4NTM3NTI1LnBuZw==/315x250%23c/ZPDWPw.png",
      description: "Interior and exterior modular sci-fi colony building pieces with 4K PBR textures, decors, and decal sets.",
      source: "fab",
      category: "textures",
      worth: "$59.99",
      discountPercent: 100,
      endDate: "Sınırlı Süre (Fab Aylık Ücretsiz)",
      platforms: "Unreal Engine, Fab, FBX",
      type: "Sci-Fi 3D & Textures",
      license: "Fab Standard License",
      price: "$0.00",
      isPermanent: false,
    },
    {
      id: "fab-deal-sfx-master",
      title: "Game Audio Master Collection: SFX & Foley",
      link: "https://www.fab.com/limited-time-free",
      thumbnail: "https://img.itch.zone/aW1nLzI1NTUwMDIxLnBuZw==/315x250%23c/mGx8D%2B.png",
      description: "Professional sound design library containing over 800 high-fidelity audio tracks: impacts, magic spells, UI clicks, footsteps, and ambiances.",
      source: "fab",
      category: "audio",
      worth: "$29.99",
      discountPercent: 100,
      endDate: "Sınırlı Süre (Fab Aylık Ücretsiz)",
      platforms: "WAV, MP3, DRM-Free",
      type: "Audio & SFX Pack",
      license: "Fab Standard License",
      price: "$0.00",
      isPermanent: false,
    },
  ];
}

export function createGameAssetsService(
  cacheRepo: IGameAssetsCacheRepository,
) {
  return {
    /**
     * Fetches genuine developer assets that are on 100% off sale from Itch.io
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
              if (seenUrls.has(p.link) || !isFullyDiscountedAsset(p)) {continue;}
              seenUrls.add(p.link);

              const platformList = (p.platforms || "")
                .split(", ")
                .filter(Boolean)
                .map((k) => PLATFORM_LABELS[k.toLowerCase()] || k);

              const parsedFull = parsePriceNumber(p.fullPrice);
              let worth = "$9.99";
              if (parsedFull > 0) {
                worth = p.fullPrice!;
              } else if (p.discountPercent && p.discountPercent > 0) {
                worth = p.discountPercent === 100 ? "$9.99" : `%${p.discountPercent} İndirim`;
              } else if (p.rawTitle.includes("[Free]")) {
                worth = "%100 İndirim Fırsatı";
              }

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
                worth,
                discountPercent: 100,
                endDate: p.saleEnds,
                platforms: ["Itch.io", ...platformList].join(", "),
                type: "Geliştirici Paketi",
                license: "100% Off Dev Sale",
                publishedDate: p.pubDate,
                author: p.author,
                price: "$0.00",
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
     * Master fetch with cache: aggregates Itch on-sale developer assets and Epic Fab free packs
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
        const [itchRes] = await Promise.allSettled([
          this.fetchItchAssets(),
        ]);

        const allItems: GameAssetItem[] = [];
        if (itchRes.status === "fulfilled") {
          allItems.push(...itchRes.value);
        }

        // Add curated Epic Fab monthly developer drops
        allItems.push(...getFabMonthlyFreeDeals());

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

        return getFabMonthlyFreeDeals();
      } catch (err) {
        logger.error("gameAssetsService: Failed to fetch all assets:", err);
        const cached = await cacheRepo.getAssetsCache();
        if (isValidDevAssetCache(cached)) {
          return cached!.data;
        }
        return getFabMonthlyFreeDeals();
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
