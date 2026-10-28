/**
 * Types for 100% Off Game Assets & Dev Deals module.
 * Feeds from Itch.io on-sale (100% discounted) and GamerPower Loot giveaways.
 */

export type AssetCategory =
  | "all"
  | "2d"
  | "3d"
  | "audio"
  | "ui"
  | "textures"
  | "loot";

export type AssetSource =
  | "all"
  | "gamerpower"
  | "itch"
  | "fab"
  | "unity"
  | "steam"
  | "other";

export interface GameAssetItem {
  id: string;
  title: string;
  thumbnail: string;
  link: string;
  description: string;
  source: Exclude<AssetSource, "all">;
  category: AssetCategory;
  worth: string; // original price, e.g. "$19.99", "N/A"
  discountPercent: number; // 100 for fully discounted deals
  endDate?: string; // sale / giveaway end, e.g. "2026-11-02 23:59:00"
  platforms?: string; // "Steam, PC", "Itch.io"
  instructions?: string;
  type?: string; // "DLC", "Loot", "Asset Pack"
  license?: string;
  author?: string;
  publishedDate?: string;
  price?: string; // "$0.00" or original price if discounted
  isPermanent?: boolean;
}

export interface CachedGameAssets {
  timestamp: number;
  data: GameAssetItem[];
}

export interface AssetHubShortcut {
  name: string;
  url: string;
  description: string;
  badge?: string;
  category: "3d" | "2d" | "audio" | "ui" | "textures" | "loot" | "all";
}
