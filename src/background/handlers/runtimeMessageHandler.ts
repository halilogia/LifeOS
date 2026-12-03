import { logger } from "@/utils/logger.js";

/**
 * runtimeMessageHandler.ts
 * Clean Architecture - Background Domain Handler for Runtime Messages (Translation, Tab Context, AI Dispatching).
 */

import {
  callAIConfigured,
  getAIConfigFromStorage,
  executeAIAction,
} from "@/services/aichat/index.js";
import { translateText } from "@/services/translation/translationService.js";
import {
  SHORT_VIDEO_STATS_KEY,
  type DailyShortVideoStats,
  type ShortVideoPlatform,
} from "@/content/detox/shortVideoDetector.js";

let shortVideoWriteQueue: Promise<void> = Promise.resolve();

function isValidShortVideoPlatform(p: unknown): p is ShortVideoPlatform {
  return (
    p === "youtube" ||
    p === "instagram" ||
    p === "tiktok" ||
    p === "facebook"
  );
}

export interface RuntimeMessage {
  type: string;
  text?: string;
  prompt?: string;
  payload?: Record<string, unknown>;
  tabId?: number;
  volumeLevel?: number;
  [key: string]: unknown;
}

/**
 * Main runtime message dispatcher for translation, agent actions, tab context, tab grouping, and AI response generation.
 * Returns true if message was handled asynchronously.
 */
export async function handleRuntimeMessage(
  message: Record<string, unknown>,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: Record<string, unknown>) => void,
): Promise<boolean> {
  // Translation Relay Service
  if (message.type === "translate_text") {
    const textToTranslate = String(message.text ?? "").trim();
    if (!textToTranslate) {
      sendResponse({ error: "Boş metin çevrilemez." });
      return true;
    }
    try {
      // Shared service: LRU + chrome.storage cache, dict-chrome-ex primary,
      // MyMemory fallback. Keeps background and content-script caches aligned.
      const result = await translateText(textToTranslate);
      sendResponse({
        translation: result.translation,
        targetLang: result.targetLang,
        source: result.cached ? "cache" : "cloud",
      });
    } catch (err: unknown) {
      logger.error("Translation query failed:", err);
      sendResponse({
        error: err instanceof Error ? err.message || "Error" : "Error",
      });
    }
    return true;
  }

  // Active Tab Context Service
  if (message.type === "get_active_tab_context") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs || !tabs[0] || !tabs[0].id) {
        sendResponse({
          success: false,
          context: {
            title: "Aktif Sayfa",
            url: "",
            domain: "",
            selectedText: "",
            pageText: "",
            interactiveElements: [],
          },
        });
        return;
      }

      const tabUrl = tabs[0].url || "";
      const currentTabId = tabs[0].id;
      if (
        tabUrl.startsWith("chrome://") ||
        tabUrl.startsWith("edge://") ||
        tabUrl.startsWith("chrome-extension://") ||
        tabUrl.startsWith("about:")
      ) {
        sendResponse({
          success: true,
          context: {
            tabId: currentTabId,
            title: tabs[0].title || "Sistem Sayfası",
            url: tabUrl,
            domain: "chrome",
            selectedText: "",
            pageText: `[Sistem Sayfası] ${tabs[0].title || "Chrome Sayfası"}. Güvenlik sebebiyle sistem sayfalarının içerik taranması kısıtlıdır.`,
            interactiveElements: [],
          },
        });
        return;
      }

      chrome.tabs.sendMessage(
        tabs[0].id,
        { type: "agent_get_context" },
        (res) => {
          if (chrome.runtime.lastError || !res) {
            sendResponse({
              success: true,
              context: {
                tabId: currentTabId,
                title: tabs[0].title || "Aktif Sayfa",
                url: tabUrl,
                domain: "",
                selectedText: "",
                pageText: `${tabs[0].title || "Aktif Sayfa"}. İçerik taranıyor veya sayfa yenilenmesi gerekebilir.`,
                interactiveElements: [],
              },
            });
          } else {
            const contextWithTab = res.context
              ? { ...res.context, tabId: currentTabId }
              : res.context;
            sendResponse({ ...res, context: contextWithTab });
          }
        },
      );
    });
    return true;
  }

  // Execute Agent Action Service
  if (message.type === "execute_agent_action") {
    const { targetTabId, targetOrigin, targetUrl, payload } = message;

    // Strict fail-closed enforcement: Caller MUST provide all three binding fields.
    // Omitting targetUrl would otherwise skip the exact-URL check entirely.
    if (
      typeof targetTabId !== "number" ||
      typeof targetOrigin !== "string" ||
      !targetOrigin ||
      typeof targetUrl !== "string" ||
      !targetUrl
    ) {
      sendResponse({
        success: false,
        error:
          "Security rejection: execute_agent_action requires verified targetTabId, targetOrigin and targetUrl binding.",
      });
      return true;
    }

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs || !tabs[0] || typeof tabs[0].id !== "number") {
        sendResponse({ success: false, error: "No active tab" });
        return;
      }
      const activeTab = tabs[0];
      const activeTabId = activeTab.id!;
      const activeTabUrl = activeTab.url || "";

      // 1. Enforce active tab ID match
      if (activeTabId !== targetTabId) {
        sendResponse({
          success: false,
          error: `Tab mismatch: Action proposal was created for tab ${targetTabId}, but current active tab is ${activeTabId}. Execution blocked.`,
        });
        return;
      }

      // 2. Enforce active tab Origin + full URL match.
      // A same-origin navigation (e.g. /checkout -> /confirmation SPA transition)
      // must NOT be allowed to receive an action proposed for a different page state.
      try {
        const activeUrlObj = new URL(activeTabUrl);
        if (activeUrlObj.origin !== targetOrigin) {
          sendResponse({
            success: false,
            error: `Origin mismatch: Action proposal originated from ${targetOrigin}, but active tab is now on ${activeUrlObj.origin}. Execution blocked.`,
          });
          return;
        }

        const expectedUrlObj = new URL(targetUrl);
        // Compare pathname + search (ignore hash: intra-page anchors do not change document identity)
        const normalize = (u: URL) => `${u.pathname}${u.search}`;
        if (normalize(activeUrlObj) !== normalize(expectedUrlObj)) {
          sendResponse({
            success: false,
            error: `URL mismatch: Action proposal was bound to ${normalize(expectedUrlObj)}, but active tab navigated to ${normalize(activeUrlObj)}. Execution blocked.`,
          });
          return;
        }
      } catch {
        sendResponse({
          success: false,
          error: "Malformed active tab URL. Execution blocked.",
        });
        return;
      }

      // 3. Tab ID, origin and URL verified — dispatch to content script
      chrome.tabs.sendMessage(
        activeTabId,
        { type: "agent_execute_action", payload },
        (res) => {
          if (chrome.runtime.lastError || !res) {
            sendResponse({
              success: false,
              message: "Failed to communicate with page.",
            });
          } else {
            sendResponse(res);
          }
        },
      );
    });
    return true;
  }

  // Tab Grouping Service
  if (message.type === "group_active_tab") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs && tabs[0] && tabs[0].id) {
        const tabId = tabs[0].id;
        chrome.tabs.group({ tabIds: [tabId] }, (groupId) => {
          if (chrome.runtime.lastError) {
            sendResponse({
              success: false,
              error: chrome.runtime.lastError.message,
            });
            return;
          }
          chrome.tabGroups.update(
            groupId,
            {
              title: "Life OS Agent",
              color: "purple",
            },
            () => {
              sendResponse({ success: true, groupId });
            },
          );
        });
      } else {
        sendResponse({ success: false, error: "No active tab" });
      }
    });
    return true;
  }

  // AI Response Generation Service
  if (message.type === "GENERATE_AI_RESPONSE") {
    const prompt = (message.prompt as string) ?? "";
    getAIConfigFromStorage().then(async (aiConfig) => {
      try {
        const aiResult = await callAIConfigured({
          userPrompt: prompt,
          aiProvider: aiConfig.aiProvider,
          aiApiKey: aiConfig.aiApiKey,
          aiModel: aiConfig.aiModel,
          aiEndpoint: aiConfig.aiEndpoint,
          enableWebSearch: true,
        });

        // Automatically execute structured AI actions (tasks, notes, memory updates)
        await executeAIAction(aiResult);

        sendResponse({ response: aiResult.reply });
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        sendResponse({ response: `Hata: ${errMsg}` });
      }
    });
    return true;
  }

  // Short-form video scroll counter (Reels, Shorts, TikTok, FB Reels)
  if (message.type === "INCREMENT_SHORT_VIDEO") {
    const platform = message.platform;
    if (!isValidShortVideoPlatform(platform)) {
      sendResponse({ ok: false });
      return false;
    }

    shortVideoWriteQueue = shortVideoWriteQueue.then(
      () =>
        new Promise<void>((resolve) => {
          const todayStr = new Date().toLocaleDateString("sv");
          chrome.storage.local.get([SHORT_VIDEO_STATS_KEY], (res) => {
            const allStats =
              (res[SHORT_VIDEO_STATS_KEY] as Record<
                string,
                DailyShortVideoStats
              >) || {};
            const prev = allStats[todayStr] || {
              youtube: 0,
              instagram: 0,
              tiktok: 0,
              facebook: 0,
            };
            const updatedToday: DailyShortVideoStats = {
              youtube: prev.youtube || 0,
              instagram: prev.instagram || 0,
              tiktok: prev.tiktok || 0,
              facebook: prev.facebook || 0,
              [platform]: (prev[platform] || 0) + 1,
            };
            allStats[todayStr] = updatedToday;

            chrome.storage.local.set({ [SHORT_VIDEO_STATS_KEY]: allStats }, () => {
              sendResponse({ ok: true, todayStats: updatedToday });
              resolve();
            });
          });
        }),
    );
    return true;
  }

  return false;
}
