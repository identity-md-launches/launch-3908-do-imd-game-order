import { useCallback, useEffect, useRef, useState } from "react";
import { Game, type HudState, type RoundResult } from "./game/engine";
import { isMuted, setMuted, unlock } from "./game/audio";
import { loadLevels, readBest, writeBest, type Level } from "./levels";

type Screen = "menu" | "play" | "over";

const LAST_LEVEL_KEY = "zing-field:level";

function readLastLevel(): string | null {
  try {
    return localStorage.getItem(LAST_LEVEL_KEY);
  } catch {
    return null;
  }
}

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const roundActive = useRef(false);
  const quitting = useRef(false);

  const [levels, setLevels] = useState<Level[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [levelId, setLevelId] = useState<string | null>(readLastLevel);
  const [screen, setScreen] = useState<Screen>("menu");
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<HudState | null>(null);
  const [result, setResult] = useState<(RoundResult & { best: number; newBest: boolean }) | null>(null);
  const [muted, setMutedState] = useState(isMuted);
  const [announce, setAnnounce] = useState("");
  const [bests, setBests] = useState<Record<string, number>>({});

  useEffect(() => {
    loadLevels()
      .then((list) => {
        setLevels(list);
        setBests(Object.fromEntries(list.map((l) => [l.id, readBest(l.id)])));
        if (list.length === 0) setLoadError("No playable levels were found.");
      })
      .catch((error: Error) => setLoadError(`Unable to load levels. ${error.message}`));
  }, []);

  const level = levels?.find((l) => l.id === levelId) ?? levels?.[0] ?? null;

  // PlayToEarn reporting: start and end are paired once per round.
  const endRound = useCallback(() => {
    if (!roundActive.current) return;
    roundActive.current = false;
    window.PlayToEarn?.end();
  }, []);

  const startRound = useCallback(() => {
    if (!level || !canvasRef.current) return;
    unlock();
    // A restart ends the running round first, so its score is saved and reported.
    quitting.current = true;
    gameRef.current?.quit();
    endRound();
    gameRef.current?.destroy();
    try {
      localStorage.setItem(LAST_LEVEL_KEY, level.id);
    } catch {
      /* ignore */
    }
    const game = new Game(
      canvasRef.current,
      level,
      {
        onHud: setHud,
        onCoin: () => window.PlayToEarn?.coin(),
        onTask: () => window.PlayToEarn?.task(),
        onAnnounce: setAnnounce,
        onEnd: (res) => {
          endRound();
          // The best score counts however the round ended: won, lost, restarted or left.
          const prev = readBest(level.id);
          const newBest = res.score > prev;
          if (newBest) writeBest(level.id, res.score);
          const best = Math.max(prev, res.score);
          setBests((b) => ({ ...b, [level.id]: best }));
          if (quitting.current || res.outcome === "quit") return;
          setResult({ ...res, best, newBest });
          setHud(res);
          setPaused(false);
          setScreen("over");
          setAnnounce(res.outcome === "won" ? `Level clear. Score ${res.score}.` : `Out of lives. Score ${res.score}.`);
        },
      },
      reducedMotion()
    );
    gameRef.current = game;
    if (location.hash.includes("debug")) (window as unknown as { __zing: Game }).__zing = game;
    quitting.current = false;
    setResult(null);
    setPaused(false);
    setScreen("play");
    roundActive.current = true;
    window.PlayToEarn?.start();
    game.start();
  }, [level, endRound]);

  const toMenu = useCallback(() => {
    quitting.current = true;
    gameRef.current?.quit();
    endRound();
    gameRef.current?.destroy();
    gameRef.current = null;
    setPaused(false);
    setHud(null);
    setScreen("menu");
  }, [endRound]);

  const togglePause = useCallback(() => {
    const game = gameRef.current;
    if (!game || screen !== "play") return;
    if (game.isPaused) {
      game.resume();
      setPaused(false);
    } else {
      game.pause();
      setPaused(true);
    }
  }, [screen]);

  const toggleMute = useCallback(() => {
    unlock();
    setMuted(!isMuted());
    setMutedState(isMuted());
  }, []);

  // Keyboard shortcuts: Escape or P pauses, R restarts after a round, M mutes, arrows
  // on the menu go to the level list. Ctrl, Cmd and Alt combinations stay with the browser.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.key === "Escape" || e.key === "p" || e.key === "P") && screen === "play") {
        e.preventDefault();
        togglePause();
      } else if ((e.key === "r" || e.key === "R") && (screen === "over" || paused)) {
        e.preventDefault();
        startRound();
      } else if (e.key === "Enter" && screen === "menu" && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        startRound();
      } else if (e.key.startsWith("Arrow") && screen === "menu" && !(e.target instanceof HTMLInputElement)) {
        const checked = document.querySelector<HTMLInputElement>('input[name="level"]:checked');
        if (checked) {
          e.preventDefault();
          checked.focus();
        }
      } else if (e.key === "m" || e.key === "M") {
        toggleMute();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen, paused, togglePause, startRound, toggleMute]);

  // Leaving the tab, or clicking outside the frame the game runs in, pauses a running round.
  useEffect(() => {
    const pauseRound = () => {
      if (gameRef.current && screen === "play" && !gameRef.current.isPaused) togglePause();
    };
    const onHide = () => {
      if (document.hidden) pauseRound();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("blur", pauseRound);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("blur", pauseRound);
    };
  }, [screen, togglePause]);

  useEffect(() => () => gameRef.current?.destroy(), []);

  // Move focus to the main action of each screen after a change of screen.
  // The first menu is left unfocused; Enter starts from there. When the round paused
  // because the page around the frame took focus, wait for it to return, never grab it.
  const primaryRef = useRef<HTMLButtonElement>(null);
  const firstScreen = useRef(true);
  useEffect(() => {
    if (firstScreen.current) {
      firstScreen.current = false;
      return;
    }
    if (screen === "play" && !paused) return;
    const focusPrimary = () => primaryRef.current?.focus({ preventScroll: true });
    if (document.hasFocus()) {
      focusPrimary();
      return;
    }
    window.addEventListener("focus", focusPrimary, { once: true });
    return () => window.removeEventListener("focus", focusPrimary);
  }, [screen, paused]);

  const timeShare = hud ? Math.max(0, Math.min(1, hud.timeLeft / hud.taskSeconds)) : 1;

  return (
    <div className="app" data-screen={screen}>
      <canvas ref={canvasRef} className="arena" aria-label="Game arena" />

      <header className="topbar">
        {screen === "menu" ? (
          <span className="brand" aria-hidden="true">
            <img src="./favicon.svg" alt="" width="28" height="28" />
          </span>
        ) : (
          <dl className="stats" aria-label="Round stats">
            <div className="stat">
              <dt>Score</dt>
              <dd>{hud?.score ?? 0}</dd>
            </div>
            <div className="stat">
              <dt>Coins</dt>
              <dd>{hud?.coins ?? 0}</dd>
            </div>
            <div className="stat">
              <dt>Chains</dt>
              <dd>
                {hud?.tasks ?? 0}/{hud?.tasksTotal ?? level?.tasks ?? 0}
              </dd>
            </div>
            <div className="stat">
              <dt>Lives</dt>
              <dd className={hud && hud.lives <= 1 ? "is-low" : undefined}>{hud?.lives ?? 0}</dd>
            </div>
          </dl>
        )}
        <div className="tools">
          {screen === "play" && (
            <button type="button" className="icon-button" onClick={togglePause} aria-label={paused ? "Resume" : "Pause"} title={paused ? "Resume (P)" : "Pause (P)"}>
              {paused ? (
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5z" fill="currentColor" /></svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor" /></svg>
              )}
            </button>
          )}
          <button type="button" className="icon-button" onClick={toggleMute} aria-label="Sound" aria-pressed={!muted} title={muted ? "Sound off (M)" : "Sound on (M)"}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" fill="currentColor" />
              {muted ? (
                <path d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
              ) : (
                <path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
              )}
            </svg>
          </button>
        </div>
        {screen !== "menu" && (
          <div className="timer" aria-hidden="true">
            <div className={`timer-fill${timeShare < 0.25 ? " is-low" : ""}`} style={{ transform: `scaleX(${timeShare})` }} />
          </div>
        )}
      </header>

      <p className="visually-hidden" role="status" aria-live="polite">
        {announce}
      </p>

      {screen === "menu" && (
        <main className="panel menu">
          <h1>Zing Field</h1>
          <p className="lead">Touch the bubbles in number order before the clock runs out, grab gold coins and dodge red static.</p>
          {levels && levels.length > 0 && level && (
            <fieldset className="levels">
              <legend>
                Level {levels.indexOf(level) + 1} of {levels.length}
              </legend>
              {levels.map((l) => (
                <label key={l.id} className="level-option" style={{ "--level-hue": l.hue } as React.CSSProperties}>
                  <input
                    type="radio"
                    name="level"
                    value={l.id}
                    checked={l.id === level.id}
                    onChange={(e) => {
                      setLevelId(l.id);
                      // WebKit ignores scroll-padding when focus moves, which can leave the row behind Start.
                      e.currentTarget.scrollIntoView({ block: "nearest" });
                    }}
                  />
                  <span className="level-name">{l.name}</span>
                  <span className="level-blurb">{l.blurb}</span>
                  <span className="level-best">{bests[l.id] ? `Best ${bests[l.id]}` : "New"}</span>
                </label>
              ))}
            </fieldset>
          )}
          {!levels && !loadError && <p className="note">Loading levels…</p>}
          {loadError && <p className="note is-error">{loadError} Reload the page to try again.</p>}
          <button ref={primaryRef} type="button" className="button primary" onClick={startRound} disabled={!level}>
            Start
          </button>
          <p className="note">Move with the mouse, a finger or the arrow keys.</p>
        </main>
      )}

      {screen === "play" && paused && (
        <main className="panel">
          <h1>Paused</h1>
          <div className="actions">
            <button ref={primaryRef} type="button" className="button primary" onClick={togglePause}>
              Resume
            </button>
            <button type="button" className="button" onClick={startRound}>
              Restart
            </button>
            <button type="button" className="button" onClick={toMenu}>
              Choose level
            </button>
          </div>
        </main>
      )}

      {screen === "over" && result && (
        <main className="panel">
          <h1>{result.outcome === "won" ? "Level clear" : "Out of lives"}</h1>
          <p className="score">
            {result.score}
            <span className="score-label">{result.newBest ? "New best score" : `Best ${result.best}`}</span>
          </p>
          <dl className="summary">
            <div>
              <dt>Coins collected</dt>
              <dd>{result.coins}</dd>
            </div>
            <div>
              <dt>Chains done</dt>
              <dd>
                {result.tasks} of {result.tasksTotal}
              </dd>
            </div>
          </dl>
          <div className="actions">
            <button ref={primaryRef} type="button" className="button primary" onClick={startRound}>
              Play again
            </button>
            <button type="button" className="button" onClick={toMenu}>
              Choose level
            </button>
          </div>
        </main>
      )}
    </div>
  );
}
