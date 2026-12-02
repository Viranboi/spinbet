import React, { useEffect, useRef, useState } from "react";
/* eslint-disable react-hooks/exhaustive-deps */
import { Headphones, MessageCircle, Send, ShieldCheck, X } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { db } from "../firebase";
import "./SupportChat.scss";
import { doc, getDoc } from "firebase/firestore";
import {
  getThread,
  markRead,
  sendMessage,
  startUserSync,
  subscribeThreads,
  totalUnreadForUser,
} from "../p2p/support";

export const OPEN_SUPPORT_EVENT = "open-support";

export function openSupportChat() {
  window.dispatchEvent(new CustomEvent(OPEN_SUPPORT_EVENT));
}

const QUICK = ["Deposit help", "Withdraw status", "My bonus", "Account issue"];

export default function SupportChat() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [banned, setBanned] = useState(false);
  const [unread, setUnread] = useState(0);
  const [, force] = useState(0);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_SUPPORT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SUPPORT_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!user?.uid) { setBanned(false); return; }
    let alive = true;
    const check = async () => {
      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        if (alive) setBanned(!!snap.exists() && snap.data()?.suspended === true);
      } catch {
        if (alive) setBanned(false);
      }
    };
    check();
    const iv = setInterval(check, 5000);
    return () => { alive = false; clearInterval(iv); };
  }, [user?.uid]);

  useEffect(() => {
    if (!user) return;
    setUnread(totalUnreadForUser(user.uid));
    force((n) => n + 1);
    const stopLive = startUserSync(user.uid);
    const stopLocal = subscribeThreads(() => {
      if (!user) return;
      setUnread(totalUnreadForUser(user.uid));
      force((n) => n + 1);
    });
    return () => {
      stopLocal();
      stopLive();
    };
  }, [user?.uid]);

  useEffect(() => {
    if (open && user) {
      markRead(user.uid, "user");
      setUnread(0);
    }
  }, [open, user?.uid]);

  useEffect(() => {
    if (open && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [open, unread]);

  function send(text?: string) {
    const msg = (text ?? draft).trim();
    if (!user || !msg || sending) return;
    setSending(true);
    try {
      sendMessage(user.uid, user.displayName || "Player", user.email, "user", msg);
    } finally {
      setDraft("");
      setSending(false);
      setTimeout(() => {
        if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
      }, 40);
    }
  }

  if (!user || banned) return null;

  const thread = getThread(user.uid);
  const messages = thread?.messages || [];

  return (
    <>
      <button
        className={`support-fab ${open ? "hidden" : ""}`}
        onClick={() => setOpen(true)}
        aria-label="Chat with Support"
      >
        <span className="fab-ring" />
        <span className="fab-ico"><MessageCircle size={24} strokeWidth={2.4} /></span>
        <span className="fab-dot" />
        {unread > 0 && <span className="fab-badge">{unread > 99 ? "99+" : unread}</span>}
      </button>

      {open && (
        <div className="support-panel">
          <div className="sp-head">
            <span className="sp-avatar"><Headphones size={20} strokeWidth={2.2} /></span>
            <div className="sp-title">
              <b>Bet365 Support</b>
              <span className="sp-status">
                <i className="pulse-dot" /> Online — replies in minutes
              </span>
            </div>
            <button className="sp-close" onClick={() => setOpen(false)} aria-label="Close chat">
              <X size={17} strokeWidth={2.4} />
            </button>
          </div>

          <div className="sp-body" ref={bodyRef}>
            <div className="sp-day"><ShieldCheck size={13} /> Private chat with bet365 Support</div>
            {messages.length === 0 ? (
              <div className="sp-empty">
                <span className="sp-empty-ico"><Headphones size={30} strokeWidth={1.8} /></span>
                <p>
                  Hi <b>{user.displayName || "there"}</b>! How can we help?
                </p>
                <p className="hint">Deposits, withdrawals, bonuses or your account.</p>
                <div className="sp-quick">
                  {QUICK.map((q) => (
                    <button key={q} onClick={() => send(q)}>
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((m) => (
                  <div key={m.id} className={`sp-msg ${m.from}`}>
                    <span className="sp-who">{m.from === "admin" ? "Support" : "You"}</span>
                    <div className="bubble">{m.text}</div>
                    <span className="ts">
                      {new Date(m.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                ))}
                {messages.length <= 3 && (
                  <div className="sp-quick">
                    {QUICK.map((q) => (
                      <button key={q} onClick={() => send(q)}>
                        {q}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="sp-input">
            <input
              placeholder="Message Support…"
              value={draft}
              maxLength={2000}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()}
            />
            <button onClick={() => send()} disabled={!draft.trim() || sending} aria-label="Send">
              <Send size={18} strokeWidth={2.2} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
