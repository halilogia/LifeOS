import type { GamePassPlatform } from "./catalog.js";

export interface GamePassPlan {
  name: string;
  ids: string[];
}
export interface GamePassIndex {
  plans: GamePassPlan[];
  ids: string[];
  checkedAt: number;
}

// Same plan IDs and platform contexts as Xbox's official catalog page.
const TIERS = [
  { name: "Game Pass Ultimate", sigl: "97c6c862-d28a-4907-a3d5-c401f2296a53", subscription: "cfq7ttc0khs0" },
  { name: "Game Pass Premium", sigl: "09a72c0d-c466-426a-9580-b78955d8173a", subscription: "cfq7ttc0p85b" },
  { name: "Game Pass Essential", sigl: "34031711-5a70-4196-bab7-45757dc2294e", subscription: "cfq7ttc0k5dj" },
];
const snapshots = new Map<GamePassPlatform, GamePassIndex>();
const pending = new Map<GamePassPlatform, Promise<GamePassIndex>>();
const key = (platform: GamePassPlatform) => `lifeos:gamepass:plans:TR:v1:${platform}`;

export async function fetchGamePassIndex(platform: GamePassPlatform): Promise<GamePassIndex> {
  let saved = snapshots.get(platform);
  if (!saved) {
    try {
      const stored = JSON.parse(localStorage.getItem(key(platform)) || "null");
      if (stored && typeof stored.checkedAt === "number" && Array.isArray(stored.ids) &&
        stored.ids.every((id: unknown) => typeof id === "string") &&
        Array.isArray(stored.plans) && stored.plans.length === 4 &&
        stored.plans.every((plan: GamePassPlan) => plan && typeof plan.name === "string" && Array.isArray(plan.ids) && plan.ids.every((id) => typeof id === "string"))) {
        saved = stored;
      }
    } catch { /* Storage is optional. */ }
  }
  if (saved && Date.now() >= saved.checkedAt && Date.now() - saved.checkedAt < 15 * 60 * 1000) { return saved; }
  const existing = pending.get(platform);
  if (existing) { return existing; }

  const load = async (): Promise<GamePassIndex> => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    const tiers = [...TIERS, platform === "pc"
      ? { name: "PC Game Pass", sigl: "609d944c-d395-4c0a-9ea4-e9f39b52c1ad", subscription: "cfq7ttc0kgq8" }
      : { name: "Game Pass for Console", sigl: "f6f1f99f-9b49-4ccd-b3bf-4d9767a77f5e", subscription: "cfq7ttc0k6l8" }];
    try {
      const plans = await Promise.all(tiers.map(async (tier) => {
        const params = new URLSearchParams({ id: tier.sigl, language: "tr-tr", market: "TR",
          platformContext: platform === "pc" ? "pc" : "ConsoleGen8;ConsoleGen9", subscriptionContext: tier.subscription });
        const response = await fetch(`https://catalog.gamepass.com/sigls/v3?${params}`, { signal });
        if (!response.ok) { throw new Error(`Game Pass plan HTTP ${response.status}`); }
        const data: unknown = await response.json();
        if (!Array.isArray(data)) { throw new Error("Invalid Game Pass plan"); }
        const ids = [...new Set<string>(data.flatMap((entry) =>
          typeof entry?.id === "string" && /^[A-Z0-9]{12}$/i.test(entry.id) ? [entry.id.toUpperCase()] : [],
        ))];
        if (!data.some((entry) => entry?.siglId === tier.sigl)) { throw new Error("Missing Game Pass plan metadata"); }
        return { name: tier.name, ids };
      }));
      const index = { plans, ids: [...new Set(plans.flatMap((plan) => plan.ids))], checkedAt: Date.now() };
      if (!index.ids.length) { throw new Error("Empty Game Pass catalog"); }
      snapshots.set(platform, index);
      try { localStorage.setItem(key(platform), JSON.stringify(index)); } catch { /* Memory cache remains available. */ }
      return index;
    } catch (error) { controller.abort(); throw error; }
  };
  const lookup = load();
  pending.set(platform, lookup);
  try { return await lookup; } finally { pending.delete(platform); }
}
