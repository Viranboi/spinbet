import React, { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { useAuth } from "../auth/AuthContext";
import MomoRequestPanel from "../components/deposit/MomoRequestPanel";
import { useWallet } from "../p2p/hooks";
import { db } from "../firebase";
import { doc, setDoc } from "firebase/firestore";
import "./DepositPage.scss";

export const RWF_PER_USD = 1400;
export const MIN_RWF = 6500;

export default function DepositPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { balance } = useWallet();

  useEffect(() => {
    toast.dismiss();
  }, []);

  return (
    <div className="w1-page">
      <div className="w1-topbar">
        <div className="w1-topbar-inner">
          <button className="w1-back" onClick={() => window.history.back()} aria-label="Back">‹</button>
          <img src="/assets/bet365-logo.png" alt="bet365" className="w1-logo" />
          <div className="w1-tabs">
            <span className="w1-tab on">Deposit</span>
            <Link to="/withdraw" className="w1-tab">Withdraw</Link>
          </div>
          <div className="w1-top-right">
            <span className="w1-balance">
              <i>Balance</i>
              <b>${balance.toLocaleString(undefined, { maximumFractionDigits: 2 })}</b>
            </span>
            <button className="w1-deposit-pill" onClick={() => navigate("/deposit")}>+</button>
          </div>
        </div>
      </div>

      <div className="w1-wrap">
        <div className="w1-cashier">
          <aside className="w1-rail">
            <div className="w1-rail-head">Payment method</div>
            <div className="w1-methods">
              <div className="w1-method on">
                <span className="w1-badge b-mtn">MTN</span>
                <span className="w1-method-text">
                  <b>MTN Mobile Money</b>
                  <small>Min {MIN_RWF.toLocaleString()} RWF</small>
                </span>
                <span className="w1-chev">›</span>
              </div>
            </div>
            <div className="w1-rail-foot">
              <span className="w1-secure">🔒 Secure MTN MoMo · 0% fee</span>
            </div>
          </aside>

          <section className="w1-main">
            {!user ? (
              <div className="w1-gate">
                <span className="w1-gate-icon">🔒</span>
                <h2>Log in to deposit</h2>
                <p>You need an account before you can top up your balance.</p>
              </div>
            ) : (
              <MomoRequestPanel />
            )}
          </section>
        </div>
        {user && <ManualDepositRequest user={user} />}
        <p className="w1-disclaimer">18+ Play responsibly. MTN MoMo deposits are reviewed by support and credited after confirmation.</p>
      </div>
    </div>
  );
}

function ManualDepositRequest({ user }: { user: { uid: string; email: string; displayName: string; phone: string } }) {
  const [amount, setAmount] = React.useState<string>("");
  const [reference, setReference] = React.useState<string>("");
  const [busy, setBusy] = React.useState(false);

  async function submit() {
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return alert("Enter a valid amount");
    if (!reference.trim()) return alert("Enter transaction reference");
    setBusy(true);
    try {
      const id = `topup-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await setDoc(doc(db, "topups", id), {
        id,
        userId: user.uid,
        uid: user.uid,
        userName: user.displayName || "",
        email: user.email || "",
        phone: user.phone || "",
        amount: num,
        method: "MTN MoMo",
        reference: reference.trim(),
        status: "pending",
        ts: Date.now(),
        createdAt: Date.now(),
      });
      setAmount("");
      setReference("");
      alert("Deposit request submitted. Support will review and credit your balance.");
    } catch (e: any) {
      alert(e?.message || "Failed to submit deposit request");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w1-form" style={{ marginTop: 24 }}>
      <h3>Paid but not credited? Submit for review</h3>
      <p className="w1-note">If you sent money by MTN MoMo, submit the details and a support agent will approve and credit your balance.</p>
      <label className="w1-label">Amount</label>
      <input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
      <label className="w1-label">Transaction reference</label>
      <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. tx id / phone" />
      <button className="w1-submit" onClick={submit} disabled={busy}>
        {busy ? "Submitting…" : "Submit deposit request"}
      </button>
    </div>
  );
}
