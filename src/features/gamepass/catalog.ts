export type GamePassPlatform = "pc" | "console";
export interface GamePassGame {
  id: string;
  title: string;
  imageUrl?: string;
}

const CATALOGS: Record<GamePassPlatform, string> = {
  pc: "https://catalog.gamepass.com/sigls/v2?id=fdd9e2a7-0fee-49f6-ad69-4354098401ff&language=tr-tr&market=TR",
  console: "https://catalog.gamepass.com/sigls/v3?id=97c6c862-d28a-4907-a3d5-c401f2296a53&language=tr-tr&market=TR&platformContext=ConsoleGen8%3BConsoleGen9&subscriptionContext=cfq7ttc0khs0",
};
const cache = new Map<GamePassPlatform, { time: number; games: GamePassGame[] }>();
const CACHE_TTL = 15 * 60 * 1000;
const storageKey = (platform: GamePassPlatform) => `lifeos:gamepass:TR:v2:${platform}`;

function readCache(platform: GamePassPlatform) {
  if (cache.has(platform)) { return cache.get(platform); }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(platform)) || "null");
    if (saved && typeof saved.time === "number" && Array.isArray(saved.games) && saved.games.length &&
      saved.games.every((game: GamePassGame) => typeof game.id === "string" && typeof game.title === "string" &&
        (game.imageUrl === undefined || (typeof game.imageUrl === "string" && game.imageUrl.startsWith("https://"))))) {
      return saved as { time: number; games: GamePassGame[] };
    }
  } catch { /* Storage may be unavailable; network lookup still works. */ }
  return undefined;
}

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { signal });
  if (!response.ok) {throw new Error(`Game Pass HTTP ${response.status}`);}
  return response.json();
}

/** Only publish complete catalog snapshots; missing product details are an error. */
export async function fetchGamePassCatalog(
  platform: GamePassPlatform,
  onProgress?: (loaded: number, total: number) => void,
  signal?: AbortSignal,
): Promise<GamePassGame[]> {
  const saved = readCache(platform);
  if (saved && Date.now() - saved.time >= 0 && Date.now() - saved.time < CACHE_TTL) {return saved.games;}

  // One deadline for the entire lookup, rather than a timeout per batch.
  const controller = new AbortController();
  const lookupSignal = AbortSignal.any([AbortSignal.timeout(20000), controller.signal, ...(signal ? [signal] : [])]);
  const catalog = await getJson(CATALOGS[platform], lookupSignal);
  if (!Array.isArray(catalog)) {throw new Error("Invalid Game Pass catalog");}
  const ids = [...new Set(catalog.flatMap((entry) =>
    typeof entry?.id === "string" && /^[A-Z0-9]{12}$/i.test(entry.id) ? [entry.id] : [],
  ))];
  if (!ids.length) {throw new Error("Empty Game Pass catalog");}

  const games: GamePassGame[] = [];
  let nextOffset = 0;
  onProgress?.(0, ids.length);
  const worker = async () => {
    while (nextOffset < ids.length) {
      lookupSignal.throwIfAborted();
      const offset = nextOffset;
      nextOffset += 50;
      const batch = ids.slice(offset, offset + 50);
      const data = await getJson(
        `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${batch.join(",")}&market=TR&languages=tr-tr,en-us`,
        lookupSignal,
      ) as { Products?: { ProductId?: string; LocalizedProperties?: { ProductTitle?: string; Images?: { ImagePurpose?: string; Uri?: string }[] }[] }[] };
      if (!Array.isArray(data?.Products)) {throw new Error("Invalid Game Pass products");}
      const products = new Map(data.Products.map((product) => [product.ProductId, product]));
      for (const id of batch) {
        const localized = products.get(id)?.LocalizedProperties?.find((item) => item.ProductTitle);
        const title = localized?.ProductTitle;
        if (!title) {throw new Error(`Missing Game Pass product ${id}`);}
        const images = localized?.Images || [];
        const image = ["Poster", "BoxArt", "Thumbnail", "SuperHeroArt"].flatMap((purpose) =>
          images.filter((item) => item.ImagePurpose === purpose && typeof item.Uri === "string"),
        ).find((item) => /^(https:\/\/|\/\/)/i.test(item.Uri!));
        const imageUrl = image?.Uri?.replace(/^\/\//, "https://");
        games.push({ id, title, ...(imageUrl ? { imageUrl } : {}) });
      }
      onProgress?.(games.length, ids.length);
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(4, Math.ceil(ids.length / 50)) }, worker));
  } catch (error) {
    controller.abort();
    throw error;
  }
  games.sort((a, b) => a.title.localeCompare(b.title));
  const snapshot = { time: Date.now(), games };
  cache.set(platform, snapshot);
  try { localStorage.setItem(storageKey(platform), JSON.stringify(snapshot)); } catch { /* Memory cache remains available. */ }
  return games;
}

export function searchGamePassCatalog(games: GamePassGame[], query: string): GamePassGame[] {
  const normalize = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/ı/g, "i").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return words.length ? games.filter((game) => words.every((word) => normalize(game.title).includes(word))) : [];
}
