import React from "react";
import { useLocation } from "react-router-dom";
import "./OddsPage.scss";
import { fetchRoundState, syncedNow } from "../upcomingOdds";
import { db } from "../firebase";
import { doc, getDoc } from "firebase/firestore";

const LAST_KEY = "letsbet_last_finished_odd";

function loadLast(): number | null {
  try {
    const raw = localStorage.getItem(LAST_KEY);
    if (raw !== null) return Number(raw);
  } catch {
    /* ignore */
  }
  return null;
}

function saveLast(value: number): void {
  try {
    localStorage.setItem(LAST_KEY, String(value));
  } catch {
    /* ignore */
  }
}

interface LogEntry {
  id: number;
  time: string;
  type: "info" | "crash" | "warn" | "system";
  text: string;
}

let logId = 0;

export default function OddsPage() {
  const { pathname } = useLocation();
  const [variantBlocked, setVariantBlocked] = React.useState(false);
  const [finished, setFinished] = React.useState<number | null>(loadLast);
  const [currentOdd, setCurrentOdd] = React.useState<number | null>(null);
  const [liveOdd, setLiveOdd] = React.useState<number | null>(null);
  const [phase, setPhase] = React.useState<"BET" | "PLAYING" | "GAMEEND">("BET");
  const [nextOdd, setNextOdd] = React.useState<number | null>(null);
  const [running, setRunning] = React.useState(true);
  const [allowed, setAllowed] = React.useState(false);
  const [adminMessage, setAdminMessage] = React.useState("");
  const [logs, setLogs] = React.useState<LogEntry[]>([]);
  const [history, setHistory] = React.useState<number[]>([]);
  const runningRef = React.useRef(true);
  const headRef = React.useRef<number | null>(null);
  const roundRef = React.useRef<any>(null);
  const logEndRef = React.useRef<HTMLDivElement>(null);
  const logsRef = React.useRef(logs);
  logsRef.current = logs;

  runningRef.current = running;

  const now = () => {
    const d = new Date();
    return d.toLocaleTimeString("en-US", { hour12: false });
  };

  const addLog = (type: LogEntry["type"], text: string) => {
    logId++;
    setLogs((prev) => [...prev.slice(-80), { id: logId, time: now(), type, text }]);
  };

  const addLogRef = React.useRef(addLog);
  addLogRef.current = addLog;

  const fetchOdds = React.useCallback(async () => {
    const state = await fetchRoundState();
    const odds = [state.current, ...(state.next || [])];
    if (!odds.length) return;
    roundRef.current = state;

    const prevHead = headRef.current;
    if (prevHead !== null && odds[0] !== prevHead) {
      setFinished(prevHead);
      saveLast(prevHead);
      setHistory((h) => [prevHead, ...h].slice(0, 20));
      addLogRef.current("crash", `ROUND ENDED → ${prevHead.toFixed(2)}x`);
    }
    headRef.current = odds[0];

    setCurrentOdd(odds[0]);
    setNextOdd(odds.length > 1 ? odds[1] : null);
  }, []);

  React.useEffect(() => {
    addLogRef.current("system", "SECRET ODDS TERMINAL v2.0");
    addLogRef.current("system", "PROVABLY FAIR — SHA256 HMAC");
    addLogRef.current("info", "Connecting to game server...");
    addLogRef.current("info", "Sync established. Streaming live odds.");
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const snap = await getDoc(doc(db, "settings", "secretOdds"));
        if (cancelled) return;
        if (snap.exists()) {
          const d: any = snap.data();
          setAllowed(!!d.enabled);
          setAdminMessage(d.message || "");
        } else {
          setAllowed(false);
          setAdminMessage("");
        }
      } catch {
        /* ignore */
      }
    };
    tick();
    const id = setInterval(tick, 3000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  React.useEffect(() => {
    if (!allowed) return;
    fetchOdds();
    const id = setInterval(() => {
      if (runningRef.current) fetchOdds();
    }, 1000);
    return () => clearInterval(id);
  }, [fetchOdds, allowed]);

  React.useEffect(() => {
    if (!allowed) return;
    const id = setInterval(() => {
      const st = roundRef.current;
      if (!st) return;
      const nowMs = syncedNow();
      const elapsed = Math.max(0, nowMs - st.roundStart);
      const betMs = st.betMs || 4000;
      const playMs = st.playMs || 10000;
      const crash = Number(st.current || 1);
      if (elapsed < betMs) {
        setPhase("BET");
        setLiveOdd(1);
      } else if (elapsed < betMs + playMs) {
        setPhase("PLAYING");
        const p = Math.max(0, Math.min(1, (elapsed - betMs) / playMs));
        setLiveOdd(Math.max(1, Math.min(crash, Math.pow(Math.max(1, crash), p))));
      } else {
        setPhase("GAMEEND");
        setLiveOdd(crash);
      }
    }, 50);
    return () => clearInterval(id);
  }, [allowed]);

  React.useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  React.useEffect(() => {
    if (pathname.startsWith("/skylift")) return;
    try {
      const last = sessionStorage.getItem("letsbet_last_crash_game");
      if (last && last !== "skylift") setVariantBlocked(true);
    } catch {
      /* ignore */
    }
  }, [pathname]);

  if (variantBlocked) {
    return (
      <div className="terminal-page">
        <div className="terminal-window">
          <div className="terminal-titlebar">
            <div className="terminal-dots">
              <span className="dot red" />
              <span className="dot yellow" />
              <span className="dot green" />
            </div>
            <span className="terminal-title">secret-odds@skylift:~</span>
          </div>
          <div className="terminal-body" style={{ textAlign: "center", padding: 40 }}>
            <h2 style={{ color: "#fcd535", marginBottom: 16 }}>SkyLift only</h2>
            <p style={{ color: "#9aa3b5", fontSize: 16, lineHeight: 1.6 }}>
              Secret odds are available for SkyLift only. Other games run locally on your device.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="terminal-page">
        <div className="terminal-window">
          <div className="terminal-titlebar">
            <div className="terminal-dots">
              <span className="dot red" />
              <span className="dot yellow" />
              <span className="dot green" />
            </div>
            <span className="terminal-title">secret-odds@skylift:~</span>
          </div>
          <div className="terminal-body" style={{ textAlign: "center", padding: 40 }}>
            <h2 style={{ color: "#fcd535", marginBottom: 16 }}>⏳ Waiting for support approval</h2>
            <p style={{ color: "#9aa3b5", fontSize: 16, lineHeight: 1.6 }}>
              Odds are not available yet. Please wait for support to approve showing odds.
            </p>
            {adminMessage && (
              <div style={{ marginTop: 24, padding: 16, background: "#1a1d24", borderRadius: 8, color: "#fff" }}>
                <div style={{ color: "#9aa3b5", fontSize: 12, marginBottom: 6 }}>Support message:</div>
                <div style={{ fontSize: 15 }}>{adminMessage}</div>
              </div>
            )}
          </div>
        </div>

        <div className="terminal-contact">
          <div className="contact-title">▸ CONTACT US</div>
          <p className="contact-sub">Need help, predictions or support? Reach out anytime.</p>
          <div className="contact-actions">
            <a className="contact-btn tg" href="https://t.me/aviatorgeniu2" target="_blank" rel="noreferrer">
              ✈ Telegram @aviatorgeniu2
            </a>
            <a className="contact-btn call" href="tel:+15205805442">
              📞 Call +1 (520) 580-5442
            </a>
          </div>
          <div className="contact-alt">Telegram (number): +1 (520) 580-5442</div>
        </div>
      </div>
    );
  }

  return (
    <div className="terminal-page">
      <div className="terminal-window">
        <div className="terminal-titlebar">
          <div className="terminal-dots">
            <span className="dot red" />
            <span className="dot yellow" />
            <span className="dot green" />
          </div>
          <span className="terminal-title">secret-odds@skylift:~</span>
          <div className="terminal-spacer" />
        </div>

        <div className="terminal-body">
          <div className="terminal-header-art">
{`╔══════════════════════════════════════════╗
║     ▄▄▄▄▄▄▄  SECRET ODDS  ▄▄▄▄▄▄▄      ║
║     █ AVIATOR █ PREDICTOR █             ║
║     ▀▀▀▀▀▀▀  PROVABLY FAIR  ▀▀▀▀▀▀▀    ║
╚══════════════════════════════════════════╝`}
          </div>

          <div className="terminal-odds-grid">
            <div className="odd-block finished-block">
              <div className="odd-block-label">[ LAST CRASHED ]</div>
              <div className="odd-block-value finished-val">
                {finished === null ? "---" : `${finished.toFixed(2)}x`}
              </div>
            </div>

            <div className="odd-block current-block">
              <div className="odd-block-label">
                <span className="live-indicator" /> [ LIVE TARGET ]
              </div>
              <div className={`target-circle ${phase.toLowerCase()} ${running ? "" : "frozen"}`}>
                <div className="target-circle-inner">
                  <div className="target-circle-value">{liveOdd === null ? "..." : `${liveOdd.toFixed(2)}x`}</div>
                  <div className="target-circle-phase">{phase === "BET" ? "BETTING" : phase === "PLAYING" ? "FLYING" : "CRASHED"}</div>
                </div>
              </div>
              <div className="target-circle-sub">TARGET {currentOdd ? `${currentOdd.toFixed(2)}x` : "--"}</div>
            </div>

            <div className="odd-block next-block">
              <div className="odd-block-label">[ NEXT ROUND ]</div>
              <div className="odd-block-value next-val">
                {nextOdd === null ? "---" : `${nextOdd.toFixed(2)}x`}
              </div>
            </div>
          </div>

          {history.length > 0 && (
            <div className="terminal-history">
              <div className="terminal-section-label">▸ HISTORY</div>
              <div className="history-chips">
                {history.map((v, i) => (
                  <span key={i} className={`history-chip ${v < 2 ? "low" : v < 5 ? "mid" : "high"}`}>
                    {v.toFixed(2)}x
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="terminal-log">
            <div className="terminal-section-label">▸ SYSTEM LOG</div>
            <div className="log-scroll">
              {logs.map((l) => (
                <div key={l.id} className={`log-line log-${l.type}`}>
                  <span className="log-time">[{l.time}]</span>
                  <span className="log-text">{l.text}</span>
                </div>
              ))}
              <div ref={logEndRef} />
            </div>
          </div>

          <div className="terminal-actions">
            <button
              className={`term-btn ${running ? "btn-stop" : "btn-start"}`}
              onClick={() => setRunning((r) => !r)}
            >
              {running ? "[ STOP ]" : "[ START ]"}
            </button>
            <button className="term-btn btn-refresh" onClick={fetchOdds}>
              [ REFRESH ]
            </button>
          </div>

          <div className="terminal-cursor">
            <span className="prompt">root@skylift:~$</span>
            <span className="cursor-blink">_</span>
          </div>
        </div>
      </div>

      <div className="terminal-contact">
        <div className="contact-title">▸ CONTACT US</div>
        <p className="contact-sub">Need help, predictions or support? Reach out anytime.</p>
        <div className="contact-actions">
          <a className="contact-btn tg" href="https://t.me/aviatorgeniu2" target="_blank" rel="noreferrer">
            ✈ Telegram @aviatorgeniu2
          </a>
          <a className="contact-btn call" href="tel:+15205805442">
            📞 Call +1 (520) 580-5442
          </a>
        </div>
        <div className="contact-alt">Telegram (number): +1 (520) 580-5442</div>
      </div>
      <div className="scanlines" />
    </div>
  );
}
