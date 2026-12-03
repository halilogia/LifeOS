/**
 * NewsView.tsx
 * Modern Haber & Kamu Kariyer Portalı (Kariyer Bankası Standardı)
 * - Çoklu kanal beslemeleri (Son Dakika, Kamu İlanları, Gündem, Ekonomi, Teknoloji, vb.)
 * - Hero / Öne Çıkan Manşet Kartı
 * - Görsel 16:9 Thumbnail'li Grid Haber Kartları
 * - Kategori ve Kaynak Filtreleme Hapları (Pill Bar)
 * - Anlık Arama ve Yerel Kaydetme (Bookmark)
 * - Minimalist, modern koyu tema & glassmorphism
 */

import { useCallback, useEffect, useMemo, useState } from "preact/hooks";
import type { Language } from "@/types/types.js";
import { getTranslation } from "@/utils/i18n.js";
import type { RssFeed, RssItem } from "@/domain/repositories/IRssRepository.js";
import { rssRepository } from "@/infrastructure/persistence/ChromeStorageRssRepository.js";
import { getFaviconUrl, hashString, registerFeed, syncFeed } from "@/services/rssService.js";

interface NewsViewProps {
  lang: Language;
}

interface StarterFeedDef {
  id: string;
  title: string;
  url: string;
  category: string;
  icon: string;
}

const STARTER_FEEDS: StarterFeedDef[] = [
  {
    id: "feed_kariyer",
    title: "Kariyer Bankası - Manşet",
    url: "https://kariyerbankasi.net/feed/",
    category: "Kamu İlanları",
    icon: "🏛️",
  },
  {
    id: "feed_kariyer_belediye",
    title: "Belediye Personel Alımları",
    url: "https://kariyerbankasi.net/kategori/belediye-personel-alimlari/feed/",
    category: "Belediye",
    icon: "🏢",
  },
  {
    id: "feed_kariyer_askeri",
    title: "Askeri Personel Alımı (MSB/TSK)",
    url: "https://kariyerbankasi.net/kategori/askeri-personel-alimi/feed/",
    category: "Askeri",
    icon: "🎖️",
  },
  {
    id: "feed_kariyer_isci",
    title: "İŞKUR & Kamu İşçi Alımları",
    url: "https://kariyerbankasi.net/kategori/isci-alimi/feed/",
    category: "İşçi Alımı",
    icon: "👷",
  },
  {
    id: "feed_kariyer_sozlesmeli",
    title: "Sözleşmeli Personel Alımları",
    url: "https://kariyerbankasi.net/kategori/sozlesmeli-personel-alimlari/feed/",
    category: "Sözleşmeli",
    icon: "📋",
  },
  {
    id: "feed_kariyer_sinavlar",
    title: "KPSS & Sınav Duyuruları",
    url: "https://kariyerbankasi.net/kategori/sinavlar/feed/",
    category: "Sınavlar",
    icon: "📝",
  },
  {
    id: "feed_kamu1",
    title: "Kamu1 — Atama & Resmi Gazete",
    url: "https://www.kamu1.net/rss.xml",
    category: "Kamu1 Gündem",
    icon: "📰",
  },
  {
    id: "feed_sondakika",
    title: "Son Dakika",
    url: "https://www.trthaber.com/sondakika_articles.rss",
    category: "Son Dakika",
    icon: "⚡",
  },
  {
    id: "feed_manset",
    title: "TRT Haber - Manşet",
    url: "https://www.trthaber.com/manset_articles.rss",
    category: "Manşet",
    icon: "🔴",
  },
  {
    id: "feed_gundem",
    title: "Gündem",
    url: "https://www.trthaber.com/gundem_articles.rss",
    category: "Gündem",
    icon: "🌐",
  },
  {
    id: "feed_ekonomi",
    title: "Ekonomi & Finans",
    url: "https://www.trthaber.com/ekonomi_articles.rss",
    category: "Ekonomi",
    icon: "📈",
  },
  {
    id: "feed_teknoloji",
    title: "Bilim & Teknoloji",
    url: "https://www.trthaber.com/bilim_teknoloji_articles.rss",
    category: "Teknoloji",
    icon: "💻",
  },
  {
    id: "feed_egitim",
    title: "Eğitim & Sınavlar",
    url: "https://www.trthaber.com/egitim_articles.rss",
    category: "Eğitim",
    icon: "🎓",
  },
  {
    id: "feed_turkiye",
    title: "Türkiye Gündemi",
    url: "https://www.trthaber.com/turkiye_articles.rss",
    category: "Türkiye",
    icon: "🇹🇷",
  },
];

const CATEGORIES = [
  { id: "all", label: "🌟 Tümü", category: "all" },
  { id: "kamu", label: "🏛️ Kamu & Memur", category: "Kamu İlanları" },
  { id: "belediye", label: "🏢 Belediye Alımları", category: "Belediye" },
  { id: "askeri", label: "🎖️ Askeri (MSB)", category: "Askeri" },
  { id: "isci", label: "👷 İŞKUR İşçi", category: "İşçi Alımı" },
  { id: "sozlesmeli", label: "📋 Sözleşmeli", category: "Sözleşmeli" },
  { id: "sinavlar", label: "📝 KPSS & Sınav", category: "Sınavlar" },
  { id: "kamu1", label: "📰 Kamu1 Gündem", category: "Kamu1 Gündem" },
  { id: "sondakika", label: "⚡ Son Dakika", category: "Son Dakika" },
  { id: "manset", label: "🔴 Manşetler", category: "Manşet" },
  { id: "gundem", label: "🌐 Gündem", category: "Gündem" },
  { id: "ekonomi", label: "📈 Ekonomi", category: "Ekonomi" },
  { id: "teknoloji", label: "💻 Teknoloji", category: "Teknoloji" },
  { id: "egitim", label: "🎓 Eğitim", category: "Eğitim" },
  { id: "saved", label: "🔖 Kaydedilenler", category: "saved" },
];

const FEED_SYNC_INTERVAL_MS = 15 * 60 * 1000;

function getCategoryColor(category: string): { bg: string; text: string; border: string } {
  switch (category) {
    case "Son Dakika":
      return { bg: "rgba(239, 68, 68, 0.15)", text: "#f87171", border: "rgba(239, 68, 68, 0.3)" };
    case "Kamu İlanları":
      return { bg: "rgba(168, 85, 247, 0.15)", text: "#c084fc", border: "rgba(168, 85, 247, 0.3)" };
    case "Belediye":
      return { bg: "rgba(14, 165, 233, 0.15)", text: "#38bdf8", border: "rgba(14, 165, 233, 0.3)" };
    case "Askeri":
      return { bg: "rgba(34, 197, 94, 0.15)", text: "#4ade80", border: "rgba(34, 197, 94, 0.3)" };
    case "İşçi Alımı":
      return { bg: "rgba(249, 115, 22, 0.15)", text: "#fb923c", border: "rgba(249, 115, 22, 0.3)" };
    case "Sözleşmeli":
      return { bg: "rgba(168, 85, 247, 0.15)", text: "#d8b4fe", border: "rgba(168, 85, 247, 0.3)" };
    case "Sınavlar":
      return { bg: "rgba(234, 179, 8, 0.15)", text: "#facc15", border: "rgba(234, 179, 8, 0.3)" };
    case "Kamu1 Gündem":
      return { bg: "rgba(236, 72, 153, 0.15)", text: "#f472b6", border: "rgba(236, 72, 153, 0.3)" };
    case "Ekonomi":
      return { bg: "rgba(16, 185, 129, 0.15)", text: "#34d399", border: "rgba(16, 185, 129, 0.3)" };
    case "Teknoloji":
      return { bg: "rgba(6, 182, 212, 0.15)", text: "#38bdf8", border: "rgba(6, 182, 212, 0.3)" };
    case "Eğitim":
      return { bg: "rgba(245, 158, 11, 0.15)", text: "#fbbf24", border: "rgba(245, 158, 11, 0.3)" };
    default:
      return { bg: "rgba(99, 102, 241, 0.15)", text: "#818cf8", border: "rgba(99, 102, 241, 0.3)" };
  }
}

function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) {return "Az önce";}
  if (minutes < 60) {return `${minutes} dk önce`;}
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {return `${hours} sa önce`;}
  const days = Math.floor(hours / 24);
  if (days < 7) {return `${days} gün önce`;}
  return new Date(ts).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
}

export function NewsView({ lang }: NewsViewProps) {
  const t = getTranslation(lang);
  const [feeds, setFeeds] = useState<RssFeed[]>([]);
  const [allItems, setAllItems] = useState<RssItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [selectedFeedId, setSelectedFeedId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showAddFeedModal, setShowAddFeedModal] = useState(false);
  const [newFeedUrl, setNewFeedUrl] = useState("");
  const [newFeedTitle, setNewFeedTitle] = useState("");
  const [savedItemIds, setSavedItemIds] = useState<Set<string>>(new Set());
  const [notifyMsg, setNotifyMsg] = useState("");

  // Kaydedilen haberleri sync storage'dan yükle
  const loadSavedItems = useCallback(() => {
    chrome.storage.sync.get(["rss_saved_ids"], (res) => {
      const ids = Array.isArray(res.rss_saved_ids) ? res.rss_saved_ids : [];
      setSavedItemIds(new Set(ids));
    });
  }, []);

  const toggleBookmark = useCallback((itemId: string) => {
    setSavedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      chrome.storage.sync.set({ rss_saved_ids: Array.from(next) });
      return next;
    });
  }, []);

  // Starter feed kontrolü, kayıt ve bayat feed senkronizasyonu
  const ensureFeedsReady = useCallback(async () => {
    let existing = await rssRepository.getFeeds();

    // 1. Luna'nın bıraktığı bozuk veya ham URL başlıklı feed'leri düzelt
    let changed = false;
    const sanitizedFeeds = existing
      .filter(
        (f) =>
          !/^(https?:\/\/)?(www\.)?trthaber\.com\/?$/i.test(f.url) &&
          f.url.includes("."),
      )
      .map((f) => {
        const starter = STARTER_FEEDS.find((s) => s.url === f.url);
        if (starter && (f.title.startsWith("http") || f.title !== starter.title)) {
          changed = true;
          return { ...f, title: starter.title };
        }
        return f;
      });

    if (changed || sanitizedFeeds.length !== existing.length) {
      await rssRepository.saveFeeds(sanitizedFeeds);
      existing = sanitizedFeeds;
    }

    // 2. Eksik starter feed'leri ağ beklemeden kaydet
    const knownUrls = new Set(existing.map((f) => f.url));
    const additions: RssFeed[] = [];
    for (const starter of STARTER_FEEDS) {
      if (knownUrls.has(starter.url)) {continue;}
      let siteUrl = starter.url;
      try {
        siteUrl = new URL(starter.url).origin;
      } catch {
        /* keep raw url */
      }
      additions.push({
        id: hashString(starter.url),
        title: starter.title,
        url: starter.url,
        siteUrl,
        lastFetchedAt: 0,
      });
    }
    if (additions.length > 0) {
      existing = [...existing, ...additions];
      await rssRepository.saveFeeds(existing);
    }

    // 3. Yalnızca bayat feed'leri 4'erli gruplarla paralel senkronize et
    const staleFeeds = existing.filter(
      (f) => !f.lastFetchedAt || Date.now() - f.lastFetchedAt > FEED_SYNC_INTERVAL_MS,
    );
    for (let i = 0; i < staleFeeds.length; i += 4) {
      await Promise.allSettled(staleFeeds.slice(i, i + 4).map((f) => syncFeed(f)));
    }
  }, []);

  const readRepository = useCallback(async (): Promise<number> => {
    loadSavedItems();

    const loadedFeeds = await rssRepository.getFeeds();
    setFeeds(loadedFeeds);

    // Tüm feed'lerin item'larını topla
    const itemsMap = new Map<string, RssItem>();
    for (const f of loadedFeeds) {
      const feedItems = await rssRepository.getItems(f.id);
      // Item'a feed bilgisini ve kategorisini iliştir
      const matchedStarter = STARTER_FEEDS.find((s) => s.url === f.url);
      const categoryName = matchedStarter ? matchedStarter.category : "Haberler";
      for (const it of feedItems) {
        if (!itemsMap.has(it.link)) {
          itemsMap.set(it.link, {
            ...it,
            category: categoryName,
          });
        }
      }
    }

    const merged = Array.from(itemsMap.values()).sort(
      (a, b) => b.pubDate - a.pubDate,
    );
    setAllItems(merged);
    return merged.length;
  }, [loadSavedItems]);

  const loadAll = useCallback(async () => {
    // Önce eldeki cache'i göster, ağ senkronunu arka planda yürüt
    const cachedCount = await readRepository();
    setLoading(cachedCount === 0);
    setSyncing(true);
    try {
      await ensureFeedsReady();
      await readRepository();
    } finally {
      setSyncing(false);
      setLoading(false);
    }
  }, [ensureFeedsReady, readRepository]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleManualSync = useCallback(async () => {
    setSyncing(true);
    try {
      const currentFeeds = await rssRepository.getFeeds();
      for (let i = 0; i < currentFeeds.length; i += 4) {
        await Promise.allSettled(
          currentFeeds.slice(i, i + 4).map((f) => syncFeed(f)),
        );
      }
      await readRepository();
    } finally {
      setSyncing(false);
    }
  }, [readRepository]);

  const handleAddFeedSubmit = useCallback(async () => {
    let url = newFeedUrl.trim();
    if (!url) {return;}
    if (/^(https?:\/\/)?(www\.)?trthaber\.com\/?$/i.test(url)) {
      url = "https://www.trthaber.com/manset_articles.rss";
    }
    const res = await registerFeed(url, newFeedTitle.trim() || undefined);
    if (res.ok) {
      setNewFeedUrl("");
      setNewFeedTitle("");
      setShowAddFeedModal(false);
      setNotifyMsg("Yeni haber kaynağı başarıyla eklendi.");
      setTimeout(() => setNotifyMsg(""), 4000);
      await loadAll();
    } else {
      setNotifyMsg(`Hata: ${res.error || "Kaynak eklenemedi"}`);
    }
  }, [newFeedUrl, newFeedTitle, loadAll]);

  const handleOpenArticle = useCallback(
    async (item: RssItem) => {
      if (!item.read) {
        await rssRepository.markItemRead(item.id);
        setAllItems((prev) =>
          prev.map((it) => (it.id === item.id ? { ...it, read: true } : it)),
        );
      }
      if (item.link) {
        window.open(item.link, "_blank", "noopener,noreferrer");
      }
    },
    [],
  );

  // Filtreleme
  const filteredStories = useMemo(() => {
    return allItems.filter((item) => {
      // 1. Kategori filtresi
      if (activeCategory === "saved") {
        if (!savedItemIds.has(item.id)) {return false;}
      } else if (activeCategory !== "all") {
        const catDef = CATEGORIES.find((c) => c.id === activeCategory);
        if (catDef && item.category !== catDef.category) {return false;}
      }

      // 2. Kaynak filtresi
      if (selectedFeedId !== "all" && item.feedId !== selectedFeedId) {
        return false;
      }

      // 3. Arama sorgusu
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = item.title.toLowerCase().includes(q);
        const matchDesc = item.description.toLowerCase().includes(q);
        if (!matchTitle && !matchDesc) {return false;}
      }

      return true;
    });
  }, [allItems, activeCategory, selectedFeedId, searchQuery, savedItemIds]);

  // Hero Story (Öne Çıkan İlk Görselli Haber)
  const heroStory = useMemo(() => {
    if (activeCategory === "saved" || searchQuery.trim()) {return null;}
    return filteredStories.find((it) => it.imageUrl && it.imageUrl.length > 5) || null;
  }, [filteredStories, activeCategory, searchQuery]);

  const gridStories = useMemo(() => {
    if (!heroStory) {return filteredStories;}
    return filteredStories.filter((it) => it.id !== heroStory.id);
  }, [filteredStories, heroStory]);

  return (
    <div
      id="news-view"
      className="view-content active"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "20px",
        maxWidth: "1400px",
        margin: "0 auto",
        padding: "0 10px 40px",
        color: "#f8fafc",
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      {/* 1. ÜST HEADER & CANLI YAYIN BAR */}
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "14px",
          padding: "16px 22px",
          background: "rgba(15, 23, 42, 0.7)",
          backdropFilter: "blur(16px)",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          borderRadius: "20px",
          boxShadow: "0 10px 30px rgba(0, 0, 0, 0.3)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "6px 14px",
              borderRadius: "30px",
              background: "rgba(239, 68, 68, 0.15)",
              border: "1px solid rgba(239, 68, 68, 0.35)",
              color: "#f87171",
              fontSize: "0.78rem",
              fontWeight: 800,
              letterSpacing: "0.5px",
            }}
          >
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: "#ef4444",
                boxShadow: "0 0 10px #ef4444",
                display: "inline-block",
              }}
            />
            CANLI HABER & KARİYER
          </div>
          <div>
            <h1
              style={{
                margin: 0,
                fontSize: "1.25rem",
                fontWeight: 800,
                color: "#ffffff",
                letterSpacing: "-0.4px",
              }}
            >
              Haberler & Kamu İlanları
            </h1>
            <span style={{ fontSize: "0.78rem", color: "#94a3b8" }}>
              {allItems.length} güncel haber ve ilan yayında
            </span>
          </div>
        </div>

        {/* Sağ Arama & Aksiyon Barı */}
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <div style={{ position: "relative" }}>
            <input
              type="text"
              placeholder="Haber veya ilan ara..."
              value={searchQuery}
              onInput={(e) => setSearchQuery((e.target as HTMLInputElement).value)}
              style={{
                width: "240px",
                padding: "8px 14px 8px 34px",
                borderRadius: "20px",
                border: "1px solid rgba(255, 255, 255, 0.12)",
                background: "rgba(2, 6, 23, 0.6)",
                color: "#ffffff",
                fontSize: "0.82rem",
                outline: "none",
                transition: "border-color 0.2s",
              }}
            />
            <svg
              style={{
                position: "absolute",
                left: "11px",
                top: "50%",
                transform: "translateY(-50%)",
                pointerEvents: "none",
                color: "#64748b",
              }}
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                style={{
                  position: "absolute",
                  right: "10px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  color: "#94a3b8",
                  cursor: "pointer",
                  fontSize: "12px",
                }}
              >
                ✕
              </button>
            )}
          </div>

          <button
            onClick={handleManualSync}
            disabled={syncing}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "7px",
              padding: "8px 16px",
              borderRadius: "14px",
              border: "1px solid rgba(99, 102, 241, 0.3)",
              background: "rgba(99, 102, 241, 0.15)",
              color: "#a5b4fc",
              fontSize: "0.82rem",
              fontWeight: 700,
              cursor: "pointer",
              transition: "all 0.2s",
            }}
          >
            <svg
              style={{
                animation: syncing ? "spin 1s linear infinite" : "none",
              }}
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
            {syncing ? "Yenileniyor..." : "Yenile"}
          </button>

          <button
            onClick={() => setShowAddFeedModal(!showAddFeedModal)}
            style={{
              padding: "8px 14px",
              borderRadius: "14px",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              background: showAddFeedModal ? "rgba(255, 255, 255, 0.15)" : "rgba(255, 255, 255, 0.05)",
              color: "#e2e8f0",
              fontSize: "0.82rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {showAddFeedModal ? "✕ Kapat" : "+ Kaynak"}
          </button>
        </div>
      </header>

      {/* 2. KAYNAK EKLEME PANELİ (TOGGLE) */}
      {showAddFeedModal && (
        <div
          style={{
            padding: "16px 20px",
            background: "rgba(15, 23, 42, 0.85)",
            backdropFilter: "blur(16px)",
            border: "1px solid rgba(99, 102, 241, 0.25)",
            borderRadius: "18px",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: "0.9rem", fontWeight: 700, color: "#f8fafc" }}>
              Yeni RSS Kaynağı Ekle
            </span>
            <span style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
              (Örn: trthaber.com veya herhangi bir RSS adresi)
            </span>
          </div>
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <input
              placeholder="Kaynak Adı (Opsiyonel)"
              value={newFeedTitle}
              onInput={(e) => setNewFeedTitle((e.target as HTMLInputElement).value)}
              style={{
                flex: "0 0 200px",
                padding: "8px 12px",
                borderRadius: "10px",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                background: "rgba(2, 6, 23, 0.7)",
                color: "#fff",
                fontSize: "0.82rem",
              }}
            />
            <input
              placeholder="https://... RSS besleme adresi"
              value={newFeedUrl}
              onInput={(e) => setNewFeedUrl((e.target as HTMLInputElement).value)}
              style={{
                flex: 1,
                minWidth: "240px",
                padding: "8px 12px",
                borderRadius: "10px",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                background: "rgba(2, 6, 23, 0.7)",
                color: "#fff",
                fontSize: "0.82rem",
              }}
            />
            <button
              onClick={handleAddFeedSubmit}
              style={{
                padding: "8px 20px",
                borderRadius: "10px",
                border: "none",
                background: "#6366f1",
                color: "#ffffff",
                fontWeight: 700,
                fontSize: "0.82rem",
                cursor: "pointer",
              }}
            >
              Kaydet
            </button>
          </div>
        </div>
      )}

      {notifyMsg && (
        <div
          style={{
            padding: "10px 16px",
            borderRadius: "12px",
            background: "rgba(99, 102, 241, 0.2)",
            border: "1px solid rgba(99, 102, 241, 0.4)",
            color: "#c7d2fe",
            fontSize: "0.84rem",
            fontWeight: 600,
          }}
        >
          {notifyMsg}
        </div>
      )}

      {/* 3. KATEGORİ VE KAYNAK SEÇİM BARLARI */}
      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        {/* Kategori Hapları */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px",
            rowGap: "8px",
            paddingBottom: "4px",
          }}
        >
          {CATEGORIES.map((cat) => {
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "7px 16px",
                  borderRadius: "24px",
                  border: "1px solid",
                  borderColor: isActive ? "#6366f1" : "rgba(255, 255, 255, 0.08)",
                  background: isActive ? "rgba(99, 102, 241, 0.2)" : "rgba(15, 23, 42, 0.6)",
                  color: isActive ? "#ffffff" : "#94a3b8",
                  fontSize: "0.82rem",
                  fontWeight: isActive ? 700 : 500,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  transition: "all 0.15s ease",
                }}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Kaynak Filtresi (TRT, Kamu vb.) */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "6px",
            rowGap: "6px",
            paddingBottom: "4px",
          }}
        >
          <span style={{ fontSize: "0.72rem", color: "#64748b", fontWeight: 700, paddingRight: "4px" }}>
            KAYNAKLAR:
          </span>
          <button
            onClick={() => setSelectedFeedId("all")}
            style={{
              padding: "4px 10px",
              borderRadius: "8px",
              border: "1px solid",
              borderColor: selectedFeedId === "all" ? "rgba(255,255,255,0.3)" : "transparent",
              background: selectedFeedId === "all" ? "rgba(255,255,255,0.1)" : "transparent",
              color: selectedFeedId === "all" ? "#fff" : "#64748b",
              fontSize: "0.74rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Tüm Kanallar ({feeds.length})
          </button>
          {feeds.map((f) => {
            const isSel = selectedFeedId === f.id;
            const favicon = getFaviconUrl(f.siteUrl);
            return (
              <button
                key={f.id}
                onClick={() => setSelectedFeedId(f.id)}
                title={f.title}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "4px 10px",
                  borderRadius: "8px",
                  border: "1px solid",
                  borderColor: isSel ? "rgba(255,255,255,0.3)" : "transparent",
                  background: isSel ? "rgba(255,255,255,0.1)" : "transparent",
                  color: isSel ? "#fff" : "#94a3b8",
                  fontSize: "0.74rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  flexShrink: 0,
                  maxWidth: "240px",
                }}
              >
                {favicon && (
                  <img
                    src={favicon}
                    alt=""
                    width={14}
                    height={14}
                    loading="lazy"
                    style={{ borderRadius: "3px", flexShrink: 0 }}
                    onError={(e) => {
                      (e.currentTarget as HTMLElement).style.display = "none";
                    }}
                  />
                )}
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {f.title}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. YÜKLENİYOR VEYA BOŞ DURUM */}
      {loading ? (
        <div style={{ textAlign: "center", padding: "60px 20px" }}>
          <div
            style={{
              display: "inline-block",
              width: "36px",
              height: "36px",
              border: "3px solid rgba(99, 102, 241, 0.3)",
              borderTopColor: "#6366f1",
              borderRadius: "50%",
              animation: "spin 1s linear infinite",
            }}
          />
          <p style={{ marginTop: "14px", color: "#94a3b8", fontSize: "0.9rem" }}>
            Haber akışı ve kamu ilanları derleniyor...
          </p>
        </div>
      ) : filteredStories.length === 0 ? (
        <div
          style={{
            textAlign: "center",
            padding: "60px 20px",
            background: "rgba(15, 23, 42, 0.4)",
            borderRadius: "20px",
            border: "1px dashed rgba(255, 255, 255, 0.1)",
          }}
        >
          <div style={{ fontSize: "2rem", marginBottom: "10px" }}>📰</div>
          <h3 style={{ margin: 0, fontSize: "1.1rem", color: "#f8fafc" }}>
            {activeCategory === "saved"
              ? "Henüz kaydedilmiş haber bulunmuyor"
              : "Bu kategoride haber bulunamadı"}
          </h3>
          <p style={{ color: "#64748b", fontSize: "0.82rem", marginTop: "6px" }}>
            {activeCategory === "saved"
              ? "Beğendiğiniz haberleri kartın üzerindeki yer imi simgesine tıklayarak buraya ekleyebilirsiniz."
              : "Farklı bir kategori seçebilir veya üstteki 'Yenile' butonuna basabilirsiniz."}
          </p>
        </div>
      ) : (
        <>
          {/* 5. HERO / ÖNE ÇIKAN HABER KARTI (MANŞET) */}
          {heroStory && (
            <div
              onClick={() => handleOpenArticle(heroStory)}
              style={{
                position: "relative",
                borderRadius: "22px",
                overflow: "hidden",
                border: "1px solid rgba(255, 255, 255, 0.12)",
                boxShadow: "0 20px 40px rgba(0, 0, 0, 0.4)",
                cursor: "pointer",
                background: "#0f172a",
                height: "360px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "flex-end",
              }}
            >
              {heroStory.imageUrl && (
                <img
                  src={heroStory.imageUrl}
                  alt={heroStory.title}
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    transition: "transform 0.4s ease",
                  }}
                  onMouseEnter={(e) => {
                    (e.target as HTMLElement).style.transform = "scale(1.02)";
                  }}
                  onMouseLeave={(e) => {
                    (e.target as HTMLElement).style.transform = "scale(1)";
                  }}
                />
              )}
              {/* Karartma Gradyanı */}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background:
                    "linear-gradient(to top, rgba(15, 23, 42, 0.98) 0%, rgba(15, 23, 42, 0.6) 50%, rgba(15, 23, 42, 0.2) 100%)",
                }}
              />

              {/* Hero İçerik */}
              <div style={{ position: "relative", padding: "26px", zIndex: 2 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" }}>
                  <span
                    style={{
                      padding: "4px 10px",
                      borderRadius: "6px",
                      background: "#ef4444",
                      color: "#fff",
                      fontSize: "0.72rem",
                      fontWeight: 800,
                      letterSpacing: "0.5px",
                    }}
                  >
                    GÜNÜN MANŞETİ
                  </span>
                  {heroStory.category && (
                    <span
                      style={{
                        padding: "4px 10px",
                        borderRadius: "6px",
                        background: getCategoryColor(heroStory.category).bg,
                        color: getCategoryColor(heroStory.category).text,
                        border: `1px solid ${getCategoryColor(heroStory.category).border}`,
                        fontSize: "0.72rem",
                        fontWeight: 700,
                      }}
                    >
                      {heroStory.category}
                    </span>
                  )}
                  <span style={{ color: "#94a3b8", fontSize: "0.75rem" }}>
                    {formatRelativeTime(heroStory.pubDate)}
                  </span>
                </div>

                <h2
                  style={{
                    margin: 0,
                    fontSize: "1.5rem",
                    fontWeight: 800,
                    lineHeight: 1.3,
                    color: "#ffffff",
                    letterSpacing: "-0.5px",
                    maxWidth: "900px",
                  }}
                >
                  {heroStory.title}
                </h2>

                {heroStory.description && (
                  <p
                    style={{
                      margin: "8px 0 0",
                      fontSize: "0.88rem",
                      color: "#cbd5e1",
                      lineHeight: 1.5,
                      maxWidth: "850px",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {heroStory.description}
                  </p>
                )}

                <div style={{ display: "flex", alignItems: "center", gap: "12px", marginTop: "14px" }}>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "6px 14px",
                      borderRadius: "10px",
                      background: "rgba(255, 255, 255, 0.15)",
                      backdropFilter: "blur(8px)",
                      color: "#ffffff",
                      fontSize: "0.8rem",
                      fontWeight: 700,
                    }}
                  >
                    Haberi Aç ↗
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleBookmark(heroStory.id);
                    }}
                    style={{
                      background: "none",
                      border: "none",
                      color: savedItemIds.has(heroStory.id) ? "#fbbf24" : "rgba(255,255,255,0.7)",
                      fontSize: "1.1rem",
                      cursor: "pointer",
                      padding: "4px",
                    }}
                    title={savedItemIds.has(heroStory.id) ? "Kaydedildi" : "Kaydet"}
                  >
                    {savedItemIds.has(heroStory.id) ? "★" : "☆"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 6. RESPONSIVE HABER GRID'İ (Kariyer Bankası / Modern News Portal) */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
              gap: "18px",
            }}
          >
            {gridStories.map((item) => {
              const isSaved = savedItemIds.has(item.id);
              const catTheme = getCategoryColor(item.category || "Haberler");
              const sourceTitle =
                feeds.find((f) => f.id === item.feedId)?.title || "Haber";

              return (
                <article
                  key={item.id}
                  onClick={() => handleOpenArticle(item)}
                  style={{
                    position: "relative",
                    display: "flex",
                    flexDirection: "column",
                    background: "rgba(15, 23, 42, 0.65)",
                    backdropFilter: "blur(12px)",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    borderRadius: "18px",
                    overflow: "hidden",
                    cursor: "pointer",
                    transition: "transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease",
                    boxShadow: "0 6px 20px rgba(0, 0, 0, 0.2)",
                  }}
                  onMouseEnter={(e) => {
                    const el = e.currentTarget as HTMLElement;
                    el.style.transform = "translateY(-4px)";
                    el.style.borderColor = "rgba(99, 102, 241, 0.35)";
                    el.style.boxShadow = "0 12px 28px rgba(0, 0, 0, 0.35)";
                  }}
                  onMouseLeave={(e) => {
                    const el = e.currentTarget as HTMLElement;
                    el.style.transform = "translateY(0)";
                    el.style.borderColor = "rgba(255, 255, 255, 0.08)";
                    el.style.boxShadow = "0 6px 20px rgba(0, 0, 0, 0.2)";
                  }}
                >
                  {/* Görsel Kapak */}
                  <div
                    style={{
                      position: "relative",
                      width: "100%",
                      height: "170px",
                      background: "rgba(2, 6, 23, 0.8)",
                      overflow: "hidden",
                    }}
                  >
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt=""
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                        }}
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = "none";
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: "100%",
                          height: "100%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          background: "linear-gradient(135deg, #1e1b4b 0%, #0f172a 100%)",
                          color: "#6366f1",
                          fontSize: "2.5rem",
                        }}
                      >
                        📰
                      </div>
                    )}

                    {/* Kategori Rozeti */}
                    {item.category && (
                      <span
                        style={{
                          position: "absolute",
                          top: "10px",
                          left: "10px",
                          padding: "4px 9px",
                          borderRadius: "6px",
                          background: catTheme.bg,
                          color: catTheme.text,
                          border: `1px solid ${catTheme.border}`,
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          backdropFilter: "blur(6px)",
                        }}
                      >
                        {item.category}
                      </span>
                    )}

                    {/* Bookmark İkonu */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleBookmark(item.id);
                      }}
                      style={{
                        position: "absolute",
                        top: "8px",
                        right: "8px",
                        width: "32px",
                        height: "32px",
                        borderRadius: "50%",
                        background: "rgba(15, 23, 42, 0.75)",
                        backdropFilter: "blur(6px)",
                        border: "1px solid rgba(255, 255, 255, 0.12)",
                        color: isSaved ? "#fbbf24" : "rgba(255,255,255,0.7)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "14px",
                        cursor: "pointer",
                      }}
                    >
                      {isSaved ? "★" : "☆"}
                    </button>
                  </div>

                  {/* Kart Gövdesi */}
                  <div
                    style={{
                      padding: "16px",
                      display: "flex",
                      flexDirection: "column",
                      flex: 1,
                    }}
                  >
                    <h3
                      style={{
                        margin: 0,
                        fontSize: "0.95rem",
                        fontWeight: 700,
                        lineHeight: 1.4,
                        color: item.read ? "#94a3b8" : "#f8fafc",
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {item.title}
                    </h3>

                    {item.description && (
                      <p
                        style={{
                          margin: "8px 0 0",
                          fontSize: "0.78rem",
                          color: "#64748b",
                          lineHeight: 1.45,
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                          flex: 1,
                        }}
                      >
                        {item.description}
                      </p>
                    )}

                    {/* Kart Alt Bilgisi */}
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginTop: "14px",
                        paddingTop: "10px",
                        borderTop: "1px solid rgba(255, 255, 255, 0.06)",
                        fontSize: "0.72rem",
                        color: "#64748b",
                      }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                        <span
                          style={{
                            width: "6px",
                            height: "6px",
                            borderRadius: "50%",
                            background: item.read ? "#64748b" : "#fb923c",
                          }}
                        />
                        {sourceTitle}
                      </span>
                      <span>{formatRelativeTime(item.pubDate)}</span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Global CSS for spin animation */}
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
