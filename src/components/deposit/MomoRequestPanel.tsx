import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock3,
  KeyRound,
  Loader2,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  XCircle,
} from "lucide-react";
import { toast } from "react-toastify";
import { useAuth } from "../../auth/AuthContext";
import { auth } from "../../firebase";
import { startVisiblePolling } from "../../p2p/hooks";
import "./MomoRequestPanel.scss";

const RWF_PER_USD = 1400;
const MIN_RWF = 6500;
const WINDOW_MS = 15 * 60 * 1000;
const PRESETS = [6500, 10000, 25000, 50000, 100000, 200000];
const PENDING_KEY = "spinbet_momo_request";
const OUTBOX_KEY = "spinbet_momo_outbox";

type RequestStatus = "waiting" | "approved" | "rejected" | "cancelled" | "expired";

interface DepositRequest {
  id: string;
  uid: string;
  userId: string;
  userName: string;
  email: string;
  phone: string;
  amountRwf: number;
  amountUsd: number;
  status: RequestStatus;
  paidDeclared: boolean;
  paidDeclaredAt?: number;
  createdAt: number;
  expiresAt: number;
  codeRequired: boolean;
  codeVerified: boolean;
  code?: string;
}

async function api(action: string, payload: Record<string, unknown> = {}) {
  let token = "";
  if (auth.currentUser) {
    try {
      token = await auth.currentUser.getIdToken(true);
    } catch {
      try { await auth.signOut(); } catch {}
      const error = new Error("Your session expired. Please log in again.") as Error & { status?: number };
      error.status = 401;
      throw error;
    }
  }
  const response = await fetch("/api/payment-store", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token || ""}` },
    body: JSON.stringify({ action, ...payload }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || "Request failed") as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return body;
}

function statusCopy(status: RequestStatus) {
  switch (status) {
    case "approved":
      return { title: "Deposit approved", text: "Your balance has been credited. You can close this page now.", icon: <CheckCircle2 size={22} /> };
    case "rejected":
      return { title: "Request rejected", text: "The support did not confirm a payment. No money was added to your balance.", icon: <XCircle size={22} /> };
    case "cancelled":
      return { title: "Request cancelled", text: "You cancelled this deposit request. Nothing was charged.", icon: <XCircle size={22} /> };
    case "expired":
      return { title: "Time is up", text: "The 15-minute window ended. Start a new request if you still want to deposit.", icon: <Clock3 size={22} /> };
    default:
      return { title: "Waiting for your payment", text: "Approve the MoMo prompt on your phone, then wait for support confirmation.", icon: <BellRing size={22} /> };
  }
}

export default function MomoRequestPanel() {
  const { user } = useAuth();
  const [amount, setAmount] = useState("10000");
  const [phone, setPhone] = useState("");
  const [requestId, setRequestId] = useState("");
  const [request, setRequest] = useState<DepositRequest | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const [paidBusy, setPaidBusy] = useState(false);
  const autoResetRef = useRef(false);

  const clearPending = useCallback(() => {
    try {
      localStorage.removeItem(PENDING_KEY);
      localStorage.removeItem(OUTBOX_KEY);
    } catch {}
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(PENDING_KEY);
      if (saved) setRequestId(saved);
    } catch {}
  }, []);

  useEffect(() => {
    if (requestId) return;
    let active = true;
    const retry = async () => {
      let raw = "";
      try { raw = localStorage.getItem(OUTBOX_KEY) || ""; } catch { return; }
      if (!raw) return;
      try {
        const result = await api("depositCreate", JSON.parse(raw));
        const item = result.item as DepositRequest;
        try {
          localStorage.removeItem(OUTBOX_KEY);
          localStorage.setItem(PENDING_KEY, item.uid);
        } catch {}
        if (active) {
          setRequestId(item.uid);
          setRequest(item);
          setNow(Date.now());
          toast.success("Deposit request sent.");
        }
      } catch (error: any) {
        if (error?.status === 401) {
          try { localStorage.removeItem(OUTBOX_KEY); } catch {}
          try { await auth.signOut(); } catch {}
        } else if (error?.status && error.status >= 400 && error.status < 500) {
          try { localStorage.removeItem(OUTBOX_KEY); } catch {}
        }
      }
    };
    const stop = startVisiblePolling(() => void retry(), 20000);
    return () => { active = false; stop(); };
  }, [requestId]);

  useEffect(() => {
    if (!requestId) {
      setRequest(null);
      return;
    }
    let alive = true;
    let inFlight = false;
    const tick = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const result = await api("depositGet", { id: requestId });
        if (alive) setRequest(result.item as DepositRequest);
      } catch (error: any) {
        if (alive && /not found/i.test(error?.message || "")) {
          clearPending();
          setRequestId("");
          setRequest(null);
          toast.error("This deposit request no longer exists. Please start again.");
        }
      } finally {
        inFlight = false;
      }
    };
    const stop = startVisiblePolling(() => void tick(), 10000);
    return () => { alive = false; stop(); };
  }, [requestId, clearPending]);

  useEffect(() => {
    if (!requestId) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [requestId]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) {
      toast.error("Log in before requesting a deposit.");
      return;
    }
    const amountRwf = Math.round(Number(amount));
    if (!Number.isFinite(amountRwf) || amountRwf < MIN_RWF) {
      toast.error(`Minimum deposit is ${MIN_RWF.toLocaleString()} RWF.`);
      return;
    }
    const digits = phone.replace(/\D/g, "");
    const normalized = digits.startsWith("250") && digits.length === 12
      ? digits.slice(3)
      : digits.startsWith("0") && digits.length === 10
        ? digits.slice(1)
        : digits;
    if (!/^7[0-9]{8}$/.test(normalized)) {
      toast.error("Enter a valid MTN MoMo number starting with 7, for example 78 123 4567.");
      return;
    }

    const clientId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setBusy(true);
    try {
      const result = await api("depositCreate", { amountRwf, phone: normalized, clientId });
      const item = result.item as DepositRequest;
      try { localStorage.setItem(PENDING_KEY, item.uid); } catch {}
      setRequestId(item.uid);
      setRequest(item);
      setNow(Date.now());
      toast.info("Deposit request sent. Watch the support panel for confirmation.");
    } catch (error: any) {
      if (error?.status === 401) {
        try { localStorage.removeItem(OUTBOX_KEY); } catch {}
        try { await auth.signOut(); } catch {}
        toast.error("Your session expired. Please log in again.");
      } else if (!error?.status || error.status >= 500) {
        try { localStorage.setItem(OUTBOX_KEY, JSON.stringify({ amountRwf, phone: normalized, clientId })); } catch {}
        toast.warn("Saved on this device. It will retry automatically.");
      } else {
        toast.error(`Could not start deposit: ${error?.message || "unknown error"}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!request) return;
    try {
      await api("depositCancel", { id: request.id });
      clearPending();
      setRequestId("");
      setRequest(null);
      toast.info("Deposit request cancelled.");
    } catch (error: any) {
      toast.error(error?.message || "Could not cancel this request.");
    }
  };

  const markPaid = async () => {
    if (!request) return;
    setPaidBusy(true);
    try {
      const result = await api("depositMarkPaid", { id: request.id });
      setRequest(result.item as DepositRequest);
      toast.success("Payment marked as done. Support will confirm it shortly.");
    } catch (error: any) {
      toast.error(error?.message || "Could not mark payment as done.");
    } finally {
      setPaidBusy(false);
    }
  };

  const reset = useCallback(() => {
    clearPending();
    setRequestId("");
    setRequest(null);
    setCode("");
    setAmount("10000");
    setPhone("");
  }, [clearPending]);

  const verifyCode = async () => {
    if (!request) return;
    setCodeBusy(true);
    try {
      await api("depositVerifyCode", { id: request.id, code });
      toast.success("Code accepted. Waiting for support approval.");
    } catch (error: any) {
      toast.error(error?.message || "Could not verify the code.");
    } finally {
      setCodeBusy(false);
    }
  };

  const expired = !!request && request.status === "waiting" && now >= request.expiresAt;
  const status: RequestStatus = expired ? "expired" : request?.status || "waiting";
  const copy = statusCopy(status);

  useEffect(() => {
    if (status === "waiting") {
      autoResetRef.current = false;
      return;
    }
    if (autoResetRef.current) return;
    autoResetRef.current = true;
    const timer = window.setTimeout(() => {
      reset();
      toast.info("Ready for a new deposit");
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [status, reset]);
  const remaining = request ? Math.max(0, request.expiresAt - now) : WINDOW_MS;
  const seconds = Math.ceil(remaining / 1000);
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const progress = request ? Math.max(0, Math.min(100, (remaining / Math.max(1, request.expiresAt - request.createdAt)) * 100)) : 100;
  const amountValue = Number(amount) || 0;
  const steps = [
    { label: "Request received", detail: "Visible in the support panel", done: true },
    { label: "Approve MoMo prompt", detail: `On ${request?.phone || "your phone"}`, done: status !== "waiting" },
    ...(request?.codeRequired ? [{ label: "Enter WhatsApp code", detail: "Sent by the support", done: !!request.codeVerified }] : []),
    { label: "Balance credited", detail: "Happens here automatically", done: status === "approved" },
  ];

  return (
    <div className="mr-shell">
      <div className="mr-orbit mr-orbit-one" />
      <div className="mr-orbit mr-orbit-two" />

      <div className="mr-header">
        <div className="mr-header-icon"><Smartphone size={23} strokeWidth={2.2} /></div>
        <div className="mr-header-text">
          <h2>MTN MoMo deposit</h2>
          <p>Request a prompt, approve it on your phone, get credited here.</p>
        </div>
        <span className="mr-online"><i /> Support online</span>
      </div>

      {!request || !requestId ? (
        <form className="mr-form" onSubmit={submit}>
          <div className="mr-label"><span>01</span> Choose an amount</div>
          <div className="mr-amount">
            <span className="mr-currency">RWF</span>
            <input
              inputMode="numeric"
              type="number"
              min={MIN_RWF}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="10,000"
            />
            <span className="mr-usd">≈ ${(amountValue / RWF_PER_USD).toFixed(2)}</span>
          </div>
          <div className="mr-presets">
            {PRESETS.map((preset) => (
              <button
                type="button"
                key={preset}
                className={amountValue === preset ? "on" : ""}
                onClick={() => setAmount(String(preset))}
              >
                {preset >= 1000 ? `${preset / 1000}k` : preset}
              </button>
            ))}
          </div>

          <div className="mr-label"><span>02</span> MoMo number</div>
          <div className="mr-phone">
            <span className="mr-code-prefix">🇷🇼 +250</span>
            <input
              inputMode="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="78 123 4567"
            />
          </div>
          <p className="mr-note">The payment prompt arrives on this number. Use a line you can access for the next 15 minutes.</p>

          <button className="mr-submit" type="submit" disabled={busy}>
            {busy ? <Loader2 className="mr-spin" size={19} /> : <BellRing size={19} />}
            {busy ? "Sending request…" : "Request MoMo prompt"}
            {!busy && <ArrowRight size={18} />}
          </button>

          <div className="mr-perks">
            <div><ShieldCheck size={17} /><span>Support-approved</span></div>
            <div><Clock3 size={17} /><span>15-minute window</span></div>
            <div><LockKeyhole size={17} /><span>No third-party wallet</span></div>
          </div>
          <div className="mr-warning"><AlertTriangle size={16} /><span>Do not close the page after requesting — approval appears here.</span></div>
        </form>
      ) : (
        <div className="mr-tracking">
          <div className={`mr-hero mr-${status}`}>
            <div className="mr-ring" style={{ "--mr-progress": `${progress}%` } as React.CSSProperties}>
              <div className="mr-ring-center">
                <b>{clock}</b>
                <small>{expired ? "EXPIRED" : "TIME LEFT"}</small>
              </div>
            </div>
            <div className="mr-hero-copy">
              <span className="mr-pill">{status === "waiting" ? "IN PROGRESS" : status.toUpperCase()}</span>
              <h3>{copy.title}</h3>
              <p>{copy.text}</p>
              <div className="mr-hero-amount">
                <span>{request.amountRwf.toLocaleString()} RWF</span>
                <b>${request.amountUsd.toFixed(2)}</b>
              </div>
            </div>
            <div className="mr-hero-icon">{copy.icon}</div>
          </div>

          <div className="mr-progress"><div className={`mr-progress-fill mr-${status}`} style={{ width: `${status === "approved" ? 100 : progress}%` }} /></div>

          <div className="mr-grid">
            <div className="mr-card">
              <div className="mr-card-title">Deposit details</div>
              <div className="mr-row"><span>MTN MoMo number</span><b>{request.phone}</b></div>
              <div className="mr-row"><span>Amount</span><b>{request.amountRwf.toLocaleString()} RWF</b></div>
              <div className="mr-row"><span>Credit value</span><b>${request.amountUsd.toFixed(2)}</b></div>
              <div className="mr-row"><span>Reference</span><code>{request.id.slice(0, 18)}…</code></div>
            </div>

            <div className="mr-card">
              <div className="mr-card-title">Steps</div>
              <div className="mr-steps">
                {steps.map((step, index) => (
                  <div className={`mr-step${step.done ? " done" : index === 1 && status === "waiting" ? " current" : ""}`} key={step.label}>
                    <span className="mr-step-dot">{step.done ? <CheckCircle2 size={16} /> : index + 1}</span>
                    <span><b>{step.label}</b><small>{step.detail}</small></span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {request.codeRequired && !request.codeVerified && status === "waiting" && (
            <div className="mr-codebox">
              <div className="mr-code-title"><KeyRound size={17} /> WhatsApp verification</div>
              <p>Enter the 6-digit code the support sent to your WhatsApp number.</p>
              <div className="mr-code-row">
                <input
                  inputMode="numeric"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                />
                <button type="button" onClick={verifyCode} disabled={codeBusy || code.length !== 6}>
                  {codeBusy ? <Loader2 className="mr-spin" size={16} /> : <RefreshCw size={16} />}
                  Verify code
                </button>
              </div>
            </div>
          )}

          {request.paidDeclared && status === "waiting" && (
            <div className="mr-result mr-paid">
              <CheckCircle2 size={19} />
              <span>You marked payment as done. Support is checking it now.</span>
            </div>
          )}

          {status === "approved" && (
            <div className="mr-result mr-success">
              <CheckCircle2 size={19} />
              <span>Payment confirmed. <b>${request.amountUsd.toFixed(2)}</b> is now in your balance.</span>
            </div>
          )}
          {(status === "rejected" || status === "cancelled" || status === "expired") && (
            <div className="mr-result mr-failed">
              <XCircle size={19} />
              <span>{copy.text} Nothing was credited.</span>
            </div>
          )}

          <div className="mr-actions">
            {status === "waiting" && !request.paidDeclared && (
              <button className="mr-done" type="button" onClick={markPaid} disabled={paidBusy}>
                {paidBusy ? <Loader2 className="mr-spin" size={17} /> : <CheckCircle2 size={17} />}
                Done payment
              </button>
            )}
            {status === "waiting" && (
              <button className="mr-cancel" type="button" onClick={cancel}>Cancel request</button>
            )}
            {status !== "waiting" && (
              <button className="mr-new" type="button" onClick={reset}>Make a new deposit <ArrowRight size={16} /></button>
            )}
            <span className="mr-live-note"><span /> Live updates on this page</span>
          </div>
        </div>
      )}
    </div>
  );
}
