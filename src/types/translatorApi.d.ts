/**
 * translatorApi.d.ts
 * Ambient declarations for Chrome's built-in on-device translation APIs
 * (Chrome 138+): `Translator`. TypeScript's `lib.dom` does not ship them yet.
 *
 * Runtime is ALWAYS feature-detected (`typeof Translator === "undefined"`)
 * before use — the API is absent in older Chrome, in insecure contexts and
 * while the language pack is still being downloaded.
 */

export {};

declare global {
  type TranslatorAvailability =
    | "unavailable"
    | "downloadable"
    | "downloading"
    | "available";

  interface TranslatorAvailabilityOptions {
    sourceLanguage: string;
    targetLanguage: string;
  }

  interface TranslatorCreateOptions extends TranslatorAvailabilityOptions {
    /** Receives `downloadprogress` events while the language pack downloads. */
    monitor?: (monitor: EventTarget) => void;
    signal?: AbortSignal;
  }

  interface TranslatorInstance {
    translate(text: string): Promise<string>;
    translateStreaming?(text: string): ReadableStream<string>;
    destroy(): void;
  }

  /** Global `Translator` constructor; absent on unsupported platforms. */
  // eslint-disable-next-line no-var
  var Translator:
    | {
        availability(
          options: TranslatorAvailabilityOptions,
        ): Promise<TranslatorAvailability>;
        create(options: TranslatorCreateOptions): Promise<TranslatorInstance>;
      }
    | undefined;
}
