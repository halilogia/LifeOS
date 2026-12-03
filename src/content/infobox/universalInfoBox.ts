/**
 * universalInfoBox.ts
 * Universal AI translation & inline web info box bubble.
 * Clean Architecture - Content Script Domain Module.
 */

/**
 * Content script NOTE: Uses contentLogger (console + storage ring buffer)
 * instead of the centralized logger — bundling that caused esbuild name
 * collisions that crashed the content IIFE.
 */
import { contentWarn } from "@/content/contentLogger.js";
import {
  initTranslationClient,
  translateSelectionText,
  type TranslationSource,
} from "@/content/infobox/translationClient.js";

let bubbleHost: HTMLDivElement | null = null;
let bubbleContentEl: HTMLElement | null = null;
let bubbleSourceEl: HTMLElement | null = null;
/** Guards against out-of-order responses when the user re-selects quickly. */
let activeRequestId = 0;

const SOURCE_LABELS: Record<TranslationSource, string> = {
  cache: "CACHE",
  local: "YEREL",
  cloud: "BULUT",
};

export function initUniversalInfoBox(): void {
  initTranslationClient();

  chrome.storage.local.get(
    ["universalInfoBoxEnabled", "universalInfoBoxHotkey"],
    (settings) => {
      const enabled = (settings.universalInfoBoxEnabled as boolean) ?? true;
      const hotkey = (settings.universalInfoBoxHotkey as string) || "none";

      if (!enabled) {
        return;
      }

      document.addEventListener("mouseup", (e) => {
        handleTextSelection(e, hotkey);
      });
      document.addEventListener("mousedown", (e) => {
        handleOutsideClick(e);
      });
    },
  );
}

function handleTextSelection(e: MouseEvent, hotkey: string): void {
  if (hotkey === "alt" && !e.altKey) {
    return;
  }
  if (hotkey === "ctrl" && !e.ctrlKey) {
    return;
  }
  if (hotkey === "shift" && !e.shiftKey) {
    return;
  }

  setTimeout(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      activeRequestId++;
      removeBubble();
      return;
    }

    const text = selection.toString().trim();

    if (!text || text.length <= 1 || text.length > 5000) {
      return;
    }

    if (bubbleHost && e.target && bubbleHost.contains(e.target as Node)) {
      return;
    }

    let rect: DOMRect;
    try {
      rect = selection.getRangeAt(0).getBoundingClientRect();
    } catch (err) {
      contentWarn("[InfoBox] Selection rect alınamadı:", err);
      return;
    }

    const requestId = ++activeRequestId;

    // Paint the bubble instantly in a loading state; the perceived latency
    // collapses to the paint even when the slow cloud path is used.
    showBubble(rect, null);

    translateSelectionText(text)
      .then((outcome) => {
        if (requestId !== activeRequestId) {
          return;
        }
        updateBubbleContent(outcome.translation, outcome.source);
      })
      .catch((err: unknown) => {
        if (requestId !== activeRequestId) {
          return;
        }
        contentWarn("[InfoBox] Çeviri başarısız:", err);
        updateBubbleContent("Çeviri alınamadı.", null);
      });
  }, 10);
}

function handleOutsideClick(e: MouseEvent): void {
  if (bubbleHost) {
    const path = e.composedPath ? e.composedPath() : [];
    if (!path.includes(bubbleHost)) {
      removeBubble();
    }
  }
}

function removeBubble(): void {
  if (bubbleHost) {
    if (bubbleHost.parentNode) {
      bubbleHost.parentNode.removeChild(bubbleHost);
    }
    bubbleHost = null;
  }
  bubbleContentEl = null;
  bubbleSourceEl = null;
}

/**
 * Fills the already-visible bubble (or reports a failure) without rebuilding
 * or repositioning it.
 */
function updateBubbleContent(
  translationText: string,
  source: TranslationSource | null,
): void {
  if (!bubbleContentEl) {
    return;
  }
  bubbleContentEl.classList.remove("loading");
  bubbleContentEl.textContent = translationText;
  if (!source) {
    bubbleContentEl.classList.add("error");
  } else if (bubbleSourceEl) {
    bubbleContentEl.classList.remove("error");
    bubbleSourceEl.textContent = SOURCE_LABELS[source];
  }
}

function showBubble(rect: DOMRect, translationText: string | null): void {
  removeBubble();

  if (!document.body) {
    return;
  }

  bubbleHost = document.createElement("div");
  bubbleHost.style.position = "absolute";
  bubbleHost.style.zIndex = "2147483647";
  bubbleHost.style.pointerEvents = "auto";

  const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
  const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;

  const bubbleX = rect.left + rect.width / 2 + scrollLeft;

  const shadow = bubbleHost.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = `
    .bubble-wrapper {
      position: relative;
      transform: translate(-50%, -100%);
      background: rgba(18, 18, 24, 0.85);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border: 1px solid rgba(139, 92, 246, 0.4);
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
      border-radius: 10px;
      padding: 10px 14px;
      width: max-content;
      max-width: 280px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #f1f5f9;
      font-size: 13px;
      line-height: 1.5;
      animation: bubbleFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .bubble-wrapper.below {
      transform: translate(-50%, 0);
      animation: bubbleFadeInBelow 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .bubble-header {
      display: flex;
      align-items: center;
      margin-bottom: 6px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      padding-bottom: 4px;
      gap: 15px;
    }
    .bubble-title {
      color: #a78bfa;
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 1.2px;
      text-transform: uppercase;
      margin: 0;
    }
    .bubble-source {
      color: #64748b;
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.8px;
      text-transform: uppercase;
    }
    .bubble-close {
      background: transparent;
      border: none;
      color: #64748b;
      font-size: 10px;
      cursor: pointer;
      padding: 2px;
      margin-left: auto;
      line-height: 1;
      transition: color 0.15s ease;
    }
    .bubble-close:hover {
      color: #ef4444;
    }
    .bubble-content {
      word-break: break-word;
      font-weight: 500;
    }
    .bubble-content.loading {
      color: #94a3b8;
      font-style: italic;
      animation: bubblePulse 1.1s ease-in-out infinite;
    }
    .bubble-content.error {
      color: #fca5a5;
    }
    @keyframes bubblePulse {
      0%,
      100% {
        opacity: 0.45;
      }
      50% {
        opacity: 1;
      }
    }
    @keyframes bubbleFadeIn {
      from {
        opacity: 0;
        transform: translate(-50%, -95%) scale(0.95);
      }
      to {
        opacity: 1;
        transform: translate(-50%, -100%) scale(1);
      }
    }
    @keyframes bubbleFadeInBelow {
      from {
        opacity: 0;
        transform: translate(-50%, 5%) scale(0.95);
      }
      to {
        opacity: 1;
        transform: translate(-50%, 0) scale(1);
      }
    }
  `;

  const wrapper = document.createElement("div");
  wrapper.className = "bubble-wrapper";

  const header = document.createElement("div");
  header.className = "bubble-header";

  const title = document.createElement("h4");
  title.className = "bubble-title";
  title.textContent = "AI TRANSLATE";

  const sourceTag = document.createElement("span");
  sourceTag.className = "bubble-source";
  sourceTag.textContent = "";

  const closeBtn = document.createElement("button");
  closeBtn.className = "bubble-close";
  closeBtn.textContent = "✕";
  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    activeRequestId++;
    removeBubble();
  });

  header.appendChild(title);
  header.appendChild(sourceTag);
  header.appendChild(closeBtn);

  const content = document.createElement("div");
  content.className = "bubble-content";
  if (translationText === null) {
    content.classList.add("loading");
    content.textContent = "Çevriliyor…";
  } else {
    content.textContent = translationText;
  }

  bubbleContentEl = content;
  bubbleSourceEl = sourceTag;

  wrapper.appendChild(header);
  wrapper.appendChild(content);

  shadow.appendChild(style);
  shadow.appendChild(wrapper);

  bubbleHost.style.left = "-9999px";
  bubbleHost.style.top = "-9999px";
  document.body.appendChild(bubbleHost);

  const wrapperEl = shadow.querySelector(".bubble-wrapper");
  const wrapperHeight = wrapperEl
    ? wrapperEl.getBoundingClientRect().height
    : 60;

  const needsToRenderBelow = rect.top < wrapperHeight + 20;

  let bubbleY: number;
  if (needsToRenderBelow) {
    bubbleY = rect.bottom + 12 + scrollTop;
    if (wrapperEl) {
      wrapperEl.classList.add("below");
    }
  } else {
    bubbleY = rect.top - 12 + scrollTop;
  }

  bubbleHost.style.left = `${bubbleX}px`;
  bubbleHost.style.top = `${bubbleY}px`;
}
