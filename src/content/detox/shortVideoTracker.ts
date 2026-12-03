/**
 * shortVideoTracker.ts
 * Orchestrator for Short-Form Video Counter: coordinates URL/video polling,
 * storage/background synchronization, and the floating 🧠 overlay.
 */

import {
  DEFAULT_SHORT_VIDEO_SETTINGS,
  SHORT_VIDEO_SETTINGS_KEY,
  SHORT_VIDEO_STATS_KEY,
  detectShortVideoContext,
  getTodayDateKey,
  resolveCurrentVideoKey,
  type DailyShortVideoStats,
  type ShortVideoPlatform,
  type ShortVideoTrackerSettings,
} from "./shortVideoDetector.js";
import { renderShortVideoOverlay } from "./shortVideoOverlay.js";

const POLL_INTERVAL_MS = 250;
const MIN_DWELL_MS = 120;

let trackerSettings: ShortVideoTrackerSettings = {
  ...DEFAULT_SHORT_VIDEO_SETTINGS,
};
let todayStats: DailyShortVideoStats = {
  youtube: 0,
  instagram: 0,
  tiktok: 0,
  facebook: 0,
};

let lastCountedKey: string | null = null;
let candidateKey: string | null = null;
let candidateSince = 0;
let dwellTimer: number | null = null;
let scrollDebounceTimer: number | null = null;

function syncOverlay(inShortFeed: boolean, pulse: boolean): void {
  const shouldShow =
    inShortFeed && trackerSettings.enabled && trackerSettings.showOverlay;
  renderShortVideoOverlay(shouldShow, todayStats, pulse);
}

function incrementPlatformCount(platform: ShortVideoPlatform): void {
  todayStats = {
    ...todayStats,
    [platform]: (todayStats[platform] || 0) + 1,
  };
  syncOverlay(true, true);

  try {
    chrome.runtime.sendMessage(
      { type: "INCREMENT_SHORT_VIDEO", platform },
      (response) => {
        if (chrome.runtime.lastError) {
          return;
        }
        if (response && response.todayStats) {
          todayStats = response.todayStats as DailyShortVideoStats;
          syncOverlay(true, false);
        }
      },
    );
  } catch {
    // Extension context invalidated on reload; safe to ignore
  }
}

function tick(): void {
  if (document.visibilityState !== "visible") {
    return;
  }

  const ctx = detectShortVideoContext(
    window.location.hostname,
    window.location.pathname,
  );
  if (!ctx || !trackerSettings.enabled) {
    candidateKey = null;
    syncOverlay(false, false);
    return;
  }

  syncOverlay(true, false);

  const currentKey = resolveCurrentVideoKey(ctx.platform, ctx.urlVideoId);
  if (!currentKey) {
    return;
  }

  const now = Date.now();
  if (currentKey !== candidateKey) {
    candidateKey = currentKey;
    candidateSince = now;
    if (dwellTimer !== null) {
      window.clearTimeout(dwellTimer);
    }
    dwellTimer = window.setTimeout(() => {
      dwellTimer = null;
      tick();
    }, MIN_DWELL_MS + 15);
    return;
  }

  if (currentKey !== lastCountedKey && now - candidateSince >= MIN_DWELL_MS) {
    lastCountedKey = currentKey;
    incrementPlatformCount(ctx.platform);
  }
}

function scheduleImmediateTick(): void {
  if (scrollDebounceTimer !== null) {
    window.clearTimeout(scrollDebounceTimer);
  }
  scrollDebounceTimer = window.setTimeout(() => {
    scrollDebounceTimer = null;
    tick();
  }, 60);
}

function hookHistoryNavigation(): void {
  const origPush = history.pushState.bind(history);
  const origReplace = history.replaceState.bind(history);
  history.pushState = function (...args) {
    origPush(...args);
    scheduleImmediateTick();
  };
  history.replaceState = function (...args) {
    origReplace(...args);
    scheduleImmediateTick();
  };
}

function loadInitialState(): void {
  const today = getTodayDateKey();
  chrome.storage.local.get(
    [SHORT_VIDEO_STATS_KEY, SHORT_VIDEO_SETTINGS_KEY],
    (res) => {
      const allStats =
        (res[SHORT_VIDEO_STATS_KEY] as Record<string, DailyShortVideoStats>) ||
        {};
      if (allStats[today]) {
        todayStats = {
          youtube: allStats[today].youtube || 0,
          instagram: allStats[today].instagram || 0,
          tiktok: allStats[today].tiktok || 0,
          facebook: allStats[today].facebook || 0,
        };
      }
      if (res[SHORT_VIDEO_SETTINGS_KEY]) {
        trackerSettings = {
          ...DEFAULT_SHORT_VIDEO_SETTINGS,
          ...(res[SHORT_VIDEO_SETTINGS_KEY] as Partial<ShortVideoTrackerSettings>),
        };
      }
      const inFeed = Boolean(
        detectShortVideoContext(
          window.location.hostname,
          window.location.pathname,
        ),
      );
      syncOverlay(inFeed, false);
    },
  );
}

export function initShortVideoTracker(): void {
  const host = window.location.hostname.toLowerCase();
  const isSupportedDomain =
    host.includes("youtube.com") ||
    host.includes("instagram.com") ||
    host.includes("tiktok.com") ||
    host.includes("facebook.com");

  if (!isSupportedDomain) {
    return;
  }

  loadInitialState();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") {
      return;
    }
    const inFeed = Boolean(
      detectShortVideoContext(
        window.location.hostname,
        window.location.pathname,
      ),
    );
    if (changes[SHORT_VIDEO_STATS_KEY]) {
      const today = getTodayDateKey();
      const nextAll =
        (changes[SHORT_VIDEO_STATS_KEY].newValue as Record<
          string,
          DailyShortVideoStats
        >) || {};
      if (nextAll[today]) {
        todayStats = {
          youtube: nextAll[today].youtube || 0,
          instagram: nextAll[today].instagram || 0,
          tiktok: nextAll[today].tiktok || 0,
          facebook: nextAll[today].facebook || 0,
        };
        syncOverlay(inFeed, false);
      }
    }
    if (changes[SHORT_VIDEO_SETTINGS_KEY]) {
      trackerSettings = {
        ...DEFAULT_SHORT_VIDEO_SETTINGS,
        ...((changes[SHORT_VIDEO_SETTINGS_KEY]
          .newValue as Partial<ShortVideoTrackerSettings>) || {}),
      };
      syncOverlay(inFeed, false);
    }
  });

  hookHistoryNavigation();
  window.addEventListener("popstate", scheduleImmediateTick);
  window.addEventListener("yt-navigate-finish", scheduleImmediateTick);
  window.addEventListener("wheel", scheduleImmediateTick, { passive: true });
  window.addEventListener("scroll", scheduleImmediateTick, {
    passive: true,
    capture: true,
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "j" || e.key === "k") {
      scheduleImmediateTick();
    }
  });
  window.setInterval(tick, POLL_INTERVAL_MS);
}
