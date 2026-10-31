import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  isLikelyTurkish,
  resolveTargetLanguage,
  translateText,
  clearTranslationCache,
  getCachedTranslation,
} from "@/services/translation/translationService.js";

describe("translationService", () => {
  beforeEach(() => {
    clearTranslationCache();
    vi.restoreAllMocks();
  });

  describe("isLikelyTurkish", () => {
    it("detects Turkish special characters correctly", () => {
      expect(isLikelyTurkish("Teşekkürler, çok güzel.")).toBe(true);
      expect(isLikelyTurkish("İstanbul'da yağmur var")).toBe(true);
      expect(isLikelyTurkish("bağlantı hatası")).toBe(true);
      expect(isLikelyTurkish("öğrenci")).toBe(true);
      expect(isLikelyTurkish("üç")).toBe(true);
    });

    it("detects frequent Turkish stopwords even in plain Latin ascii", () => {
      expect(isLikelyTurkish("ben ve sen")).toBe(true);
      expect(isLikelyTurkish("bu bir ornek metin")).toBe(true);
      expect(isLikelyTurkish("daha fazla bilgi icin")).toBe(true);
    });

    it("returns false for English or other foreign text", () => {
      expect(
        isLikelyTurkish(
          "@halilogia opened pull requests that have been merged.",
        ),
      ).toBe(false);
      expect(isLikelyTurkish("Hello world, how are you today?")).toBe(false);
      expect(isLikelyTurkish("Click to view details")).toBe(false);
      expect(isLikelyTurkish("")).toBe(false);
    });
  });

  describe("resolveTargetLanguage", () => {
    it("targets English when text is Turkish", () => {
      expect(resolveTargetLanguage("merhaba dünya")).toBe("en");
      expect(resolveTargetLanguage("İstanbul güzel bir şehir")).toBe("en");
    });

    it("targets Turkish when text is English", () => {
      expect(resolveTargetLanguage("Hello world", "tr")).toBe("tr");
      expect(
        resolveTargetLanguage(
          "@halilogia opened pull requests that have been merged.",
        ),
      ).toBe("tr");
    });
  });

  describe("translateText", () => {
    it("rejects empty or whitespace-only text", async () => {
      await expect(translateText("   ")).rejects.toThrow("Boş metin");
    });

    it("fetches translation and populates LRU cache", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          [
            [
              "@halilogia birleştirilen çekme isteklerini açtı.",
              "@halilogia opened pull requests that have been merged.",
            ],
          ],
          null,
          "en",
        ],
      });

      const res = await translateText(
        "@halilogia opened pull requests that have been merged.",
        { fetchFn: mockFetch as unknown as typeof fetch },
      );

      expect(res.translation).toBe(
        "@halilogia birleştirilen çekme isteklerini açtı.",
      );
      expect(res.targetLang).toBe("tr");
      expect(res.cached).toBe(false);
      expect(mockFetch).toHaveBeenCalledTimes(1);

      // Verify cached in memory
      const cachedVal = getCachedTranslation(
        "tr:@halilogia opened pull requests that have been merged.",
      );
      expect(cachedVal).toBe("@halilogia birleştirilen çekme isteklerini açtı.");

      // Second call should hit cache without calling fetch
      const secondRes = await translateText(
        "@halilogia opened pull requests that have been merged.",
        { fetchFn: mockFetch as unknown as typeof fetch },
      );
      expect(secondRes.cached).toBe(true);
      expect(secondRes.translation).toBe(
        "@halilogia birleştirilen çekme isteklerini açtı.",
      );
      expect(mockFetch).toHaveBeenCalledTimes(1); // Still 1, 0 network overhead!
    });

    it("handles Turkish text directly to English in a single fetch", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          [["Hello world", "Merhaba dünya"]],
          null,
          "tr",
        ],
      });

      const res = await translateText("Merhaba dünya", {
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      expect(res.translation).toBe("Hello world");
      expect(res.targetLang).toBe("en");
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const urlCalled = mockFetch.mock.calls[0][0] as string;
      expect(urlCalled).toContain("tl=en");
    });

    it("swaps target language if detected language matches initial target", async () => {
      let callCount = 0;
      const mockFetch = vi.fn().mockImplementation(async (url: string) => {
        callCount++;
        if (callCount === 1) {
          return {
            ok: true,
            json: async () => [
              [["chat", "chat"]],
              null,
              "tr", // Google detected Turkish for a loanword
            ],
          };
        }
        return {
          ok: true,
          json: async () => [
            [["sohbet", "chat"]],
            null,
            "en",
          ],
        };
      });

      const res = await translateText("chat", {
        userLang: "tr",
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      expect(res.translation).toBe("sohbet");
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it("falls back to MyMemory when Google Translate fails (e.g. 429 rate limit)", async () => {
      const mockFetch = vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("translate.googleapis.com")) {
          return {
            ok: false,
            status: 429,
          };
        }
        if (url.includes("api.mymemory.translated.net")) {
          return {
            ok: true,
            json: async () => ({
              responseData: {
                translatedText: "Collapse",
              },
            }),
          };
        }
        return { ok: false, status: 404 };
      });

      const res = await translateText("Çöküş", {
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      expect(res.translation).toBe("Collapse");
      expect(res.targetLang).toBe("en");
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });
});
