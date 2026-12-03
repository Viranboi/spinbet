import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import AuthModal from "../auth/AuthModal";
import { ArrowRight, BadgeCheck, Headphones, LockKeyhole, Menu as MenuIcon, Search, ShieldCheck, Sparkles, Zap } from "lucide-react";
import Header from "../components/qwin/Header";
import { openSupportChat } from "../components/SupportChat";
import { CASINO_GAMES, type CasinoGame } from "./casinoGames";
import { CRASH_VARIANTS } from "../crashOdds";
import { SportsDataService, type SportMatch } from "../sports/sportsData";
import "./HomePage.scss";
import "./SportsPage.scss";

const SIDEBAR: { label: string; icon: string; cat: string }[] = [
  { label: "Providers Spotlight", icon: "🌟", cat: "providers" },
  { label: "All Games", icon: "🎮", cat: "all" },
  { label: "Sports Betting", icon: "⚽", cat: "sports" },
  { label: "New Games", icon: "🆕", cat: "new" },
  { label: "Drops and Wins", icon: "💧", cat: "all" },
  { label: "Live Casino", icon: "📹", cat: "live" },
  { label: "Blackjack", icon: "♠️", cat: "table" },
  { label: "Roulette", icon: "🎡", cat: "table" },
  { label: "Slots", icon: "🎰", cat: "slots" },
  { label: "Crash Games", icon: "🚀", cat: "crash" },
  { label: "Game Shows", icon: "🎪", cat: "live" },
  { label: "VIP Program", icon: "👑", cat: "all" },
  { label: "Wednesday Free Spins", icon: "🌀", cat: "all" },
  { label: "Challenges", icon: "🏁", cat: "all" },
  { label: "Blog", icon: "📰", cat: "all" },
  { label: "Support", icon: "💬", cat: "all" },
];

const TABS = ["All Games", "Popular", "New Games", "Provider Spotlight", "Crash", "Table Games"];

// Homepage casino shelf: SkyLift + Drive It + Mines plus 7 new arrivals (all with real artwork).
const FEATURED_HOME_IDS = [
  "aviator",
  ...CRASH_VARIANTS.map((v) => v.id),
  "aviator-pixi",
  "telegram-crash",
  "aviator-socket",
  "crash-example",
  "igaming-crash",
  "drive-it",
  "mines",
  "floating-dragon",
  "starlight-princess-1000",
  "sugar-supreme",
  "big-bamboo",
  "money-train-2",
  "mental",
  "jammin-jars-2",
];

const CRASH_VARIANT_GRADIENTS = [
  "linear-gradient(135deg,#ff3d00,#ff8a00)",
  "linear-gradient(135deg,#ff2d95,#ff7a00)",
  "linear-gradient(135deg,#00d4ff,#60a5fa)",
  "linear-gradient(135deg,#39ff14,#10b981)",
  "linear-gradient(135deg,#60a5fa,#2563eb)",
  "linear-gradient(135deg,#a855f7,#ec4899)",
  "linear-gradient(135deg,#ffd400,#ff8c00)",
  "linear-gradient(135deg,#ff1744,#ff5c7a)",
  "linear-gradient(135deg,#8b5cf6,#a5b4fc)",
  "linear-gradient(135deg,#14b8a6,#5eead4)",
];

const TRUST_ITEMS = [
  { icon: LockKeyhole, title: "MTN MoMo payouts", sub: "Fast local withdrawals" },
  { icon: ShieldCheck, title: "Provably fair", sub: "Verify every round" },
  { icon: BadgeCheck, title: "Secure sessions", sub: "Protected accounts" },
  { icon: Headphones, title: "24/7 support", sub: "Live chat on site" },
];

function GameThumb({ g, onClick }: { g: CasinoGame; onClick: () => void }) {
  return (
    <div
      className="ref-card"
      role="button"
      tabIndex={0}
      aria-label={`Play ${g.name}`}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
    >
      <div className="ref-art" style={{ background: g.gradient }}>
        <span className="ref-emoji">{g.icon}</span>
        {g.thumb && (
          <img
            className="ref-thumb"
            src={g.thumb}
            alt={g.name}
            loading="lazy"
            onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
          />
        )}
        {g.hot && <span className="ref-badge hot">HOT</span>}
        {g.new && <span className="ref-badge new">NEW</span>}
        <span className="ref-hover">▶ Play now</span>
      </div>
      <div className="ref-name">{g.name}</div>
      <div className="ref-sub">{g.provider}</div>
    </div>
  );
}

export default function HomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  function openAuth(mode: "login" | "register" = "register") { setAuthMode(mode); setAuthOpen(true); }
  function goSkyLift() { if (!user) { openAuth("register"); return; } navigate("/skylift"); }
  function playCrashVariant(variant: (typeof CRASH_VARIANTS)[number]) {
    if (!user) { openAuth("register"); return; }
    navigate(variant.route);
  }
  const [activeTab, setActiveTab] = useState("All Games");
  const [sideCat, setSideCat] = useState("all");
  const [query, setQuery] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sportMatches, setSportMatches] = useState<SportMatch[]>([]);

  useEffect(() => {
    let on = true;
    SportsDataService.getFixtures().then((ms) => {
      if (on) setSportMatches(ms);
    }).catch(() => {});
    return () => { on = false; };
  }, []);

  function matchQuery(g: CasinoGame): boolean {
    const q = query.trim().toLowerCase();
    return !q || g.name.toLowerCase().includes(q) || g.provider.toLowerCase().includes(q);
  }

  const homeGames = FEATURED_HOME_IDS.map((id) => CASINO_GAMES.find((g) => g.id === id)).filter(
    (g): g is CasinoGame => !!g && matchQuery(g)
  );
  const continueGames = ["aviator", "redline", "afterburn"]
    .map((id) => CASINO_GAMES.find((g) => g.id === id))
    .filter((g): g is CasinoGame => !!g);

  function play(g: CasinoGame) {
    if (g.id === "aviator") { goSkyLift(); return; }
    const variant = CRASH_VARIANTS.find((v) => v.id === g.id);
    if (variant) {
      if (!user) { openAuth("register"); return; }
      navigate(variant.route);
      return;
    }
    if (g.id === "mines") { navigate("/mines"); return; }
    if (["aviator-pixi","telegram-crash","aviator-socket","crash-example","igaming-crash"].includes(g.id)) {
      navigate(`/casino?play=${g.id}`);
      return;
    }
    navigate("/casino");
  }

  function sideClick(item: { label: string; icon: string; tab?: string; to?: string; cat: string }) {
    if (item.label === "Support") {
      openSupportChat();
      setDrawerOpen(false);
      return;
    }
    if (item.cat === "sports") {
      navigate("/sports");
    } else if (item.cat === "crash") {
      document.getElementById("crash-instant")?.scrollIntoView({ behavior: "smooth" });
    } else {
      setSideCat(item.cat);
      setActiveTab("All Games");
    }
    setDrawerOpen(false);
  }

  const sideNav = (
    <nav className="sb-sidenav">
      {SIDEBAR.map((s) => (
        <button
          key={s.label}
          className={`sb-side-item${sideCat === s.cat && s.cat !== "crash" ? " active" : ""}`}
          onClick={() => sideClick(s)}
        >
          <span className="sb-side-ico">{s.icon}</span>
          <span>{s.label}</span>
        </button>
      ))}
      <div className="sb-side-promo">
        <div className="sb-side-promo-title">WEEKLY FREE SPINS</div>
        <div className="sb-side-promo-sub">Every Wednesday on bet365</div>
        <button onClick={() => navigate("/promotions")}>Learn More</button>
      </div>
    </nav>
  );

  return (
    <div className="sb-app">
      <Header onMenu={() => setDrawerOpen(true)} />

      <div className="sb-layout">
        <aside className="sb-left">{sideNav}</aside>

        <main className="sb-main">
          <section className="hp-hero-wrap" aria-label="Welcome and promotions">
            <div className="hp-hero">
              <div className="hp-hero-copy">
                <span className="hp-eyebrow"><Sparkles size={13} /> BET365 • RED / BLACK EDITION</span>
                <h1>Own the fall.<br /><em>Cash out before the crash.</em></h1>
                <p>Server-authoritative SkyLift odds, ten instant local crash variants, and MTN MoMo payouts — all in one sharp, fast lobby.</p>
                <div className="hp-hero-actions">
                  <button className="hp-btn primary" type="button" onClick={goSkyLift}>Play SkyLift <ArrowRight size={16} /></button>
                  <button className="hp-btn secondary" type="button" onClick={() => navigate("/promotions")}>See promotions</button>
                </div>
                <div className="hp-hero-meta">
                  <span><ShieldCheck size={14} /> Provably fair</span>
                  <span><Zap size={14} /> Instant local play</span>
                  <span><Headphones size={14} /> 24/7 support</span>
                </div>
              </div>
              <div className="hp-hero-art" aria-hidden="true">
                <div className="hp-grid-lines" />
                <div className="hp-orbit one" />
                <div className="hp-orbit two" />
                <svg className="hp-chart" viewBox="0 0 320 150" preserveAspectRatio="none">
                  <path d="M0 135 C50 132 70 115 105 92 C135 72 160 80 188 48 C214 18 245 30 320 8" />
                </svg>
                <span className="hp-plane">✈</span>
                <span className="hp-multiplier">12.48×</span>
                <span className="hp-crash-label">CRASH</span>
              </div>
            </div>
            <div className="hp-promo-stack">
              <button className="hp-promo-card accent" type="button" onClick={() => openAuth("register")}>
                <span>NEW PLAYER BOOST</span>
                <strong>Up to 100% welcome credit</strong>
                <small>Join in under 60 seconds</small>
                <i>Claim offer <ArrowRight size={13} /></i>
              </button>
              <button className="hp-promo-card" type="button" onClick={() => navigate("/promotions")}>
                <span>WEDNESDAY DROPS</span>
                <strong>Free spins every week</strong>
                <small>Active for verified players</small>
                <i>View drops <ArrowRight size={13} /></i>
              </button>
            </div>
          </section>

          <section className="hp-trust" aria-label="Why players choose BET365">
            {TRUST_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div className="hp-trust-item" key={item.title}>
                  <span className="hp-trust-ico"><Icon size={17} /></span>
                  <span><b>{item.title}</b><small>{item.sub}</small></span>
                </div>
              );
            })}
          </section>

          <section className="hp-continue">
            <div className="sb-section-head">
              <h3>Pick up where you left off</h3>
              <button type="button" onClick={() => navigate("/casino")}>Your library</button>
            </div>
            <div className="hp-continue-grid">
              {continueGames.map((g) => (
                <button className="hp-continue-card" key={g.id} type="button" onClick={() => play(g)}>
                  <span className="hp-continue-art">{g.icon}</span>
                  <span className="hp-continue-copy"><b>{g.name}</b><small>{g.provider}</small></span>
                  <span className="hp-continue-cta">Resume <ArrowRight size={13} /></span>
                </button>
              ))}
            </div>
          </section>

          {/* ===== filter tabs ===== */}
          <section className="sb-toolbar">
            <div className="sb-tabs">
              {TABS.map((t) => (
                <button key={t} className={`sb-tab${activeTab === t ? " active" : ""}`} onClick={() => setActiveTab(t)}>
                  {t}
                </button>
              ))}
            </div>
            <div className="sb-tool-search">
              <Search size={15} />
              <input placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <button className="sb-btn-gold sb-prov-btn" onClick={() => setActiveTab("Provider Spotlight")}>PROVIDERS</button>
          </section>

          {/* ===== Top 10 casino games ===== */}
          <section className="sb-section">
            <div className="sb-section-head">
              <h3>🎰 Casino Games</h3>
              <button onClick={() => navigate("/casino")}>View All</button>
            </div>
            <div className="ref-grid">
              {homeGames.map((g) => <GameThumb key={g.id} g={g} onClick={() => play(g)} />)}
            </div>
            {homeGames.length === 0 && <div className="sb-empty">No games in this section.</div>}
            <button className="sb-see-more" onClick={() => navigate("/casino")}>
              SEE MORE — ALL 1000 CASINO GAMES
              <span>→</span>
            </button>
          </section>

          {/* ===== Top 15 sports matches ===== */}
          <section className="sb-section">
            <div className="sb-section-head">
              <h3>⚽ Sports Matches</h3>
              <button onClick={() => navigate("/sports")}>View All</button>
            </div>
            <div className="sp-grid">
              {sportMatches.slice(0, 15).map((m) => (
                <div key={m.id} className={`sp-match${m.isLive ? " is-live" : ""}`} onClick={() => navigate("/sports")} style={{ cursor: "pointer" }}>
                  <div className="sp-match-head">
                    <span className="sp-league">{m.flag} {m.league}</span>
                    {m.isLive ? (
                      <span className="sp-live-badge"><i />LIVE {m.minute}&prime;</span>
                    ) : (
                      <span className="sp-time">{m.date} • {m.time}</span>
                    )}
                  </div>
                  <div className="sp-teams">
                    <div className="sp-team">
                      {m.homeLogo && <img src={m.homeLogo} alt="" loading="lazy" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />}
                      <span>{m.homeTeam}</span>
                    </div>
                    <div className="sp-score">{m.isLive ? `${m.liveScore.home} - ${m.liveScore.away}` : "vs"}</div>
                    <div className="sp-team right">
                      <span>{m.awayTeam}</span>
                      {m.awayLogo && <img src={m.awayLogo} alt="" loading="lazy" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />}
                    </div>
                  </div>
                  <div className="sp-odds">
                    <button aria-label={`Back ${m.homeTeam}`} onClick={(e) => { e.stopPropagation(); navigate("/sports"); }}><i>1</i><em>{m.odds.home.toFixed(2)}</em></button>
                    <button aria-label="Back draw" onClick={(e) => { e.stopPropagation(); navigate("/sports"); }}><i>X</i><em>{m.odds.draw.toFixed(2)}</em></button>
                    <button aria-label={`Back ${m.awayTeam}`} onClick={(e) => { e.stopPropagation(); navigate("/sports"); }}><i>2</i><em>{m.odds.away.toFixed(2)}</em></button>
                  </div>
                </div>
              ))}
            </div>
            {sportMatches.length === 0 && (
              <div className="sp-grid hp-skeleton-grid" aria-hidden="true">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div className="hp-skeleton-card" key={i}>
                    <span />
                    <span />
                    <span />
                  </div>
                ))}
              </div>
            )}
            <button className="sb-see-more" onClick={() => navigate("/sports")}>
              SEE MORE — ALL SPORTS MATCHES
              <span>→</span>
            </button>
          </section>

          {/* ===== Crash & Instant — Aviator + Mines playable on scroll ===== */}
          <section className="sb-section" id="crash-instant">
            <div className="sb-section-head">
              <h3>🚀 Crash &amp; Instant — Play Now</h3>
              <button onClick={() => navigate("/casino")}>View All</button>
            </div>
            <div className="sb-featured">
              <button className="sb-feat" style={{ background: "linear-gradient(135deg,#7C3AED,#DB2777)" }} onClick={goSkyLift}>
                <span className="sb-feat-emoji">✈️</span>
                <span className="sb-feat-body"><b>SkyLift</b><i>Spribe • 97% RTP • Cash out before fly-away</i></span>
                <span className="sb-feat-cta">PLAY NOW</span>
              </button>
              {CRASH_VARIANTS.map((v, i) => (
                <button
                  key={v.id}
                  className="sb-feat"
                  style={{ background: CRASH_VARIANT_GRADIENTS[i] }}
                  onClick={() => playCrashVariant(v)}
                >
                  <span className="sb-feat-emoji">✈️</span>
                  <span className="sb-feat-body"><b>{v.name}</b><i>Local Device • {v.tagline}</i></span>
                  <span className="sb-feat-cta">PLAY NOW</span>
                </button>
              ))}
              <button className="sb-feat" style={{ background: "linear-gradient(135deg,#059669,#0EA5E9)" }} onClick={() => navigate("/mines")}>
                <span className="sb-feat-emoji">💣</span>
                <span className="sb-feat-body"><b>Mines</b><i>Spribe • 97% RTP • Find gems, avoid bombs</i></span>
                <span className="sb-feat-cta">PLAY NOW</span>
              </button>
            </div>
          </section>
        </main>
      </div>

      <footer className="sb-footer">
        <span className="sb-f-brand">BET365 © {new Date().getFullYear()}</span>
        <span>18+ Play responsibly. SkyLift &amp; Mines — provably fair.</span>
      </footer>

      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} initialMode={authMode} />

      {drawerOpen && (
        <>
          <div className="qw-overlay" onClick={() => setDrawerOpen(false)} />
          <aside className="qw-drawer sb-drawer">
            <div className="qw-drawer-head">
              <span>Menu</span>
              <button onClick={() => setDrawerOpen(false)}>✕</button>
            </div>
            {sideNav}
          </aside>
        </>
      )}

      <nav className="qw-tabbar sb-tabbar">
        <button className="qw-tab active" type="button" onClick={() => navigate("/")}><MenuIcon size={20} /><span>Home</span></button>
        <button className="qw-tab" type="button" onClick={() => navigate("/casino")}><span>🎰</span><span>Casino</span></button>
        <button className="qw-tab" type="button" onClick={goSkyLift}><span>✈️</span><span>SkyLift</span></button>
        <button className="qw-tab" type="button" onClick={() => navigate("/notifications")}><span>🔔</span><span>Alerts</span></button>
        <button className="qw-tab" type="button" onClick={() => setDrawerOpen(true)}><MenuIcon size={20} /><span>Menu</span></button>
      </nav>
    </div>
  );
}
