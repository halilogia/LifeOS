/**
 * GameAssetCard.tsx
 * Card component for individual game asset items.
 */

import { GameAssetItem } from "@/types/gameAssets.js";
import { Language } from "@/types/types.js";

interface GameAssetCardProps {
  asset: GameAssetItem;
  lang: Language;
  claimed: boolean;
  onClaimToggle: (id: string) => void;
  getAssetLabel: string;
  claimedLabel: string;
  freeLabel: string;
}

const SOURCE_NAMES: Record<GameAssetItem["source"], string> = {
  itch: "Itch.io",
  fab: "Epic Fab",
  unity: "Unity",
  steam: "Steam",
  other: "Fırsat",
};

export function GameAssetCard({
  asset,
  claimed,
  onClaimToggle,
  getAssetLabel,
  claimedLabel,
  freeLabel,
}: GameAssetCardProps) {
  const sourceName = SOURCE_NAMES[asset.source] || "Geliştirici Fırsatı";
  const categoryBadge = asset.category.toUpperCase();
  const hasWorth = !!asset.worth && asset.worth.toUpperCase() !== "N/A";
  const hasEnd = !!asset.endDate && asset.endDate.toUpperCase() !== "N/A";
  const hasPrice = !!asset.price && asset.price !== asset.worth;
  const discountLabel =
    asset.discountPercent >= 100 ? freeLabel : `-%${asset.discountPercent}`;
  const platformBadges = (asset.platforms || "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 4);

  return (
    <div className={`game-card asset-card ${claimed ? "claimed" : ""}`}>
      <div
        className="game-card-image"
        style={{
          backgroundImage: asset.thumbnail
            ? `url('${asset.thumbnail}')`
            : "linear-gradient(135deg, #1e293b, #0f172a)",
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <div className="game-badges">
          {hasWorth && (
            <span className="game-worth-strike asset-worth-strike">
              {asset.worth}
            </span>
          )}
          {hasPrice && (
            <span className="game-price-current asset-price-current">
              {asset.price}
            </span>
          )}
          <span className="game-worth-badge free asset-discount-badge">
            {discountLabel}
          </span>
        </div>

        {claimed && (
          <div className="game-stamp" aria-label={claimedLabel}>
            <svg
              className="game-stamp-icon"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
            <span className="game-stamp-text">{claimedLabel}</span>
          </div>
        )}
      </div>

      <div className="game-card-content">
        <div className="game-platforms-container">
          <span
            className={`game-platform-badge asset-source-${asset.source}`}
            title={`Kaynak: ${sourceName}`}
          >
            {sourceName}
          </span>
          {platformBadges.map((p) => (
            <span key={p} className="game-platform-badge asset-platform-badge">
              {p}
            </span>
          ))}
          <span className="game-platform-badge asset-cat-badge">
            {categoryBadge}
          </span>
          {asset.author && (
            <span className="game-platform-badge asset-author-badge">
              {asset.author}
            </span>
          )}
        </div>

        <h3 className="game-title" title={asset.title}>
          {asset.title}
        </h3>

        <p className="game-description" title={asset.description}>
          {asset.description || asset.instructions || ""}
        </p>

        <div className="game-card-footer">
          <span
            className="game-expiry asset-end-date"
            title={hasEnd ? asset.endDate : asset.type || ""}
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{
                marginRight: "4px",
                display: "inline-block",
                verticalAlign: "middle",
              }}
            >
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <span style={{ display: "inline-block", verticalAlign: "middle" }}>
              {hasEnd ? asset.endDate : asset.type || "—"}
            </span>
          </span>

          <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
            <button
              type="button"
              className={`game-claim-btn ${claimed ? "claimed" : "secondary-icon"}`}
              onClick={() => onClaimToggle(asset.id)}
              title={claimedLabel}
              style={{ padding: "6px 10px" }}
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill={claimed ? "currentColor" : "none"}
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
              </svg>
            </button>

            <a
              href={asset.link}
              target="_blank"
              rel="noopener noreferrer"
              className="game-claim-btn"
            >
              {getAssetLabel}
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{
                  marginLeft: "4px",
                  display: "inline-block",
                  verticalAlign: "middle",
                }}
              >
                <line x1="7" y1="17" x2="17" y2="7" />
                <polyline points="7 7 17 7 17 17" />
              </svg>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
