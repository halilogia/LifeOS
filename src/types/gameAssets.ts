/**
 * Types for Game Assets & Dev Deals module.
 * Exclusively covers game development assets (2D, 3D, audio, UI, textures)
 * that are normally paid and currently on sale with a real original price.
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
  worth: string; // verified original price, e.g. "$19.99"
  discountPercent: number; // real discount percentage, e.g. 50
  endDate?: string; // sale / giveaway end, e.g. "Wed, 04 Nov 2026 18:00:00 GMT"
  platforms?: string; // "Itch.io, DRM-Free", "Unreal Engine, Fab", "Unity Asset Store"
  instructions?: string;
  type?: string; // "Asset Pack", "3D Models", "2D Sprites", "Audio Kit"
  license?: string;
  author?: string;
  publishedDate?: string;
  price?: string; // real current sale price, e.g. "$1.50"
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
