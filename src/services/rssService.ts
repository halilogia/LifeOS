/**
 * rssService.ts
 * RSS feed fetching, XML parsing, and item extraction.
 * Runs in background service worker (CORS-safe with host_permissions).
 * Security: all content extracted via textContent — no innerHTML, no XSS.
 * Clean Architecture - Application Service.
 */

import type { RssFeed, RssItem } from "@/domain/repositories/IRssRepository.js";
import { rssRepository } from "@/infrastructure/persistence/ChromeStorageRssRepository.js";
import { logger } from "@/utils/logger.js";

/** Basit string hash — deterministik item/feed ID üretimi */
export function hashString(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h2 >>> 0).toString(16).padStart(8, "0") +
    (h1 >>> 0).toString(16).padStart(8, "0")
  );
}

function parseDateText(raw: string, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const t = Date.parse(raw);
  return Number.isNaN(t) ? fallback : t;
}

// DOMParser background service worker'da YOK. Bu yüzden hafif XML parser
// yazıldı: tagsoup-style — `<channel>...</channel>` ve `<item>...</item>` bloklarını
// regex ile yakalar, nested elementleri (description içindeki HTML) escape eder.
// Not: Bu parser RSS 2.0 + Atom standart yapısını hedefler; malformed feed'ler
// ya kısmi veri ya da hata döner.


function decodeEntities(input: string): string {
  if (!input) {return "";}
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16)),
    );
}

function cleanXmlContent(raw: string): string {
  if (!raw) {return "";}
  const cdata = raw.match(/<!\[CDATA\[([\s\S]*?)\]\]>/i);
  const text = cdata ? cdata[1] : raw;
  return decodeEntities(text)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTagValue(xml: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = xml.match(re);
  return m ? cleanXmlContent(m[1]) : "";
}

function extractTagAttr(xml: string, tag: string, attr: string): string {
  const re = new RegExp(`<${tag}\\s+[^>]*?${attr}=["']([^"']+)["'][^>]*>`, "i");
  const m = xml.match(re);
  return m ? m[1].trim() : "";
}

function extractFirstImage(xml: string): string {
  const candidates = [
    extractTagAttr(xml, "enclosure", "url"),
    extractTagAttr(xml, "media:content", "url"),
    extractTagAttr(xml, "media:thumbnail", "url"),
    extractTagAttr(xml, "itunes:image", "href"),
    extractTagAttr(xml, "img", "src"),
  ];
  return candidates.find(Boolean) || "";
}

export function parseRssFeedDirect(
  xml: string,
  feedId: string,
  feedUrl: string,
): { title: string; siteUrl: string; items: RssItem[] } {
  const channelMatch = xml.match(/<channel[\s>]([\s\S]*?)<\/channel>/i);
  const channelContent = channelMatch ? channelMatch[1] : xml;

  const channelTitle = extractTagValue(channelContent, "title") || "Haber Feed";
  let siteUrl =
    extractTagAttr(channelContent, "link", "href") ||
    extractTagValue(channelContent, "link");
  if (!siteUrl) {
    try {
      siteUrl = new URL(feedUrl).origin;
    } catch {
      siteUrl = feedUrl;
    }
  }

  const itemMatches =
    xml.match(/<item[\s>]([\s\S]*?)<\/item>/gi) ||
    xml.match(/<entry[\s>]([\s\S]*?)<\/entry>/gi) ||
    [];
  const now = Date.now();

  const items: RssItem[] = itemMatches
    .map((block) => {
      const title = extractTagValue(block, "title") || "(Başlıksız)";
      const link =
        extractTagAttr(block, "link", "href") ||
        extractTagValue(block, "link") ||
        extractTagValue(block, "guid") ||
        feedUrl;
      const guid =
        extractTagValue(block, "guid") ||
        extractTagValue(block, "id") ||
        link;
      const rawDate =
        extractTagValue(block, "pubDate") ||
        extractTagValue(block, "published") ||
        extractTagValue(block, "updated");
      const pubDate = parseDateText(rawDate, now);
      const description =
        extractTagValue(block, "description") ||
        extractTagValue(block, "summary") ||
        extractTagValue(block, "content") ||
        "";
      const imageUrl = extractFirstImage(block);

      return {
        id: hashString(`${feedId}:${guid}:${pubDate}`),
        feedId,
        title,
        link,
        description: description.slice(0, 500),
        pubDate,
        read: false,
        savedAt: now,
        ...(imageUrl ? { imageUrl } : {}),
      };
    })
    .sort((a, b) => b.pubDate - a.pubDate);

  return { title: channelTitle, siteUrl, items };
}

/** Feed çek + parse et + kaydet. Başarısızsa lastError işaretle. */
export async function syncFeed(
  feed: RssFeed,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    const res = await fetch(feed.url, {
      signal: controller.signal,
      credentials: "omit",
      headers: {
        Accept:
          "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
      },
    });
    clearTimeout(timeout);

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const xml = await res.text();
    const parsed = parseRssFeedDirect(xml, feed.id, feed.url);
    if (parsed.items.length === 0 && !parsed.title) {
      throw new Error("Geçersiz XML veya boş feed");
    }

    await rssRepository.addItems(parsed.items);

    const updatedFeed: RssFeed = {
      ...feed,
      title: feed.title || parsed.title,
      siteUrl: feed.siteUrl || parsed.siteUrl,
      lastFetchedAt: Date.now(),
      lastError: undefined,
    };

    const feeds = await rssRepository.getFeeds();
    await rssRepository.saveFeeds(
      feeds.map((f) => (f.id === feed.id ? updatedFeed : f)),
    );

    logger.info(
      `[RssService] "${feed.title}" senkronize edildi (${parsed.items.length} item)`,
    );
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Bilinmeyen hata";
    const feeds = await rssRepository.getFeeds();
    await rssRepository.saveFeeds(
      feeds.map((f) =>
        f.id === feed.id
          ? { ...f, lastError: message, lastFetchedAt: Date.now() }
          : f,
      ),
    );
    logger.error(`[RssService] "${feed.title}" çekilemedi: ${message}`);
    return { ok: false, error: message };
  }
}

/** Tüm feed'leri sırayla senkronize et */
export async function syncAllFeeds(): Promise<void> {
  const feeds = await rssRepository.getFeeds();
  for (const feed of feeds) {
    await syncFeed(feed);
  }
}

/** URL'den feed kaydet (sağ tık veya manuel ekleme) */
export async function registerFeed(
  url: string,
  fallbackTitle?: string,
): Promise<{ ok: boolean; error?: string }> {
  let feedUrl = url.trim();
  if (!feedUrl) {
    return { ok: false, error: "URL boş" };
  }
  if (!/^https?:\/\//i.test(feedUrl)) {
    feedUrl = `https://${feedUrl}`;
  }
  if (/^(https?:\/\/)?(www\.)?trthaber\.com\/?$/i.test(feedUrl)) {
    feedUrl = "https://www.trthaber.com/manset_articles.rss";
  }

  const feeds = await rssRepository.getFeeds();
  if (feeds.some((f) => f.url === feedUrl)) {
    return { ok: false, error: "Bu feed zaten kayıtlı" };
  }

  const siteUrl = (() => {
    try {
      return new URL(feedUrl).origin;
    } catch {
      return feedUrl;
    }
  })();

  const newFeed: RssFeed = {
    id: hashString(feedUrl),
    title: fallbackTitle || siteUrl,
    url: feedUrl,
    siteUrl,
    lastFetchedAt: 0,
  };

  await rssRepository.addFeed(newFeed);
  const result = await syncFeed(newFeed);
  return result.ok
    ? { ok: true }
    : {
        ok: true,
        error: `Kaydedildi ama ilk çekme başarısız: ${result.error}`,
      };
}


export function getFaviconUrl(siteUrl: string): string {
  try {
    const origin = new URL(siteUrl).origin;
    return "https://www.google.com/s2/favicons?domain=" + origin.replace("https://", "").replace("http://", "") + "&sz=32";
  } catch {
    return '';
  }
}

const RSS_SAVED_IDS_KEY = "rss_saved_ids";

/** Kaydedilen haber kimliklerini sync storage'dan getirir. */
export function getSavedRssIds(): Promise<string[]> {
  return new Promise((resolve) => {
    chrome.storage.sync.get([RSS_SAVED_IDS_KEY], (res) => {
      const ids = Array.isArray(res[RSS_SAVED_IDS_KEY]) ? res[RSS_SAVED_IDS_KEY] : [];
      resolve(ids);
    });
  });
}

/** Kaydedilen haber kimliklerini sync storage'a yazar. */
export function setSavedRssIds(ids: string[]): void {
  chrome.storage.sync.set({ [RSS_SAVED_IDS_KEY]: ids });
}
