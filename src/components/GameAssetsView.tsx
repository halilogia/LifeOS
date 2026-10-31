/**
 * GameAssetsView.tsx
 * 100% Off Game Assets view: 2D/3D models, audio, UI packs, textures, and developer deals.
 * Implements Layout Assembly Pattern with extracted subcomponents.
 */

import { Language } from "@/types/types.js";
import { translations } from "@/utils/i18n.js";
import { useGameAssets } from "@/presentation/hooks/useGameAssets.js";
import { AssetHubsBar } from "@/components/gameassets/AssetHubsBar.js";
import { GameAssetsFilterBar } from "@/components/gameassets/GameAssetsFilterBar.js";
import { GameAssetCard } from "@/components/gameassets/GameAssetCard.js";

interface GameAssetsViewProps {
  lang: Language;
}

export function GameAssetsView({ lang }: GameAssetsViewProps) {
  const t = translations[lang];
  const {
    filteredAssets,
    category,
    setCategory,
    source,
    setSource,
    searchQuery,
    setSearchQuery,
    claimedIds,
    handleClaimToggle,
    loading,
    error,
    loadAssets,
    assetHubs,
    categoryCounts,
  } = useGameAssets({ lang });

  return (
    <div id="game-assets-view" className="view-content active">
      <div className="game-assets-container">
        {/* Curated Hubs Shortcuts */}
        <AssetHubsBar
          hubs={assetHubs}
          titleLabel={t.game_assets_hubs_title || "⚡ 100% İndirim & Fırsat Portalları (Quick Hubs)"}
        />

        {/* Filter and Search Bar */}
        <GameAssetsFilterBar
          category={category}
          source={source}
          searchQuery={searchQuery}
          categoryCounts={categoryCounts}
          onCategoryChange={setCategory}
          onSourceChange={setSource}
          onSearchChange={setSearchQuery}
          onRefresh={() => void loadAssets(true)}
          loading={loading}
          t={t}
        />

        {/* Loading State */}
        {loading && (
          <div className="free-games-loading">
            <div className="spinner"></div>
            <p>{t.game_assets_loading || "100% indirimli varlıklar taranıyor..."}</p>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="free-games-error">
            <p>{t.game_assets_error || "Varlıklar yüklenirken bir sorun oluştu."}</p>
            <button
              type="button"
              id="game-assets-retry-btn"
              onClick={() => void loadAssets(true)}
            >
              {t.retry || "Tekrar Dene"}
            </button>
          </div>
        )}

        {/* Assets Grid */}
        {!loading && !error && (
          <div className="free-games-grid game-assets-grid">
            {filteredAssets.length === 0 ? (
              <div className="free-games-empty">
                <svg
                  width="48"
                  height="48"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{
                    color: "var(--text-secondary)",
                    opacity: 0.5,
                    marginBottom: "12px",
                  }}
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="8" y1="12" x2="16" y2="12" />
                </svg>
                <p style={{ color: "var(--text-secondary)", fontSize: "0.95rem" }}>
                  {t.game_assets_no_match || "Arama kriterlerine uygun geliştirici varlığı bulunamadı."}
                </p>
              </div>
            ) : (
              filteredAssets.map((asset) => (
                <GameAssetCard
                  key={asset.id}
                  asset={asset}
                  lang={lang}
                  claimed={claimedIds.includes(asset.id)}
                  onClaimToggle={handleClaimToggle}
                  getAssetLabel={t.game_assets_claim_btn || "Fırsatı Yakala"}
                  badge100Label={t.game_assets_badge_100 || "100% İNDİRİM"}
                  claimedLabel={t.game_assets_saved || "Kaydedildi"}
                  freeLabel={t.worth_free || "Ücretsiz"}
                />
              ))
            )}
          </div>
        )}

        {/* Footer Attribution */}
        <footer className="game-assets-attribution-footer game-assets-attribution">
          <p>
            100% off game development asset feeds provided by{" "}
            <a href="https://itch.io/game-assets/on-sale" target="_blank" rel="noopener noreferrer">
              Itch.io
            </a>{" "}
            &{" "}
            <a href="https://www.fab.com/limited-time-free" target="_blank" rel="noopener noreferrer">
              Epic Fab
            </a>
            .
          </p>
        </footer>
      </div>
    </div>
  );
}
