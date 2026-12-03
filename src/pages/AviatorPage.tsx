import React from "react";
import "./AviatorPage.scss";
import "./AviatorPremium.scss";
import { Provider } from "../context";
import Header from "../components/header";
import BetsUsers from "../components/bet-users";
import Main from "../components/Main";
import Context from "../context";
import { getCrashVariant } from "../crashOdds";
import { useAuth } from "../auth/AuthContext";
import { useBlocked } from "../p2p/hooks";
import { useNavigate } from "react-router-dom";
import AuthModal from "../auth/AuthModal";

// Legacy hardcoded list (kept as fallback) — prefer the 🔒 Lock button in /admin.
const BLOCKED_AVIATOR_EMAILS = ["shyakairatuzi@gmail.com"];

function BlockedConnection() {
  return (
    <div className="main-container">
      <Header />
      <div className="game-container sl-gate-wrap">
        <div className="sl-gate-card">
          <div className="sl-gate-icon">📡</div>
          <h2 className="sl-gate-title">Connection lost</h2>
          <p className="sl-gate-text">Your connection is not stable. Check your internet and try again.</p>
          <button className="sl-gate-btn" onClick={() => window.location.reload()}>
            RETRY
          </button>
        </div>
      </div>
    </div>
  );
}

function SkyLiftGame({ gameName }: { gameName: string }) {
  const { unityLoading, rechargeState, currentProgress } =
    React.useContext(Context);

  return (
    <div className="main-container">
      {!unityLoading && (
        <div className="spribe-splash">
          <img src="/assets/spribe-loading.png" alt="Powered by Spribe" className="spribe-loading-img" />
          <div className="spribe-progress">
            <div className="spribe-progress-bar" style={{ width: `${Math.max(2, currentProgress)}%` }} />
          </div>
          <div className="spribe-progress-text">{Math.round(currentProgress)}%</div>
          <div className="spribe-dots">
            <i /><i /><i />
          </div>
          <div className="spribe-progress-hint">Loading game engine… large 3D assets may take a moment on slow connections.</div>
        </div>
      )}
      {rechargeState && (
        <div className="recharge">
          <div className="recharge-body">
            <div className="recharge-body-font">
              Insufficient balance amount
            </div>
          </div>
        </div>
      )}
      <Header title={gameName} />
      <div className="game-container">
        <BetsUsers />
        <Main />
      </div>
    </div>
  );
}

export default function SkyLiftPage({ variant = "skylift" }: { variant?: string }) {
  const variantInfo = getCrashVariant(variant);
  const gameName = variantInfo?.name || "SkyLift";

  React.useEffect(() => {
    try {
      sessionStorage.setItem("letsbet_last_crash_game", variant);
    } catch {
      /* ignore */
    }
  }, [variant]);

  return (
    <div className={`aviator-page theme-${variant}`}>
      <Provider variant={variant}>
        <SkyLiftGate gameName={gameName} />
      </Provider>
    </div>
  );
}

function SkyLiftGate({ gameName }: { gameName: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const locked = useBlocked();
  const [authOpen, setAuthOpen] = React.useState(true);
  if (!user) {
    return (
      <div className="main-container">
        <Header title={gameName} />
        <div className="game-container sl-gate-wrap">
          <div className="sl-gate-card">
            <div className="sl-gate-icon sl-gate-plane">✈️</div>
            <h3 className="sl-gate-title">Login required</h3>
            <p className="sl-gate-text">Create an account or log in to play {gameName}.</p>
            <button className="sl-gate-btn" onClick={() => navigate("/casino")}>Browse Casino</button>
          </div>
        </div>
        <AuthModal isOpen={authOpen} onClose={() => { setAuthOpen(false); navigate("/casino"); }} initialMode="register" />
      </div>
    );
  }
  const blocked =
    locked ||
    (!!user?.email &&
      BLOCKED_AVIATOR_EMAILS.includes(user.email.toLowerCase()));
  if (blocked) return <BlockedConnection />;
  return <SkyLiftGame gameName={gameName} />;
}
