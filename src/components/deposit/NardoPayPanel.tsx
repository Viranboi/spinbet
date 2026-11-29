import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  CreditCard,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  XCircle,
} from "lucide-react";
import { toast } from "react-toastify";
import { useAuth } from "../../auth/AuthContext";
import { auth } from "../../firebase";
import { credit } from "../../p2p/wallet";
import { startVisiblePolling } from "../../p2p/hooks";
import "./MomoRequestPanel.scss";
import "./NardoPayPanel.scss";

const RWF_PER_USD = 1400;
const MIN_RWF = 6500;
const PRESETS = [6500, 10000, 25000, 50000, 100000, 200000];
const PENDING_KEY = "spinbet_nardo_request";
const CREDITED_KEY = "spinbet_nardo_credited_";
const VERSION_KEY = "spinbet_nardo_version";
const VERSION = "method-choice-1";

type RequestStatus = "waiting" | "completed" | "failed" | "cancelled" | "expired";
type PaymentMethod = "mobile_money" | "card";

interface NardoConfig {
  enabled: boolean;
  currency: string;
  ratePerUsd: number;
  minRwf: number;
  windowMs: number;
  mobileFeeRate?: number;
  cardFeeRate?: number;
}

interface NardoRequest {
  id: string;
  depositId: string;
  uid: string;
  userId: string;
  userName: string;
  email: string;
  amountRwf: number;
  amountUsd: number;
  amountNardo: number;
  checkoutTotalRwf?: number;
  checkoutFeeRate?: number;
  paymentMethod?: PaymentMethod;
  currency: string;
  status: RequestStatus;
  paymentUrl: string;
  transactionId?: string;
  reference?: string;
  payerEmail?: string;
  credited?: boolean;
  createdAt: number;
  expiresAt: number;
}

async function api(action: string, payload: Record<string, unknown> = {}) {
  const token = await auth.currentUser?.getIdToken();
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

function statusCopy(status: RequestStatus, credited: boolean) {
  if (status === "completed" && credited) {
    return { title: "Deposit approved", text: "MoMo payment confirmed. Your balance is credited.", icon: <CheckCircle2 size={22} /> };
  }
  if (status === "completed") {
    return { title: "Confirming payment", text: "Payment confirmed. Adding it to your balance now.", icon: <RefreshCw size={22} /> };
  }
  if (status === "failed") {
    return { title: "Payment failed", text: "Payment was not confirmed. Nothing was credited.", icon: <XCircle size={22} /> };
  }
  if (status === "cancelled") {
    return { title: "Request cancelled", text: "Tracking stopped. Do not pay this request.", icon: <XCircle size={22} /> };
  }
  if (status === "expired") {
    return { title: "Time is up", text: "This payment link has expired. Start a new deposit.", icon: <Clock3 size={22} /> };
  }
  return { title: "Complete MoMo payment", text: "Pay on the payment page. Your balance updates here automatically.", icon: <ShieldCheck size={22} /> };
}

export default function NardoPayPanel() {
  const { user } = useAuth();
  const [amount, setAmount] = useState("10000");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("mobile_money");
  const [requestId, setRequestId] = useState("");
  const [request, setRequest] = useState<NardoRequest | null>(null);
  const [config, setConfig] = useState<NardoConfig>({
    enabled: false,
    currency: "",
    ratePerUsd: 0,
    minRwf: MIN_RWF,
    windowMs: 0,
  });
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const creditingRef = useRef(false);
  const autoResetRef = useRef(false);

  const clearPending = useCallback(() => {
    try { localStorage.removeItem(PENDING_KEY); } catch {}
  }, []);

  useEffect(() => {
    try {
      if (localStorage.getItem(VERSION_KEY) === VERSION) return;
      localStorage.removeItem(PENDING_KEY);
      for (let index = localStorage.length - 1; index >= 0; index -= 1) {
        const key = localStorage.key(index);
        if (key && key.startsWith(CREDITED_KEY)) localStorage.removeItem(key);
      }
      localStorage.setItem(VERSION_KEY, VERSION);
    } catch {}
  }, []);

  useEffect(() => {
    let alive = true;
    api("nardoConfig")
      .then((result) => { if (alive) setConfig(result.config as NardoConfig); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(PENDING_KEY) || new URLSearchParams(window.location.search).get("nardo") || "";
      if (saved) setRequestId(saved);
    } catch {}
  }, []);

  const maybeCredit = useCallback(async (item: NardoRequest) => {
    if (!user || item.uid !== user.uid) return;
    if (item.status !== "completed" || item.credited || creditingRef.current) return;
    const ref = item.transactionId || item.reference || item.depositId;
    let alreadyCredited = false;
    try { alreadyCredited = localStorage.getItem(`${CREDITED_KEY}${ref}`) === "1"; } catch {}
    if (alreadyCredited) return;
    creditingRef.current = true;
    try {
      const amountUsd = Number(item.amountUsd || 0);
      credit(user.uid, amountUsd, "nardo_deposit", `nardo-${ref}`, "MoMo payment deposit confirmed");
      try { localStorage.setItem(`${CREDITED_KEY}${ref}`, "1"); } catch {}
      await api("nardoCreditDone");
      setRequest((prev) => (prev ? { ...prev, credited: true } : prev));
      toast.success(`Deposit confirmed — $${amountUsd.toFixed(2)} added to your balance.`);
    } catch (error: any) {
      toast.error(error?.message || "Payment confirmed, but the credit could not be finalized.");
    } finally {
      creditingRef.current = false;
    }
  }, [user]);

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
        const result = await api("nardoGet");
        const item = result.item as NardoRequest | null;
        if (alive) {
          setRequest(item);
          if (item) await maybeCredit(item);
        }
      } catch (error: any) {
        if (alive && /not found/i.test(error?.message || "")) {
          clearPending();
          setRequestId("");
          setRequest(null);
        }
      } finally {
        inFlight = false;
      }
    };
    const stop = startVisiblePolling(() => void tick(), 10000);
    return () => { alive = false; stop(); };
  }, [requestId, clearPending, maybeCredit]);

  useEffect(() => {
    if (!requestId) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [requestId]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    toast.dismiss();
    if (!user) {
      toast.error("Log in before requesting a deposit.");
      return;
    }
    if (!config.enabled) {
      toast.error("MoMo payment is not set up yet. Use manual MTN MoMo for now.");
      return;
    }
    const amountRwf = Math.round(Number(amount));
    if (!Number.isFinite(amountRwf) || amountRwf < MIN_RWF) {
      toast.error(`Minimum deposit is ${MIN_RWF.toLocaleString()} RWF.`);
      return;
    }
    const clientId = `np-${paymentMethod}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setBusy(true);
    try {
      const result = await api("nardoCreate", { amountRwf, clientId, paymentMethod });
      const item = result.item as NardoRequest;
      try { localStorage.setItem(PENDING_KEY, item.depositId); } catch {}
      setRequestId(item.depositId);
      setRequest(item);
      toast.info("MoMo payment page is opening.");
      window.setTimeout(() => { window.location.href = item.paymentUrl; }, 350);
    } catch (error: any) {
      toast.error(`Could not start payment (${error?.status || 0}): ${error?.message || "unknown error"}`);
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!request) return;
    try {
      await api("nardoCancel");
      clearPending();
      setRequestId("");
      setRequest(null);
      toast.info("MoMo payment request cancelled. Do not pay it.");
    } catch (error: any) {
      toast.error(error?.message || "Could not cancel this request.");
    }
  };

  const reset = useCallback(() => {
    clearPending();
    setRequestId("");
    setRequest(null);
    setAmount("10000");
  }, [clearPending]);

  const expired = !!request && request.status === "waiting" && now >= request.expiresAt;
  const status: RequestStatus = expired ? "expired" : request?.status || "waiting";
  const credited = !!request?.credited;
  const heroStatus = status === "completed" ? "approved" : status === "failed" ? "rejected" : status;
  const copy = statusCopy(status, credited);
  const amountValue = Number(amount) || 0;
  const payAmount = amountValue.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  const feeRate = paymentMethod === "card" ? config.cardFeeRate || 0.17 : config.mobileFeeRate || 0.155;
  const feePercent = `${Math.round(feeRate * 1000) / 10}%`;
  const methodLabel = paymentMethod === "card" ? "Card" : "MTN Mobile Money";
  const terminal = status === "completed" ? credited : ["failed", "cancelled", "expired"].includes(status);

  useEffect(() => {
    if (!terminal) {
      autoResetRef.current = false;
      return;
    }
    if (autoResetRef.current) return;
    autoResetRef.current = true;
    const timer = window.setTimeout(() => {
      reset();
      toast.info("Ready for a new deposit");
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [terminal, reset]);

  return (
    <div className="mr-shell np-shell">
      <div className="mr-orbit mr-orbit-one" />
      <div className="mr-orbit mr-orbit-two" />

      <div className="mr-header">
        <div className="mr-header-icon np-header-icon"><ExternalLink size={23} strokeWidth={2.2} /></div>
        <div className="mr-header-text">
          <h2>MoMo payment</h2>
          <p>Pay securely, then your SpinBet balance updates here automatically.</p>
        </div>
        <span className="mr-online"><i /> Auto-credit</span>
      </div>

      {!request || !requestId ? (
        <form className="mr-form" onSubmit={submit}>
          {!config.enabled && (
            <div className="np-notice">MoMo payment is not active yet. Manual MTN MoMo still works.</div>
          )}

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

          <div className="mr-label"><span>02</span> Choose payment method</div>
          <div className="np-method-choice">
            <button
              type="button"
              className={paymentMethod === "mobile_money" ? "on" : ""}
              onClick={() => setPaymentMethod("mobile_money")}
            >
              <Smartphone size={18} />
              <span><b>MTN MoMo</b><small>{Math.round((config.mobileFeeRate || 0.155) * 1000) / 10}% fee included</small></span>
            </button>
            <button
              type="button"
              className={paymentMethod === "card" ? "on" : ""}
              onClick={() => setPaymentMethod("card")}
            >
              <CreditCard size={18} />
              <span><b>Card</b><small>{Math.round((config.cardFeeRate || 0.17) * 1000) / 10}% fee included</small></span>
            </button>
          </div>

          {config.enabled && (
            <div className="np-pay-amount">
              You will pay exactly <b>{payAmount} {config.currency}</b> if you select <b>{methodLabel}</b> ({feePercent} fee) on the payment page.
            </div>
          )}

          <div className="mr-label"><span>03</span> Payment page</div>
          <div className="np-method">
            <span className="np-method-icon">MM</span>
            <span><b>MoMo payment checkout</b><small>{methodLabel} payment · secure hosted page</small></span>
            <span className="np-secure"><ShieldCheck size={16} /> Secure</span>
          </div>

          <button className="mr-submit np-submit" type="submit" disabled={busy || !config.enabled}>
            {busy ? <Loader2 className="mr-spin" size={19} /> : <ExternalLink size={19} />}
            {busy ? "Opening payment page…" : "Continue to MoMo payment"}
            {!busy && <ArrowRight size={18} />}
          </button>

          <div className="mr-perks">
            <div><ShieldCheck size={17} /><span>Webhook confirmed</span></div>
            <div><Clock3 size={17} /><span>24-hour link</span></div>
            <div><CheckCircle2 size={17} /><span>Auto credit</span></div>
          </div>
          <div className="mr-warning"><ShieldCheck size={16} /><span>Open only the payment page started here. Do not pay a link sent by someone else.</span></div>
        </form>
      ) : (
        <div className="mr-tracking">
          <div className={`mr-hero mr-${heroStatus}`}>
            <div className="mr-ring" style={{ "--mr-progress": `${status === "completed" ? 100 : Math.max(0, Math.min(100, ((now - request.createdAt) / Math.max(1, request.expiresAt - request.createdAt)) * 100))}%` } as React.CSSProperties}>
              <div className="mr-ring-center">
                <b>{status === "completed" ? "100%" : `${Math.ceil(Math.max(0, request.expiresAt - now) / 60000)}m`}</b>
                <small>{status === "completed" ? "PAID" : "TIME LEFT"}</small>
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

          <div className="mr-progress"><div className={`mr-progress-fill mr-${heroStatus}`} style={{ width: `${status === "completed" ? 100 : Math.max(0, Math.min(100, ((now - request.createdAt) / Math.max(1, request.expiresAt - request.createdAt)) * 100))}%` }} /></div>

          <div className="mr-grid">
            <div className="mr-card">
              <div className="mr-card-title">Deposit details</div>
              <div className="mr-row"><span>Payment page</span><b>{request.paymentUrl ? "MoMo payment" : "—"}</b></div>
              <div className="mr-row"><span>Method</span><b>{request.paymentMethod === "card" ? "Card" : "MTN MoMo"}</b></div>
              <div className="mr-row"><span>Amount due</span><b>{(request.checkoutTotalRwf || request.amountRwf || request.amountNardo).toLocaleString()} {request.currency}</b></div>
              <div className="mr-row"><span>Credit value</span><b>${request.amountUsd.toFixed(2)}</b></div>
              <div className="mr-row"><span>Reference</span><code>{request.depositId}</code></div>
            </div>

            <div className="mr-card">
              <div className="mr-card-title">Steps</div>
              <div className="mr-steps">
                <div className="mr-step done"><span className="mr-step-dot"><CheckCircle2 size={16} /></span><span><b>Request created</b><small>Open the payment page</small></span></div>
                <div className={`mr-step ${status === "waiting" ? "current" : "done"}`}><span className="mr-step-dot">{status === "waiting" ? 2 : <CheckCircle2 size={16} />}</span><span><b>Confirm payment</b><small>{request.payerEmail || "MTN MoMo payment and code"}</small></span></div>
                <div className={`mr-step ${status === "completed" && credited ? "done" : ""}`}><span className="mr-step-dot">{status === "completed" && credited ? <CheckCircle2 size={16} /> : 3}</span><span><b>Balance credited</b><small>Happens here automatically</small></span></div>
              </div>
            </div>
          </div>

          {request.paymentUrl && status === "waiting" && (
            <div className="np-open">
              <ExternalLink size={18} />
              <span>Payment page didn’t open?</span>
              <a href={request.paymentUrl} target="_blank" rel="noreferrer">Open payment page <ArrowRight size={15} /></a>
            </div>
          )}

          {status === "completed" && credited && (
            <div className="mr-result mr-success">
              <CheckCircle2 size={19} />
              <span>Payment confirmed. <b>${request.amountUsd.toFixed(2)}</b> is now in your balance.</span>
            </div>
          )}
          {(status === "failed" || status === "cancelled" || status === "expired") && (
            <div className="mr-result mr-failed">
              <XCircle size={19} />
              <span>{copy.text} Nothing was credited.</span>
            </div>
          )}

          <div className="mr-actions">
            {status === "waiting" && (
              <button className="mr-cancel" type="button" onClick={cancel}>Stop tracking</button>
            )}
            {terminal && (
              <button className="mr-new" type="button" onClick={reset}>Make a new deposit <ArrowRight size={16} /></button>
            )}
            <span className="mr-live-note"><span /> Live updates on this page</span>
          </div>
        </div>
      )}
    </div>
  );
}
