import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  initTranslationClient,
  resetTranslationClient,
  translateSelectionText,
} from "@/content/infobox/translationClient.js";

type FakeChrome = {
  storage: {
    local: {
      get: (keys: string | string[], cb: (res: Record<string, unknown>) => void) => void;
      set: (items: Record<string, unknown>, cb?: () => void) => void;
    };
    onChanged?: { addListener: () => void };
  };
  runtime: {
    id?: string;
    lastError?: { message: string };
    sendMessage: (
      msg: { type: string; text: string },
      cb: (res: Record<string, unknown>) => void,
    ) => void;
  };
};

const globalRef = globalThis as unknown as { chrome: FakeChrome; Translator?: unknown };

/** Installs a fresh chrome mock with a controllable message relay. */
function installChrome(overrides?: {
  sendMessage?: FakeChrome["runtime"]["sendMessage"];
  storage?: Record<string, unknown>;
}): { sent: string[] } {
  const store = new Map<string, unknown>(Object.entries(overrides?.storage ?? {}));
  const sent: string[] = [];

  globalRef.chrome = {
    storage: {
      local: {
        get(keys, cb) {
          const list = Array.isArray(keys) ? keys : [keys];
          const res: Record<string, unknown> = {};
          for (const key of list) {
            if (store.has(key)) {
              res[key] = store.get(key);
            }
          }
          cb(res);
        },
        set(items, cb) {
          for (const [k, v] of Object.entries(items)) {
            store.set(k, v);
          }
          cb?.();
        },
      },
    },
    runtime: {
      id: "lifeos-test",
      lastError: undefined,
      sendMessage:
        overrides?.sendMessage ??
        ((msg, cb) => {
          sent.push(msg.text);
          cb({ translation: `cloud:${msg.text}` });
        }),
    },
  };

  return { sent };
}

describe("translationClient", () => {
  beforeEach(() => {
    resetTranslationClient();
    delete globalRef.Translator;
  });

  afterEach(() => {
    resetTranslationClient();
    delete globalRef.Translator;
    vi.restoreAllMocks();
  });

  it("routes short text through the on-device engine when available", async () => {
    const { sent } = installChrome();
    const translateSpy = vi.fn().mockResolvedValue("  Yerel çeviri  ");
    globalRef.Translator = {
      availability: vi.fn().mockResolvedValue("available"),
      create: vi.fn().mockResolvedValue({
        translate: translateSpy,
        destroy: vi.fn(),
      }),
    };

    const outcome = await translateSelectionText("Hello there, friend");

    expect(outcome.source).toBe("local");
    expect(outcome.translation).toBe("Yerel çeviri");
    expect(outcome.targetLang).toBe("tr");
    expect(translateSpy).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(0); // no network hop at all
  });

  it("falls back to the cloud relay when the on-device pack is not ready", async () => {
    const { sent } = installChrome();
    const create = vi.fn();
    globalRef.Translator = {
      availability: vi.fn().mockResolvedValue("downloadable"),
      create: vi.fn().mockResolvedValue({ translate: vi.fn(), destroy: vi.fn() }),
    };

    const outcome = await translateSelectionText("Fresh sentence");

    expect(outcome.source).toBe("cloud");
    expect(outcome.translation).toBe("cloud:Fresh sentence");
    expect(sent).toEqual(["Fresh sentence"]);
    void create;
  });

  it("uses the cloud relay when the browser has no on-device engine", async () => {
    const { sent } = installChrome();

    const outcome = await translateSelectionText("Another sentence");

    expect(outcome.source).toBe("cloud");
    expect(sent).toHaveLength(1);
  });

  it("serves repeated selections from the in-memory cache with zero hops", async () => {
    const { sent } = installChrome();

    await translateSelectionText("Cached sentence");
    const second = await translateSelectionText("Cached sentence");

    expect(second.source).toBe("cache");
    expect(second.translation).toBe("cloud:Cached sentence");
    expect(sent).toHaveLength(1);
  });

  it("hydrates the cache from chrome.storage so restarts stay instant", async () => {
    installChrome({
      storage: {
        lang: "tr",
        translation_cache: { "tr:Cold sentence": "Soğuk cümle" },
      },
      sendMessage: () => {
        throw new Error("cloud must not be called on a cache hit");
      },
    });

    initTranslationClient();
    const outcome = await translateSelectionText("Cold sentence");

    expect(outcome.source).toBe("cache");
    expect(outcome.translation).toBe("Soğuk cümle");
  });

  it("targets English for Turkish selections", async () => {
    installChrome();

    const outcome = await translateSelectionText("Merhaba dünya, bugün hava güzel");

    expect(outcome.targetLang).toBe("en");
  });

  it("rejects empty selections without touching any engine", async () => {
    const { sent } = installChrome();

    await expect(translateSelectionText("   ")).rejects.toThrow("Boş metin");
    expect(sent).toHaveLength(0);
  });

  it("surfaces cloud relay errors", async () => {
    installChrome({
      sendMessage: (_msg, cb) => cb({ error: "Translation fetch failed" }),
    });

    await expect(translateSelectionText("Broken")).rejects.toThrow(
      "Translation fetch failed",
    );
  });
});
