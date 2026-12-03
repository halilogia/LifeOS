/**
 * translationClient.ts
 * Content-script translation pipeline (runs in the page's isolated world).
 *
 * Latency ladder, fastest → slowest:
 *   1. in-memory LRU            → ~0 ms   (same text, same tab)
 *   2. chrome.storage cache     → ~5 ms   (same text, any tab, across restarts)
 *   3. Chrome on-device engine  → ~30-100 ms (Translator API, no network)
 *   4. background cloud relay   → ~250 ms (Google translate + MyMemory fallback)
 *
 * The on-device engine (Chrome 138+, `Translator`) is the same family of
 * built-in AI models Chrome ships for local translation. It is feature
 * detected at runtime and degrades silently to the cloud path.
 *
 * NOTE: this module must stay free of logger/storage-service imports — the
 * content IIFE bundle used to crash from such collisions (see contentLogger.ts).
 */
import { contentLog, contentWarn } from "@/content/contentLogger.js";
import {
  guessSourceLanguage,
  resolveTargetLanguage,
} from "@/services/translation/langDetect.js";

/** Shared with translateService so both layers hit the same persistent cache. */
const PERSIST_STORAGE_KEY = "translation_cache";
const MEM_CACHE_LIMIT = 250;
const PERSIST_LIMIT = 300;
const PERSIST_DEBOUNCE_MS = 800;
/** Longer passages blow the on-device context and fall back to the cloud. */
const MAX_LOCAL_CHARS = 600;

export type TranslationSource = "cache" | "local" | "cloud";

export interface TranslationOutcome {
  translation: string;
  targetLang: string;
  source: TranslationSource;
}

const memCache = new Map<string, string>();
const translatorByPair = new Map<string, Promise<TranslatorInstance | null>>();

let cachedUserLang = "tr";
let initialized = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

/** Persists the in-memory cache to chrome.storage.local (debounced). */
function schedulePersist(): void {
  if (typeof chrome === "undefined" || !chrome?.storage?.local) {
    return;
  }
  if (persistTimer) {
    clearTimeout(persistTimer);
  }
  persistTimer = setTimeout(() => {
    try {
      const serialized: Record<string, string> = {};
      let count = 0;
      for (const [key, value] of memCache.entries()) {
        serialized[key] = value;
        count++;
        if (count >= PERSIST_LIMIT) {
          break;
        }
      }
      void chrome.storage.local.set({ [PERSIST_STORAGE_KEY]: serialized }, () => {
        const lastError = chrome.runtime?.lastError;
        if (lastError) {
          contentWarn("[translationClient] Cache persist failed:", lastError.message);
        }
      });
    } catch (err) {
      contentWarn("[translationClient] Cache serialize failed:", err);
    }
  }, PERSIST_DEBOUNCE_MS);
}

/** Writes to the LRU tail and refreshes persistence. */
function remember(key: string, value: string): void {
  if (memCache.size >= MEM_CACHE_LIMIT) {
    const oldest = memCache.keys().next().value;
    if (oldest !== undefined) {
      memCache.delete(oldest);
    }
  }
  memCache.set(key, value);
  schedulePersist();
}

/**
 * Warms the user language setting and hydrates the LRU from persistent cache.
 * Safe to call multiple times.
 */
export function initTranslationClient(): void {
  if (initialized) {
    return;
  }
  initialized = true;

  // One-line ground truth in the page console: which engine will be used.
  contentLog(
    typeof Translator === "undefined"
      ? "[translationClient] On-device motor yok → bulut yolu."
      : "[translationClient] On-device motor mevcut → dil paketi hazırsa yerel çeviri.",
  );

  try {
    if (typeof chrome === "undefined" || !chrome?.storage?.local) {
      return;
    }

    chrome.storage.local.get(["lang", PERSIST_STORAGE_KEY], (res) => {
      cachedUserLang = res?.lang === "en" ? "en" : "tr";
      const stored = res?.[PERSIST_STORAGE_KEY];
      if (stored && typeof stored === "object") {
        for (const [key, value] of Object.entries(
          stored as Record<string, unknown>,
        )) {
          if (typeof value === "string" && !memCache.has(key)) {
            memCache.set(key, value);
          }
        }
      }
    });

    chrome.storage.onChanged?.addListener((changes, area) => {
      if (area === "local" && changes.lang) {
        cachedUserLang = changes.lang.newValue === "en" ? "en" : "tr";
      }
    });
  } catch (err) {
    contentWarn("[translationClient] Init failed:", err);
  }
}

/** Clears the in-memory LRU and allows re-hydration (tests / reset). */
export function resetTranslationClient(): void {
  memCache.clear();
  translatorByPair.clear();
  initialized = false;
  cachedUserLang = "tr";
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
}

/**
 * Resolves (and caches) an on-device translator for a language pair.
 * Returns `null` when the engine is missing or the pack is not ready yet —
 * a pending download keeps running in the background and pays off next time.
 */
function getOnDeviceTranslator(
  sourceLang: string,
  targetLang: string,
): Promise<TranslatorInstance | null> {
  const pair = `${sourceLang}>${targetLang}`;
  const existing = translatorByPair.get(pair);
  if (existing) {
    return existing;
  }

  const pending = (async (): Promise<TranslatorInstance | null> => {
    if (typeof Translator === "undefined") {
      return null;
    }
    try {
      const availability = await Translator.availability({
        sourceLanguage: sourceLang,
        targetLanguage: targetLang,
      });
      if (availability === "unavailable") {
        return null;
      }
      if (availability !== "available") {
        // "downloadable" / "downloading": start the one-time pack download
        // fire-and-forget so the next selection is fully on-device.
        return null;
      }
      return await Translator.create({
        sourceLanguage: sourceLang,
        targetLanguage: targetLang,
      });
    } catch (err) {
      contentWarn("[translationClient] On-device translator unavailable:", err);
      return null;
    }
  })();

  translatorByPair.set(pair, pending);
  void pending.then((instance) => {
    if (!instance) {
      translatorByPair.delete(pair);
    }
  });
  return pending;
}

/**
 * Triggers the one-time language pack download without blocking the caller.
 */
function prefetchOnDevicePack(sourceLang: string, targetLang: string): void {
  if (typeof Translator === "undefined") {
    return;
  }
  const pair = `${sourceLang}>${targetLang}`;
  if (translatorByPair.has(pair)) {
    return;
  }
  try {
    void Translator.availability({
      sourceLanguage: sourceLang,
      targetLanguage: targetLang,
    })
      .then((availability) => {
        if (availability !== "downloadable" && availability !== "downloading") {
          return;
        }
        if (translatorByPair.has(pair)) {
          return;
        }
        const download = Translator!.create({
          sourceLanguage: sourceLang,
          targetLanguage: targetLang,
        })
          .then((instance) => instance)
          .catch((err: unknown) => {
            contentWarn("[translationClient] Language pack download failed:", err);
            return null;
          });
        translatorByPair.set(pair, download);
        void download.then((instance) => {
          if (instance) {
            contentWarn(
              `[translationClient] On-device pack ready: ${pair} — next translations are local.`,
            );
          } else {
            translatorByPair.delete(pair);
          }
        });
      })
      .catch(() => {
        /* availability probe is best-effort */
      });
  } catch {
    /* non-fatal: cloud path still works */
  }
}

/** Cloud relay through the background service worker. */
function requestCloudTranslation(
  text: string,
): Promise<{ translation: string; targetLang?: string }> {
  return new Promise((resolve, reject) => {
    try {
      if (!chrome.runtime?.id) {
        reject(new Error("Extension context unavailable."));
        return;
      }
      chrome.runtime.sendMessage(
        { type: "translate_text", text },
        (response: { translation?: string; targetLang?: string; error?: string }) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message || "Mesaj hatası."));
            return;
          }
          const translation = response?.translation;
          if (!translation) {
            reject(new Error(response?.error || "Çeviri yanıtı boş."));
            return;
          }
          resolve({ translation, targetLang: response?.targetLang });
        },
      );
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

/**
 * Translates a selected passage using the fastest available engine.
 */
export async function translateSelectionText(
  text: string,
): Promise<TranslationOutcome> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error("Boş metin çevrilemez.");
  }

  initTranslationClient();

  const targetLang = resolveTargetLanguage(trimmed, cachedUserLang);
  const cacheKey = `${targetLang}:${trimmed}`;

  const cached = memCache.get(cacheKey);
  if (cached !== undefined) {
    // LRU promotion
    memCache.delete(cacheKey);
    memCache.set(cacheKey, cached);
    return { translation: cached, targetLang, source: "cache" };
  }

  const sourceLang = guessSourceLanguage(trimmed);

  if (trimmed.length <= MAX_LOCAL_CHARS) {
    const translator = await getOnDeviceTranslator(sourceLang, targetLang);
    if (translator) {
      try {
        const local = (await translator.translate(trimmed)).trim();
        if (local) {
          remember(cacheKey, local);
          return { translation: local, targetLang, source: "local" };
        }
      } catch (err) {
        contentWarn("[translationClient] On-device translate failed:", err);
        translatorByPair.delete(`${sourceLang}>${targetLang}`);
      }
    }
  }

  const cloud = await requestCloudTranslation(trimmed);
  remember(cacheKey, cloud.translation);
  // User-triggered path: safe moment to fetch the on-device pack once.
  prefetchOnDevicePack(sourceLang, targetLang);

  return {
    translation: cloud.translation,
    targetLang: cloud.targetLang || targetLang,
    source: "cloud",
  };
}
