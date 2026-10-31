/**
 * Types for 100% Off Game Assets & Dev Deals module.
 * Exclusively covers game development assets (2D, 3D, audio, UI, textures)
 * that are normally paid but currently 100% discounted or free to claim.
 * Consumer games and in-game loot belong to the Free Games module.
 */

export type AssetCategory =
  | "all"
  | "2d"
  | "3d"
  | "audio"
  | "ui"
  | "textures";

export type AssetSource =
  | "all"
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
  worth: string; // original price, e.g. "$19.99", "$49.99", "100% Off"
  discountPercent: number; // 100 for fully discounted deals
  endDate?: string; // sale / giveaway end, e.g. "Wed, 04 Nov 2026 18:00:00 GMT"
  platforms?: string; // "Itch.io, DRM-Free", "Unreal Engine, Fab", "Unity Asset Store"
  instructions?: string;
  type?: string; // "Asset Pack", "3D Models", "2D Sprites", "Audio Kit"
  license?: string;
  author?: string;
  publishedDate?: string;
  price?: string; // "$0.00"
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
  category: "3d" | "2d" | "audio" | "ui" | "textures" | "all";
}
