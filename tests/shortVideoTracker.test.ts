import { describe, it, expect } from "vitest";
import { detectShortVideoContext } from "@/content/detox/shortVideoDetector.js";
import { useSidebarUsageStore } from "@/presentation/store/sidebarUsageStore.js";

describe("shortVideoTracker - detectShortVideoContext", () => {
  it("detects YouTube Shorts with and without video ID", () => {
    expect(detectShortVideoContext("www.youtube.com", "/shorts/abc123")).toEqual({
      platform: "youtube",
      urlVideoId: "abc123",
    });
    expect(detectShortVideoContext("youtube.com", "/shorts")).toEqual({
      platform: "youtube",
      urlVideoId: null,
    });
    expect(detectShortVideoContext("www.youtube.com", "/watch")).toBeNull();
  });

  it("detects Instagram Reels and ignores regular feed", () => {
    expect(
      detectShortVideoContext("www.instagram.com", "/reels/CxYz123/"),
    ).toEqual({
      platform: "instagram",
      urlVideoId: "CxYz123",
    });
    expect(detectShortVideoContext("instagram.com", "/reels/")).toEqual({
      platform: "instagram",
      urlVideoId: null,
    });
    expect(detectShortVideoContext("www.instagram.com", "/")).toBeNull();
  });

  it("detects TikTok feeds and specific video URLs while ignoring auth/settings", () => {
    expect(detectShortVideoContext("www.tiktok.com", "/foryou")).toEqual({
      platform: "tiktok",
      urlVideoId: null,
    });
    expect(
      detectShortVideoContext("www.tiktok.com", "/@user/video/7123456789"),
    ).toEqual({
      platform: "tiktok",
      urlVideoId: "7123456789",
    });
    expect(detectShortVideoContext("www.tiktok.com", "/login")).toBeNull();
  });

  it("detects Facebook Reels and ignores regular feed", () => {
    expect(
      detectShortVideoContext("www.facebook.com", "/reel/99887766"),
    ).toEqual({
      platform: "facebook",
      urlVideoId: "99887766",
    });
    expect(detectShortVideoContext("www.facebook.com", "/reels/")).toEqual({
      platform: "facebook",
      urlVideoId: null,
    });
    expect(detectShortVideoContext("www.facebook.com", "/")).toBeNull();
  });
});

describe("sidebarUsageStore defaults", () => {
  it("defaults autoSort to false", () => {
    expect(useSidebarUsageStore.getState().autoSort).toBe(false);
  });
});
