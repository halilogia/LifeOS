export type GamePassPlatform = "pc" | "console";
export interface GamePassGame {
  id: string;
  title: string;
}

const CATALOGS: Record<GamePassPlatform, string> = {
  pc: "https://catalog.gamepass.com/sigls/v2?id=fdd9e2a7-0fee-49f6-ad69-4354098401ff&language=tr-tr&market=TR",
  console: "https://catalog.gamepass.com/sigls/v3?id=97c6c862-d28a-4907-a3d5-c401f2296a53&language=tr-tr&market=TR&platformContext=ConsoleGen8%3BConsoleGen9&subscriptionContext=cfq7ttc0khs0",
};
const cache = new Map<GamePassPlatform, { time: number; games: GamePassGame[] }>();

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) {throw new Error(`Game Pass HTTP ${response.status}`);}
  return response.json();
}

/** Only publish complete catalog snapshots; missing product details are an error. */
export async function fetchGamePassCatalog(platform: GamePassPlatform): Promise<GamePassGame[]> {
  const saved = cache.get(platform);
  if (saved && Date.now() - saved.time < 15 * 60 * 1000) {return saved.games;}

  const catalog = await getJson(CATALOGS[platform]);
  if (!Array.isArray(catalog)) {throw new Error("Invalid Game Pass catalog");}
  const ids = [...new Set(catalog.flatMap((entry) =>
    typeof entry?.id === "string" && /^[A-Z0-9]{12}$/i.test(entry.id) ? [entry.id] : [],
  ))];
  if (!ids.length) {throw new Error("Empty Game Pass catalog");}

  const games: GamePassGame[] = [];
  for (let offset = 0; offset < ids.length; offset += 50) {
    const batch = ids.slice(offset, offset + 50);
    const data = await getJson(
      `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${batch.join(",")}&market=TR&languages=tr-tr,en-us`,
    ) as { Products?: { ProductId?: string; LocalizedProperties?: { ProductTitle?: string }[] }[] };
    if (!Array.isArray(data?.Products)) {throw new Error("Invalid Game Pass products");}
    const products = new Map(data.Products.map((product) => [product.ProductId, product]));
    for (const id of batch) {
      const title = products.get(id)?.LocalizedProperties?.find((item) => item.ProductTitle)?.ProductTitle;
      if (!title) {throw new Error(`Missing Game Pass product ${id}`);}
      games.push({ id, title });
    }
  }
  games.sort((a, b) => a.title.localeCompare(b.title));
  cache.set(platform, { time: Date.now(), games });
  return games;
}

export function searchGamePassCatalog(games: GamePassGame[], query: string): GamePassGame[] {
  const normalize = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/ı/g, "i").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return words.length ? games.filter((game) => words.every((word) => normalize(game.title).includes(word))) : [];
}
