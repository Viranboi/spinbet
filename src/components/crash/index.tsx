/* eslint-disable react-hooks/exhaustive-deps */
import React from "react";
import "./crash.scss";
import Context from "../../context";
import { playCrashSound, playWaitingTick, startRoundMusic, fadeOutMusic, playVariantCue } from "../../sounds";
import { getCrashVariant, isSkyLiftVariant } from "../../crashOdds";

let currentFlag = 0;

function buildFlightPath(w: number, h: number, p: number) {
  const startX = w * 0.06;
  const startY = h * 0.84;
  const endX = w * (0.08 + p * 0.52) + w * 0.06;
  const endY = h * (0.74 - p * 0.46) - h * 0.03;
  const c1x = startX + (endX - startX) * 0.28;
  const c1y = startY - h * (0.04 + p * 0.08);
  const c2x = startX + (endX - startX) * 0.7;
  const c2y = endY + h * (0.16 - p * 0.08);
  const line = `M ${startX} ${startY} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${endX} ${endY}`;
  const fill = `${line} L ${endX} ${startY} L ${startX} ${startY} Z`;
  return { line, fill };
}

export default function WebGLStarter() {
  const { GameState, currentNum, time, unityState, myUnityContext, setCurrentTarget, gameVariant } =
    React.useContext(Context);
  const stageName = (getCrashVariant(gameVariant)?.name || "SkyLift").toUpperCase();
  const stageStatus = GameState === "PLAYING" ? "LIVE" : GameState === "GAMEEND" ? "CRASHED" : "NEXT ROUND";
  const fairnessLabel = isSkyLiftVariant(gameVariant) ? "Provably fair · server odds" : "Provably fair · local device";
  const [target, setTarget] = React.useState(1);
  const [waiting, setWaiting] = React.useState(0);
  const [flag, setFlag] = React.useState(1);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const jetRef = React.useRef<HTMLDivElement>(null);
  const trailRef = React.useRef<HTMLDivElement>(null);
  const tickCounterRef = React.useRef(0);
  const lastCrashRef = React.useRef(false);
  const lastWaitingRef = React.useRef(0);
  const roundStartRef = React.useRef<number | null>(null);
  const musicStartedRef = React.useRef(false);
  const basePlayers = React.useRef(4800);
  const [livePlayers, setLivePlayers] = React.useState(4800);
  // Round clock survives re-renders (e.g. Unity load flipping unityState
  // mid-flight). Without this the timer restarted at 1.00x mid-round and the
  // counter visibly jumped backwards.

  const avatarSets = React.useRef([
    ["/avatars/av-3.png","/avatars/av-4.png","/avatars/av-5.png"],
    ["/avatars/av-12.png","/avatars/av-13.png","/avatars/av-14.png"],
    ["/avatars/av-15.png","/avatars/av-39.png","/avatars/av-45.png"],
    ["/avatars/av-3.png","/avatars/av-12.png","/avatars/av-15.png"],
    ["/avatars/av-4.png","/avatars/av-13.png","/avatars/av-39.png"],
  ]);
  const [avatarIdx, setAvatarIdx] = React.useState(0);

  React.useEffect(() => {
    let myInterval;
    if (GameState === "PLAYING") {
      setFlag(2);
      lastCrashRef.current = false;
      tickCounterRef.current = 0;

      if (!musicStartedRef.current) {
        musicStartedRef.current = true;
        if (isSkyLiftVariant(gameVariant)) {
          startRoundMusic();
        } else {
          playVariantCue(gameVariant, "takeoff");
        }
        basePlayers.current = Math.floor(Math.random() * 1500) + 3500;
        setLivePlayers(Math.min(5000, basePlayers.current));
      }

      if (roundStartRef.current === null) {
        roundStartRef.current = time > 0 ? Date.now() - time : Date.now();
      }
      const startTime = roundStartRef.current;
      const crash = currentNum;
      const flightMs = 10000;
      const stageW = containerRef.current?.clientWidth || window.innerWidth;
      const stageH = containerRef.current?.clientHeight || window.innerHeight;
      const getCurrentTime = (e) => {
        const elapsedSec = (Date.now() - startTime) / 1000;
        const p = Math.max(0, Math.min(1, (elapsedSec * 1000) / flightMs));
        const currentMult = Math.max(1, Math.pow(Math.max(1, crash), p));
        const wobble = Math.sin(elapsedSec * 2.8) * stageH * 0.016 + Math.sin(elapsedSec * 5.2) * stageH * 0.004;
        const x = stageW * 0.06 + p * stageW * 0.56;
        const y = stageH * 0.74 - p * stageH * 0.5 + wobble;
        const rot = -10 - p * 12 + Math.sin(elapsedSec * 2.8) * 2.2;

        const path = buildFlightPath(stageW, stageH, p);
        const fillRef = document.querySelector(".aviator-curve-fill") as SVGPathElement | null;
        const lineRef = document.querySelector(".aviator-curve-line") as SVGPathElement | null;
        if (fillRef) fillRef.setAttribute("d", path.fill);
        if (lineRef) lineRef.setAttribute("d", path.line);

        if (jetRef.current) {
          jetRef.current.style.opacity = "1";
          jetRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${rot}deg) scale(${0.92 + p * 0.1})`;
        }
        if (trailRef.current) trailRef.current.style.opacity = String(0.35 + p * 0.55);

        const drop = Math.floor((currentMult - 1) * 800);
        setLivePlayers(Math.min(5000, Math.max(800, basePlayers.current - drop)));

        if (currentMult > 2 && e === 2) {
          setFlag(3);
        } else if (currentMult > 10 && e === 3) {
          setFlag(4);
        }
        // Monotonic: the counter never steps backwards within a round.
        setTarget((prev) => Math.max(prev, currentMult));
        setCurrentTarget(currentMult);
      };
      myInterval = setInterval(() => {
        getCurrentTime(currentFlag);
      }, 50);
      } else if (GameState === "GAMEEND") {
      roundStartRef.current = null;
      setFlag(5);
      if (jetRef.current) {
        jetRef.current.style.transition = "transform 700ms ease-in, opacity 450ms ease";
        jetRef.current.style.transform = `${jetRef.current.style.transform} translate3d(140px,-90px,0) scale(1.05)`;
        jetRef.current.style.opacity = "0";
        setTimeout(() => { if (jetRef.current) jetRef.current.style.transition = ""; }, 750);
      }
      if (trailRef.current) trailRef.current.style.opacity = "0";
      setCurrentTarget(currentNum);
      setTarget(currentNum);
      musicStartedRef.current = false;
      if (isSkyLiftVariant(gameVariant)) {
        fadeOutMusic(250);
      }
      if (!lastCrashRef.current) {
        lastCrashRef.current = true;
        const canvas = containerRef.current?.querySelector(".canvas");
        canvas?.classList.add("crash-shake");
        setTimeout(() => canvas?.classList.remove("crash-shake"), 300);
        setTimeout(() => {
          if (isSkyLiftVariant(gameVariant)) {
            playCrashSound();
          } else {
            playVariantCue(gameVariant, "crash");
          }
        }, 100);
      }
      } else if (GameState === "BET") {
      roundStartRef.current = null;
      setFlag(1);
      if (jetRef.current) {
        jetRef.current.style.opacity = "0";
        jetRef.current.style.transform = "translate3d(4%,74%,0) rotate(-6deg) scale(0.88)";
      }
      if (trailRef.current) trailRef.current.style.opacity = "0";
      const fillRef = document.querySelector(".aviator-curve-fill") as SVGPathElement | null;
      const lineRef = document.querySelector(".aviator-curve-line") as SVGPathElement | null;
      if (fillRef) fillRef.setAttribute("d", "M 60 504 C 180 500, 280 460, 360 410 C 440 360, 520 290, 580 240 L 580 504 Z");
      if (lineRef) lineRef.setAttribute("d", "M 60 504 C 180 500, 280 460, 360 410 C 440 360, 520 290, 580 240");
      let startWaiting = Date.now() - time;
      setTarget(1);
      setCurrentTarget(1);
      lastWaitingRef.current = 0;
      setAvatarIdx(Math.floor(Math.random() * avatarSets.current.length));

      myInterval = setInterval(() => {
        const w = Date.now() - startWaiting;
        setWaiting(w);
        const elapsedSec = w / 1000;
        const tickSec = Math.floor(elapsedSec);
        if (tickSec > lastWaitingRef.current && tickSec < 10) {
          lastWaitingRef.current = tickSec;
          playWaitingTick(elapsedSec * 1000);
        }
      }, 20);
    }
    return () => clearInterval(myInterval);
  }, [GameState, unityState]);

  React.useEffect(() => {
    myUnityContext?.send("GameManager", "RequestToken", JSON.stringify({
      gameState: flag
    }));
    currentFlag = flag;
  }, [flag, myUnityContext]);

  return (
    <div className="crash-container" ref={containerRef}>
      <div className="canvas">
        <svg className="aviator-curve" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="aviRedLine" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" style={{ stopColor: "rgba(var(--av-accent-rgb), 0)" }} />
              <stop offset="35%" style={{ stopColor: "rgba(var(--av-accent-rgb), 0.7)" }} />
              <stop offset="100%" style={{ stopColor: "rgba(var(--av-accent-rgb), 1)" }} />
            </linearGradient>
            <linearGradient id="aviRedFill" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" style={{ stopColor: "rgba(var(--av-accent-rgb), 0.32)" }} />
              <stop offset="100%" style={{ stopColor: "rgba(var(--av-accent-rgb), 0)" }} />
            </linearGradient>
          </defs>
          <path className="aviator-curve-fill" d="M 60 504 C 180 500, 280 460, 360 410 C 440 360, 520 290, 580 240 L 580 504 Z" />
          <path className="aviator-curve-line" d="M 60 504 C 180 500, 280 460, 360 410 C 440 360, 520 290, 580 240" />
        </svg>
        <div ref={jetRef} className="jet-flight">
          <div ref={trailRef} className="jet-trail" />
          <svg className="jet-svg-plane" viewBox="0 0 220 120" aria-hidden="true">
            <defs>
              <linearGradient id="jetBody" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" style={{ stopColor: "var(--av-accent-light)" }} />
                <stop offset="55%" style={{ stopColor: "var(--av-accent)" }} />
                <stop offset="100%" style={{ stopColor: "var(--av-accent-dark)" }} />
              </linearGradient>
              <linearGradient id="jetWing" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" style={{ stopColor: "var(--av-accent-2)" }} />
                <stop offset="100%" style={{ stopColor: "var(--av-accent-2-dark)" }} />
              </linearGradient>
            </defs>
            <ellipse className="jet-prop-glow" cx="206" cy="62" rx="11" ry="11" style={{ fill: "rgba(var(--av-soft-rgb), 0.35)" }} />
            <g className="jet-prop">
              <rect x="203" y="48" width="6" height="28" rx="3" style={{ fill: "var(--av-prop)" }} />
              <rect x="192" y="59" width="28" height="6" rx="3" style={{ fill: "var(--av-prop)" }} />
              <circle cx="206" cy="62" r="4" fill="#fff" />
            </g>
            <path d="M34 74 L86 58 L126 40 L150 46 L118 64 L156 72 L138 86 L98 80 Z" fill="url(#jetWing)" />
            <path d="M20 62 C34 52,58 47,96 47 L154 47 C175 47,191 53,201 62 C191 71,175 77,154 77 L96 77 C58 77,34 72,20 62 Z" fill="url(#jetBody)" />
            <path d="M96 50 L144 50 C164 50,178 54,186 62 C178 70,164 74,144 74 L96 74 Z" fill="rgba(255,255,255,0.08)" />
            <path d="M44 57 L26 44 L40 44 L66 57 Z" style={{ fill: "var(--av-accent)" }} />
            <path d="M44 67 L26 80 L40 80 L66 67 Z" style={{ fill: "var(--av-accent-dark)" }} />
            <rect x="84" y="55" width="24" height="14" rx="4" fill="#2a0b14" opacity="0.45" />
            <rect x="113" y="56" width="18" height="12" rx="3" fill="#2a0b14" opacity="0.35" />
            <path d="M164 54 L188 62 L164 70 Z" style={{ fill: "var(--av-accent-soft)" }} opacity="0.9" />
          </svg>
        </div>
        <div className={`crash-burst ${GameState === "GAMEEND" ? "show" : ""}`}>
          <span className="burst-ring" />
          <span className="burst-core" />
          <span className="burst-particle p1" /><span className="burst-particle p2" /><span className="burst-particle p3" /><span className="burst-particle p4" />
        </div>
      </div>
      <div className="sl-stage-hud" aria-hidden="true">
        <span className="sl-stage-mark">✈</span>
        <span className="sl-stage-name">{stageName}</span>
        <span className={`sl-stage-state ${stageStatus.toLowerCase().replace(" ", "-")}`}>
          <i /> {stageStatus}
        </span>
      </div>
      <div className="sl-fair-chip" aria-hidden="true">
        <span className="sl-fair-dot" /> {fairnessLabel}
      </div>
      <div className="crash-live-strip">
        <div className="crash-live-avatars">
          <div className="crash-live-avatar"><img src={avatarSets.current[avatarIdx][0]} alt="" /></div>
          <div className="crash-live-avatar"><img src={avatarSets.current[avatarIdx][1]} alt="" /></div>
          <div className="crash-live-avatar"><img src={livePlayers > 4000 ? avatarSets.current[avatarIdx][2] : livePlayers > 2500 ? "/avatars/av-13.png" : "/avatars/av-14.png"} alt="" /></div>
        </div>
        <div className="crash-live-count">{livePlayers.toLocaleString()}</div>
      </div>
      <div className="crash-text-container">
        {GameState === "PLAYING" ? (
          <div className="crashtext">
            <div>
              {target.toFixed(2)}{" "}
              <span className="font-[900]">x</span>
            </div>
          </div>
        ) : GameState === "GAMEEND" ? (
          <div className="crashtext red" role="status" aria-live="polite" aria-atomic="true">
            <div className="flew-away">FLEW AWAY!</div>
            <div>
              {Number(currentNum).toFixed(2)}{" "}
              <span className="font-[900]">x</span>
            </div>
          </div>
        ) : (
          <div className="crash-badge-layer">
            <img
              src="/assets/spribe-official-game.png"
              alt="SPRIBE Official Game"
              className="crash-badge-img"
            />
            <div className="crash-badge-content">
              <div className="crash-badge-waiting" role="status" aria-live="polite">
                <div className="waiting-sub">Next round starts soon</div>
                <div className="waiting-dots">
                  <span></span>
                  <span></span>
                  <span></span>
                </div>
                <div className="waiting-bar-wrapper">
                  <div className="waiting-bar" style={{ width: `${(4000 - waiting) * 100 / 4000}%` }}></div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
