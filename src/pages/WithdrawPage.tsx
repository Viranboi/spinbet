import React, { useMemo, useState } from "react";
import { toast } from "react-toastify";
import { useAuth } from "../auth/AuthContext";
import { startVisiblePolling, useWallet } from "../p2p/hooks";
import { debit } from "../p2p/wallet";
import { auth } from "../firebase";
import { useCurrency } from "../currency";
import "./DepositPage.scss";
import "./WithdrawPage.scss";

export const MIN_WITHDRAW = 100;
const WITHDRAW_PRESETS_USD = [100, 200, 500, 1000];

interface WdReq {
  id: string;
  amount: number;
  phone: string;
  ts: number;
  status: string;
  reason?: string;
}

const WD_KEY = "letsbet_p2p_v1_withdrawals";

function loadReqs(uid: string): WdReq[] {
  try {
    const all = JSON.parse(localStorage.getItem(WD_KEY) || "{}");
    const raw = all[uid] || [];
    return raw.map((r: any) => ({
      id: r.id,
      amount: r.amount,
      phone: r.phone || "",
      ts: r.ts,
      status: r.status || "pending",
    }));
  } catch {
    return [];
  }
}

function saveReq(uid: string, req: WdReq) {
  try {
    const all = JSON.parse(localStorage.getItem(WD_KEY) || "{}");
    all[uid] = [req, ...(all[uid] || []).filter((r: WdReq) => r.id !== req.id)].slice(0, 50);
    localStorage.setItem(WD_KEY, JSON.stringify(all));
  } catch {}
}

export default function WithdrawPage() {
  const { user } = useAuth();
  const { balance, ledger } = useWallet();
  const { currency, disp, usd, fmt, symbol } = useCurrency();
  const [amount, setAmount] = useState<string>(() => String(disp(MIN_WITHDRAW)));
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [reqs, setReqs] = useState<WdReq[]>(() => (user ? loadReqs(user.uid) : []));

  const numAmount = Number(amount);
  const amtUsd = usd(numAmount);
  const withdrawals = useMemo(() => ledger.filter((e) => e.type === "withdraw").slice(0, 20), [ledger]);

  const syncStatus = React.useCallback(async () => {
    if (!user) return;
    try {
      const token = await auth.currentUser?.getIdToken();
      const response = await fetch("/api/payment-store", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token || ""}` },
        body: JSON.stringify({ action: "withdrawGet" }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.item) return;
      const item = result.item;
      const req: WdReq = {
        id: String(item.id || user.uid),
        amount: Number(item.amount || 0),
        phone: String(item.phone || ""),
        ts: Number(item.createdAt || item.ts || Date.now()),
        status: String(item.status || "pending"),
        reason: item.reason ? String(item.reason) : undefined,
      };
      saveReq(user.uid, req);
      setReqs(loadReqs(user.uid));
    } catch {}
  }, [user]);

  React.useEffect(() => {
    if (user) {
      setReqs(loadReqs(user.uid));
      if (!phone) setPhone(user.phone || "");
    } else {
      setReqs([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  React.useEffect(() => startVisiblePolling(() => void syncStatus(), 15000), [syncStatus]);

  // Amounts are typed in the display currency; reset the default when it changes.
  React.useEffect(() => {
    setAmount(String(disp(MIN_WITHDRAW)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currency]);

  async function submitWithdraw() {
    if (!user) return toast.error("Please login to withdraw");
    const ph = phone.trim();
    const digits = ph.replace(/\D/g, "");
    if (!/^0?7[89]\d{7,8}$/.test(digits) && !/^2507[89]\d{7,8}$/.test(digits))
      return toast.error("Enter a valid MTN phone number (e.g. 078XXXXXXX)");
    if (!amtUsd || amtUsd < MIN_WITHDRAW) return toast.error(`Minimum withdraw is ${fmt(MIN_WITHDRAW)}`);
    if (amtUsd > balance) return toast.error("Amount exceeds your balance");
    setBusy(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const response = await fetch("/api/payment-store", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token || ""}` },
        body: JSON.stringify({ action: "withdrawCreate", amountUsd: amtUsd, phone: ph }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not submit withdrawal");
      const id = String(result.item?.id || `wd-${Date.now()}`);
      debit(user.uid, amtUsd, "withdraw", id, `Withdraw ${fmt(amtUsd)} — Phone: ${ph}`);
      const req: WdReq = { id, amount: amtUsd, phone: ph, ts: Date.now(), status: "pending" };
      saveReq(user.uid, req);
      setReqs(loadReqs(user.uid));
      toast.success(`Withdraw of ${fmt(amtUsd)} submitted! MTN ${ph} under review.`);
      setAmount(String(disp(MIN_WITHDRAW)));
      setPhone(user.phone || "");
    } catch (e: any) {
      toast.error(e?.message || "Withdraw failed");
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return (
      <div className="dm-page wd-page">
        <div className="dm-header">
          <button className="dm-back" onClick={() => window.history.back()}>‹</button>
          <span className="dm-title">WITHDRAW</span>
        </div>
        <div className="dm-body">
          <div className="dm-card dm-login-gate">
            <span className="dm-gate-icon">🔒</span>
            <h2>Login Required</h2>
            <p>You need to be logged in to withdraw.</p>
          </div>
        </div>
      </div>
    );
  }

  const blocked = balance < MIN_WITHDRAW;

  return (
    <div className="dm-page wd-page">
      <div className="dm-header">
        <button className="dm-back" onClick={() => window.history.back()}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
        </button>
        <div className="wd-head-copy">
          <span className="dm-title">WITHDRAW</span>
          <span className="wd-head-sub">MTN MoMo payout</span>
        </div>
      </div>

      <div className="dm-body">
        <div className="dm-card">
          <div className="wd-bal">
            <div>
              <span>Available balance</span>
              <small>Ready to withdraw</small>
            </div>
            <b>{fmt(balance)}</b>
          </div>

          {blocked ? (
            <div className="wd-blocked">
              <span className="wd-lock">🔒</span>
              <h3>Minimum {fmt(MIN_WITHDRAW)} Required</h3>
              <p>You need at least <b>{fmt(MIN_WITHDRAW)}</b> to withdraw — you currently hold <b>{fmt(balance)}</b>. Keep playing SkyLift or Mines (min {fmt(usd(1000))}) to grow your balance.</p>
            </div>
          ) : (
            <>
              <div className="cd-step">
                <span className="cd-num">1</span>
                <div className="cd-step-body">
                  <h3>Enter amount (min {fmt(MIN_WITHDRAW)})</h3>
                  <div className="cd-custom">
                    <span>{symbol}</span>
                    <input type="number" min={disp(MIN_WITHDRAW)} value={amount} onChange={(e) => setAmount(e.target.value)} />
                  </div>
                  <div className="cd-presets" style={{ marginTop: 10 }}>
                    {WITHDRAW_PRESETS_USD.map((presetUsd) => (
                      <button key={presetUsd} className={`cd-chip ${Math.abs(amtUsd - presetUsd) < 1 ? "on" : ""}`} onClick={() => setAmount(String(disp(presetUsd)))}>{fmt(presetUsd)}</button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="cd-step">
                <span className="cd-num">2</span>
                <div className="cd-step-body">
                  <h3>Enter MTN phone number</h3>
                  <p className="cd-note">Funds will be sent to this MTN number after review.</p>
                  <label className="wd-phone-field">
                    <span className="wd-phone-badge">MTN</span>
                    <input
                      className="opm-search wd-phone-input"
                      placeholder="e.g. 078XXXXXXX"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </label>
                </div>
              </div>

              <div className="wd-review-note">
                <span>Review time</span>
                <b>Usually reviewed by support</b>
              </div>

              <button className="dm-deposit-btn" onClick={submitWithdraw} disabled={busy || !amtUsd || amtUsd < MIN_WITHDRAW || phone.trim().length < 9}>
                {busy ? "PROCESSING…" : `WITHDRAW ${fmt(amtUsd)}`}
              </button>
            </>
          )}

          {reqs.length > 0 && (
            <div className="wd-history">
              <h4>Recent requests</h4>
              {reqs.map((r) => (
                <div key={r.id} className="wd-row">
                  <span>{fmt(r.amount)} → {r.phone}</span>
                  <span className="wd-status">{r.status}{r.reason ? ` — ${r.reason}` : ""}</span>
                </div>
              ))}
            </div>
          )}
          {withdrawals.length > 0 && reqs.length === 0 && (
            <div className="wd-history">
              <h4>Recent withdrawals</h4>
              {withdrawals.map((w) => (
                <div key={w.id} className="wd-row">
                  <span>-{fmt(Math.abs(w.amount))} — {w.note}</span>
                  <span className="wd-status">{new Date(w.ts).toLocaleDateString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
