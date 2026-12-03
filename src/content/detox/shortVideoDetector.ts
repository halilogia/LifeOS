/**
 * shortVideoDetector.ts
 * Pure platform & active video detection for short-form video feeds
 * (YouTube Shorts, Instagram Reels, TikTok, Facebook Reels).
 */

export type ShortVideoPlatform = "youtube" | "instagram" | "tiktok" | "facebook";

export interface DailyShortVideoStats {
  youtube: number;
  instagram: number;
  tiktok: number;
  facebook: number;
}

export interface ShortVideoTrackerSettings {
  enabled: boolean;
  showOverlay: boolean;
}

export const SHORT_VIDEO_STATS_KEY = "short_video_stats";
export const SHORT_VIDEO_SETTINGS_KEY = "short_video_tracker_settings";

export const DEFAULT_SHORT_VIDEO_SETTINGS: ShortVideoTrackerSettings = {
  enabled: true,
  showOverlay: true,
};

let nextVideoElId = 1;
const videoElementIds = new WeakMap<HTMLVideoElement, number>();

export function getTodayDateKey(): string {
  return new Date().toLocaleDateString("sv");
}

export function getShortVideoTotal(stats: DailyShortVideoStats): number {
  return (
    (stats.youtube || 0) +
    (stats.instagram || 0) +
    (stats.tiktok || 0) +
    (stats.facebook || 0)
  );
}

/**
 * Determines whether the current URL is a supported short-form video feed
 * and returns its platform + optional URL-derived video ID.
 */
export function detectShortVideoContext(
  hostname: string,
  pathname: string,
): { platform: ShortVideoPlatform; urlVideoId: string | null } | null {
  const host = hostname.toLowerCase();
  const path = pathname.toLowerCase();

  if (host.includes("youtube.com")) {
    if (path.startsWith("/shorts")) {
      const match = pathname.match(/^\/shorts\/([^/?#]+)/i);
      return { platform: "youtube", urlVideoId: match ? match[1] : null };
    }
    return null;
  }

  if (host.includes("instagram.com")) {
    if (path.startsWith("/reels") || path.startsWith("/reel/")) {
      const match = pathname.match(/^\/reels?\/([^/?#]+)/i);
      const id = match && match[1] !== "videos" ? match[1] : null;
      return { platform: "instagram", urlVideoId: id };
    }
    return null;
  }

  if (host.includes("tiktok.com")) {
    const match = pathname.match(/\/video\/(\d+)/i);
    const isNonFeed =
      path.startsWith("/login") ||
      path.startsWith("/signup") ||
      path.startsWith("/settings") ||
      path.startsWith("/messages") ||
      path.startsWith("/upload");
    if (isNonFeed) {
      return null;
    }
    return { platform: "tiktok", urlVideoId: match ? match[1] : null };
  }

  if (host.includes("facebook.com")) {
    if (path.startsWith("/reel/") || path.startsWith("/reels")) {
      const match = pathname.match(/^\/reels?\/([^/?#]+)/i);
      return { platform: "facebook", urlVideoId: match ? match[1] : null };
    }
    return null;
  }

  return null;
}

function getVideoElementId(video: HTMLVideoElement): number {
  let id = videoElementIds.get(video);
  if (!id) {
    id = nextVideoElId++;
    videoElementIds.set(video, id);
  }
  return id;
}

/**
 * Finds the most prominent visible <video> element in the viewport.
 */
export function findActiveVideoElement(): HTMLVideoElement | null {
  const videos = document.querySelectorAll("video");
  if (videos.length === 0) {
    return null;
  }

  const vh = window.innerHeight || 800;
  const vw = window.innerWidth || 1200;
  let bestVideo: HTMLVideoElement | null = null;
  let bestScore = 0;

  for (const video of videos) {
    const rect = video.getBoundingClientRect();
    if (rect.width < 120 || rect.height < 120) {
      continue;
    }

    const visibleTop = Math.max(0, rect.top);
    const visibleBottom = Math.min(vh, rect.bottom);
    const visibleLeft = Math.max(0, rect.left);
    const visibleRight = Math.min(vw, rect.right);

    const visibleH = Math.max(0, visibleBottom - visibleTop);
    const visibleW = Math.max(0, visibleRight - visibleLeft);
    const area = visibleW * visibleH;
    if (area <= 0) {
      continue;
    }

    const playingBonus = !video.paused && !video.ended ? 1.5 : 1.0;
    const score = area * playingBonus;
    if (score > bestScore) {
      bestScore = score;
      bestVideo = video;
    }
  }

  return bestVideo;
}

export function resolveCurrentVideoKey(
  platform: ShortVideoPlatform,
  urlVideoId: string | null,
): string | null {
  if (urlVideoId) {
    return `${platform}:url:${urlVideoId}`;
  }
  const activeVideo = findActiveVideoElement();
  if (!activeVideo) {
    return null;
  }
  const srcPart = activeVideo.currentSrc || activeVideo.src || "";
  const elId = getVideoElementId(activeVideo);
  return `${platform}:el:${elId}:${srcPart.slice(0, 64)}`;
}
