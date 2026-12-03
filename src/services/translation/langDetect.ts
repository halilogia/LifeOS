/**
 * langDetect.ts
 * Pure, dependency-free language heuristics shared by the background
 * translation service AND the content-script translation client.
 *
 * Kept import-free on purpose: the content IIFE bundle must never pull in
 * logger/storage modules (esbuild name-collision hazard, see contentLogger.ts).
 */

/**
 * Heuristic to detect whether text is likely Turkish.
 * Checks for Turkish-specific characters and high-frequency Turkish stopwords.
 */
export function isLikelyTurkish(text: string): boolean {
  if (!text) {
    return false;
  }
  // Check unique Turkish characters
  if (/[çğıöşüÇĞİÖŞÜ]/.test(text)) {
    return true;
  }
  // Check frequent Turkish grammatical particles & stopwords
  return /\b(ve|bir|bu|ile|için|olan|da|de|gibi|çok|daha|kadar|sonra|olarak|var|yok|ama|veya|fakat|ancak|çünkü|bunu|şun|ben|sen|biz|siz|onlar)\b/i.test(
    text,
  );
}

/**
 * Converts a heuristic Turkish/foreign guess into a concrete source language
 * code usable by the on-device Translator API.
 */
export function guessSourceLanguage(text: string): string {
  return isLikelyTurkish(text) ? "tr" : "en";
}

/**
 * Determines the target language for translation based on text heuristics and user setting.
 */
export function resolveTargetLanguage(text: string, userLang?: string): string {
  const preferredLang = userLang === "en" ? "en" : "tr";
  // Turkish text always travels to English; anything else goes to the user's language.
  if (isLikelyTurkish(text)) {
    return "en";
  }
  return preferredLang;
}
