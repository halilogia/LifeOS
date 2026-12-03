/**
 * shortVideoOverlay.ts
 * Shadow DOM floating 🧠 counter pill for short-form video feeds.
 */

import {
  getShortVideoTotal,
  type DailyShortVideoStats,
} from "./shortVideoDetector.js";

const WIDGET_HOST_ID = "lifeos-short-video-counter-host";

let hostEl: HTMLElement | null = null;
let countSpanEl: HTMLElement | null = null;
let pillEl: HTMLElement | null = null;
let sessionDismissed = false;

function getBadgeColors(total: number): { border: string; glow: string } {
  if (total >= 40) {
    return {
      border: "rgba(239, 68, 68, 0.65)",
      glow: "0 4px 20px rgba(239, 68, 68, 0.35)",
    };
  }
  if (total >= 15) {
    return {
      border: "rgba(245, 158, 11, 0.6)",
      glow: "0 4px 20px rgba(245, 158, 11, 0.28)",
    };
  }
  return {
    border: "rgba(255, 255, 255, 0.18)",
    glow: "0 4px 18px rgba(0, 0, 0, 0.45)",
  };
}

function ensureOverlayMounted(): void {
  const targetParent = document.body || document.documentElement;
  if (!targetParent) {
    return;
  }

  if (hostEl) {
    if (hostEl.parentElement !== targetParent) {
      targetParent.appendChild(hostEl);
    }
    return;
  }

  hostEl = document.createElement("div");
  hostEl.id = WIDGET_HOST_ID;
  hostEl.setAttribute("data-lifeos-widget", "short-video-counter");
  hostEl.style.cssText =
    "position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:auto;";

  const shadow = hostEl.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 6px 14px;
      border-radius: 9999px;
      background: rgba(20, 18, 16, 0.82);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(255, 255, 255, 0.18);
      box-shadow: 0 4px 18px rgba(0, 0, 0, 0.45);
      color: #ffffff;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 14px;
      font-weight: 700;
      line-height: 1;
      user-select: none;
      cursor: default;
      transition: transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1), border-color 0.25s ease, box-shadow 0.25s ease;
    }
    .pill.pulse {
      transform: scale(1.14);
    }
    .brain {
      font-size: 15px;
      line-height: 1;
    }
    .count {
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
    }
    .close-btn {
      display: none;
      margin-left: 2px;
      padding: 0 3px;
      border: none;
      background: transparent;
      color: rgba(255, 255, 255, 0.65);
      font-size: 13px;
      line-height: 1;
      cursor: pointer;
    }
    .pill:hover .close-btn {
      display: inline-block;
    }
    .close-btn:hover {
      color: #ffffff;
    }
  `;

  pillEl = document.createElement("div");
  pillEl.className = "pill";

  const brainEl = document.createElement("span");
  brainEl.className = "brain";
  brainEl.textContent = "🧠";

  countSpanEl = document.createElement("span");
  countSpanEl.className = "count";
  countSpanEl.textContent = "0";

  const closeBtn = document.createElement("button");
  closeBtn.className = "close-btn";
  closeBtn.type = "button";
  closeBtn.textContent = "×";
  closeBtn.title = "Hide for this tab";
  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    sessionDismissed = true;
    removeShortVideoOverlay();
  });

  pillEl.appendChild(brainEl);
  pillEl.appendChild(countSpanEl);
  pillEl.appendChild(closeBtn);
  shadow.appendChild(style);
  shadow.appendChild(pillEl);

  (document.body || document.documentElement).appendChild(hostEl);
}

export function removeShortVideoOverlay(): void {
  if (hostEl && hostEl.parentNode) {
    hostEl.parentNode.removeChild(hostEl);
  }
  hostEl = null;
  pillEl = null;
  countSpanEl = null;
}

export function renderShortVideoOverlay(
  visible: boolean,
  todayStats: DailyShortVideoStats,
  pulse: boolean,
): void {
  if (!visible || sessionDismissed) {
    removeShortVideoOverlay();
    return;
  }

  ensureOverlayMounted();
  if (!pillEl || !countSpanEl) {
    return;
  }

  const total = getShortVideoTotal(todayStats);
  countSpanEl.textContent = String(total);

  const colors = getBadgeColors(total);
  pillEl.style.borderColor = colors.border;
  pillEl.style.boxShadow = colors.glow;
  pillEl.title = `LifeOS Short Video Counter\nYouTube Shorts: ${todayStats.youtube}\nInstagram Reels: ${todayStats.instagram}\nTikTok: ${todayStats.tiktok}\nFacebook Reels: ${todayStats.facebook}`;

  if (pulse) {
    pillEl.classList.remove("pulse");
    void pillEl.offsetWidth;
    pillEl.classList.add("pulse");
    window.setTimeout(() => {
      pillEl?.classList.remove("pulse");
    }, 220);
  }
}
