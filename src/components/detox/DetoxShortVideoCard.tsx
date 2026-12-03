import type {
  DailyShortVideoStats,
  ShortVideoPlatform,
  ShortVideoTrackerSettings,
} from "@/content/detox/shortVideoDetector.js";
import { ToggleRow } from "@/components/detox/DetoxPlatformSection.js";

interface DetoxShortVideoCardProps {
  t: Record<string, string>;
  shortVideoStats: Record<string, DailyShortVideoStats>;
  shortVideoSettings: ShortVideoTrackerSettings;
  onUpdateSettings: (
    updater:
      | Partial<ShortVideoTrackerSettings>
      | ((prev: ShortVideoTrackerSettings) => ShortVideoTrackerSettings),
  ) => void;
  onResetToday: () => void;
}

const PLATFORMS: {
  key: ShortVideoPlatform;
  label: string;
  color: string;
}[] = [
  { key: "youtube", label: "YouTube Shorts", color: "#ef4444" },
  { key: "instagram", label: "Instagram Reels", color: "#ec4899" },
  { key: "tiktok", label: "TikTok", color: "#06b6d4" },
  { key: "facebook", label: "Facebook Reels", color: "#3b82f6" },
];

function getRecentDays(days: number): { dateKey: string; label: string }[] {
  const result: { dateKey: string; label: string }[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const dateKey = d.toLocaleDateString("sv");
    const label = d.toLocaleDateString(undefined, { weekday: "short" });
    result.push({ dateKey, label });
  }
  return result;
}

function sumDay(day?: DailyShortVideoStats): number {
  if (!day) {return 0;}
  return (
    (day.youtube || 0) +
    (day.instagram || 0) +
    (day.tiktok || 0) +
    (day.facebook || 0)
  );
}

export function DetoxShortVideoCard({
  t,
  shortVideoStats,
  shortVideoSettings,
  onUpdateSettings,
  onResetToday,
}: DetoxShortVideoCardProps) {
  const todayKey = new Date().toLocaleDateString("sv");
  const todayData: DailyShortVideoStats = shortVideoStats[todayKey] || {
    youtube: 0,
    instagram: 0,
    tiktok: 0,
    facebook: 0,
  };
  const todayTotal = sumDay(todayData);

  const recentDays = getRecentDays(7);
  const dailyTotals = recentDays.map((d) => ({
    ...d,
    total: sumDay(shortVideoStats[d.dateKey]),
  }));
  const weeklyTotal = dailyTotals.reduce((acc, d) => acc + d.total, 0);
  const maxDayTotal = Math.max(1, ...dailyTotals.map((d) => d.total));

  const badgeTone =
    todayTotal >= 40
      ? {
          bg: "rgba(239, 68, 68, 0.14)",
          border: "rgba(239, 68, 68, 0.35)",
          color: "#f87171",
        }
      : todayTotal >= 15
        ? {
            bg: "rgba(245, 158, 11, 0.14)",
            border: "rgba(245, 158, 11, 0.35)",
            color: "#fbbf24",
          }
        : {
            bg: "rgba(16, 185, 129, 0.12)",
            border: "rgba(16, 185, 129, 0.3)",
            color: "#34d399",
          };

  return (
    <div
      style={{
        background: "rgba(15, 23, 42, 0.65)",
        border: "1px solid rgba(255, 255, 255, 0.08)",
        borderRadius: "16px",
        padding: "20px",
        backdropFilter: "blur(10px)",
        boxShadow: "0 10px 30px rgba(0, 0, 0, 0.25)",
        display: "flex",
        flexDirection: "column",
        gap: "16px",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "38px",
              height: "38px",
              borderRadius: "10px",
              background: "rgba(236, 72, 153, 0.15)",
              border: "1px solid rgba(236, 72, 153, 0.3)",
              fontSize: "1.2rem",
              flexShrink: 0,
            }}
          >
            🧠
          </div>
          <div>
            <h3
              style={{
                margin: 0,
                fontSize: "1.05rem",
                fontWeight: 800,
                color: "#f8fafc",
              }}
            >
              {t.detox_short_video_title}
            </h3>
            <p
              style={{
                margin: "2px 0 0",
                fontSize: "0.78rem",
                color: "#94a3b8",
              }}
            >
              {t.detox_short_video_desc}
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "6px 14px",
              borderRadius: "9999px",
              background: badgeTone.bg,
              border: `1px solid ${badgeTone.border}`,
              color: badgeTone.color,
              fontWeight: 800,
              fontSize: "1rem",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <span>🧠</span>
            <span>{todayTotal}</span>
            <span style={{ fontSize: "0.72rem", fontWeight: 600, opacity: 0.85 }}>
              {t.detox_short_video_today_label}
            </span>
          </div>

          {todayTotal > 0 && (
            <button
              type="button"
              onClick={onResetToday}
              style={{
                background: "rgba(255, 255, 255, 0.05)",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                borderRadius: "8px",
                color: "#94a3b8",
                fontSize: "0.75rem",
                fontWeight: 600,
                padding: "6px 10px",
                cursor: "pointer",
              }}
            >
              {t.detox_short_video_reset}
            </button>
          )}
        </div>
      </div>

      {/* Controls */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "10px",
        }}
      >
        <ToggleRow
          label={t.detox_short_video_enable}
          checked={shortVideoSettings.enabled}
          onChange={() =>
            onUpdateSettings((prev) => ({ ...prev, enabled: !prev.enabled }))
          }
        />
        <ToggleRow
          label={t.detox_short_video_overlay}
          checked={shortVideoSettings.showOverlay}
          onChange={() =>
            onUpdateSettings((prev) => ({
              ...prev,
              showOverlay: !prev.showOverlay,
            }))
          }
        />
      </div>

      {/* Platform Breakdown */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "10px",
        }}
      >
        {PLATFORMS.map((p) => {
          const count = todayData[p.key] || 0;
          const pct = todayTotal > 0 ? Math.round((count / todayTotal) * 100) : 0;
          return (
            <div
              key={p.key}
              style={{
                background: "rgba(30, 41, 59, 0.5)",
                border: "1px solid rgba(255, 255, 255, 0.06)",
                borderRadius: "12px",
                padding: "12px",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "0.8rem",
                }}
              >
                <span style={{ fontWeight: 700, color: "#e2e8f0" }}>
                  {p.label}
                </span>
                <span
                  style={{
                    fontWeight: 800,
                    color: p.color,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {count}
                </span>
              </div>
              <div
                style={{
                  width: "100%",
                  height: "6px",
                  background: "rgba(255, 255, 255, 0.05)",
                  borderRadius: "999px",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${pct}%`,
                    height: "100%",
                    background: p.color,
                    borderRadius: "999px",
                    transition: "width 0.4s ease",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* 7-Day History */}
      <div
        style={{
          background: "rgba(30, 41, 59, 0.38)",
          border: "1px solid rgba(255, 255, 255, 0.05)",
          borderRadius: "12px",
          padding: "14px",
          display: "flex",
          flexDirection: "column",
          gap: "10px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: "0.8rem",
            color: "#94a3b8",
          }}
        >
          <span style={{ fontWeight: 700, color: "#cbd5e1" }}>
            {t.detox_short_video_weekly_title}
          </span>
          <span style={{ fontWeight: 700, color: "#f8fafc" }}>
            {t.detox_short_video_weekly_total.replace(
              "{count}",
              String(weeklyTotal),
            )}
          </span>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            gap: "8px",
            alignItems: "end",
            height: "68px",
            paddingTop: "8px",
          }}
        >
          {dailyTotals.map((d) => {
            const heightPct =
              d.total > 0 ? Math.max(12, Math.round((d.total / maxDayTotal) * 100)) : 4;
            const isToday = d.dateKey === todayKey;
            return (
              <div
                key={d.dateKey}
                title={`${d.dateKey}: ${d.total}`}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "flex-end",
                  height: "100%",
                  gap: "4px",
                }}
              >
                <span
                  style={{
                    fontSize: "0.68rem",
                    fontWeight: 700,
                    color: d.total > 0 ? "#e2e8f0" : "#64748b",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {d.total}
                </span>
                <div
                  style={{
                    width: "100%",
                    maxWidth: "24px",
                    height: `${heightPct}%`,
                    borderRadius: "6px",
                    background: isToday
                      ? "linear-gradient(180deg, #ec4899 0%, #8b5cf6 100%)"
                      : d.total > 0
                        ? "rgba(139, 92, 246, 0.5)"
                        : "rgba(255, 255, 255, 0.06)",
                    transition: "height 0.35s ease",
                  }}
                />
                <span
                  style={{
                    fontSize: "0.68rem",
                    color: isToday ? "#f8fafc" : "#64748b",
                    fontWeight: isToday ? 700 : 500,
                  }}
                >
                  {d.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
