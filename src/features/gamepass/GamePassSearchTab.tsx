import { useEffect, useRef, useState } from "preact/hooks";
import type { Language } from "@/types/types.js";
import { translations } from "@/utils/i18n.js";
import { fetchGamePassCatalog, searchGamePassCatalog, type GamePassGame, type GamePassPlatform } from "./catalog.js";
import { fetchGamePassIndex, type GamePassIndex } from "./plans.js";

export function GamePassSearchTab({ lang }: { lang: Language }) {
  const t = translations[lang];
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState<GamePassPlatform>("pc");
  const [results, setResults] = useState<GamePassGame[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const request = useRef(0);
  const activeLookup = useRef<AbortController>();
  const [progress, setProgress] = useState({ loaded: 0, total: 0 });
  const [index, setIndex] = useState<GamePassIndex>();
  const [indexError, setIndexError] = useState(false);
  const [indexAttempt, setIndexAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setIndex(undefined);
    setIndexError(false);
    void fetchGamePassIndex(platform).then((value) => {
      if (active) { setIndex(value); }
    }).catch(() => { if (active) { setIndexError(true); } });
    return () => { active = false; };
  }, [platform, indexAttempt]);
  useEffect(() => () => { request.current++; activeLookup.current?.abort(); }, []);

  const reset = () => { request.current++; activeLookup.current?.abort(); setResults([]); setStatus("idle"); };
  const search = async () => {
    if (!query.trim()) {return;}
    const current = ++request.current;
    activeLookup.current?.abort();
    const controller = new AbortController();
    activeLookup.current = controller;
    setProgress({ loaded: 0, total: 0 });
    setStatus("loading");
    setResults([]);
    try {
      const [games, membership] = await Promise.all([fetchGamePassCatalog(platform, (loaded, total) => {
        if (current === request.current) { setProgress({ loaded, total }); }
      }, controller.signal), fetchGamePassIndex(platform)]);
      if (current !== request.current) {return;}
      setIndex(membership);
      setIndexError(false);
      setResults(searchGamePassCatalog(games, query));
      setStatus("success");
    } catch {
      if (current === request.current) {setStatus("error");}
    }
  };

  return (
    <section className="gamepass-panel" aria-label={t.fg_tab_gamepass}>
      <h2>{t.fg_tab_gamepass}</h2>
      <p className="gamepass-description">{t.gp_description}</p>
      <form className="gamepass-search" onSubmit={(event) => { event.preventDefault(); void search(); }}>
        <label className="gamepass-platform">
          {t.gp_platform}
          <select value={platform} onChange={(event) => { reset(); setPlatform(event.currentTarget.value as GamePassPlatform); }}>
            <option value="pc">PC</option>
            <option value="console">Xbox</option>
          </select>
        </label>
        <div className="search-input-group">
          <input type="search" value={query} aria-label={t.search_game_placeholder}
            placeholder={t.search_game_placeholder} onInput={(event) => { reset(); setQuery(event.currentTarget.value); }} />
          <button className="was-it-free-search-btn" type="submit" disabled={!query.trim() || status === "loading"}>{t.search_btn}</button>
        </div>
      </form>
      <div className="gamepass-summary" aria-live="polite">
        {index ? <>
          <p><strong>{t.gp_total}: {index.ids.length}</strong> · {platform === "pc" ? "PC" : "Xbox"} · TR</p>
          <div className="gamepass-plan-badges">{index.plans.map((plan) => <span key={plan.name}>{plan.name}: {plan.ids.length}</span>)}</div>
          <p className="gamepass-description">{t.gp_count_note} · {new Date(index.checkedAt).toLocaleString(lang === "tr" ? "tr-TR" : "en-US")}</p>
        </> : indexError ? <><p>{t.gp_counts_error}</p><button className="history-link-btn" onClick={() => setIndexAttempt((value) => value + 1)}>{t.retry}</button></> : <p>{t.gp_counts_loading}</p>}
      </div>
      <div aria-live="polite" aria-busy={status === "loading"}>
        {status === "loading" && <div className="free-games-loading"><div className="spinner" /><p>{t.gp_loading}{progress.total > 0 && ` (${progress.loaded}/${progress.total})`}</p></div>}
        {status === "error" && <div className="free-games-error"><p>{t.gp_error}</p><button onClick={() => void search()}>{t.retry}</button></div>}
        {status === "success" && (results.length ? <>
          <p className="gamepass-status">{t.gp_found} ({results.length})</p>
          <div className="was-it-free-results">{results.map((game) => (
            <article key={game.id} className="history-card gamepass-card">
              <div className="gamepass-cover">
                <span aria-hidden="true">🎮</span>
                {game.imageUrl && <img src={game.imageUrl} alt={game.title} loading="lazy" decoding="async"
                  onError={(event) => { event.currentTarget.hidden = true; }} />}
              </div>
              <div className="gamepass-plan-badges" aria-label={t.gp_plans}>
                {index?.plans.filter((plan) => plan.ids.includes(game.id)).map((plan) => <span key={plan.name}>{plan.name}</span>)}
              </div>
              <h3 className="history-title">{game.title}</h3>
              <a className="history-link-btn" href={`https://www.xbox.com/tr-TR/games/store/-/${game.id}`} target="_blank" rel="noopener noreferrer">{t.gp_store}</a>
            </article>
          ))}</div>
        </> : <div className="free-games-empty"><p>{t.gp_empty}</p></div>)}
      </div>
      <p className="gamepass-description">{t.gp_note}</p>
      <a className="history-link-btn" href="https://www.xbox.com/tr-TR/xbox-game-pass/games" target="_blank" rel="noopener noreferrer">{t.gp_catalog}</a>
    </section>
  );
}
