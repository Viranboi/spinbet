import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Copy, ShieldCheck, X } from "lucide-react";
import { toast } from "react-toastify";
import logoUrl from "../../assets/bet365-logo.png";
import { useAuth } from "../../auth/AuthContext";
import { auth } from "../../firebase";
import "./Footer.scss";

export default function Footer() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const close = () => {
    setOpen(false);
    setCode("");
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return toast.error("Please login to use copy betting");
    const value = code.trim();
    if (!value) return toast.error("Enter your copy betting code");
    setBusy(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const response = await fetch("/api/payment-store", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token || ""}` },
        body: JSON.stringify({ action: "copyBetSubmit", code: value }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Could not submit code");
      toast.success("Copy betting code submitted");
      close();
    } catch (error: any) {
      toast.error(error?.message || "Could not submit code");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-grid">
            <div className="footer-brand">
              <div className="footer-logo">
                <img src={logoUrl} alt="bet365 logo" className="logo-img" />
                <span className="logo-text">bet365</span>
              </div>
              <p className="footer-desc">
                The premier online betting platform for Africa.
                Sports betting, crash games, and casino — all in one place.
              </p>
              <div className="footer-badges">
                <span className="badge">🔒 SSL Secured</span>
                <span className="badge">✓ Licensed</span>
                <span className="badge">🛡️ BCLB</span>
              </div>
            </div>

            <div className="footer-col">
              <h4>Quick Links</h4>
              <Link to="/">Sports</Link>
              <Link to="/casino">Casino</Link>
              <Link to="/skylift">SkyLift</Link>
              <Link to="/promotions">Promotions</Link>
              <Link to="/skylift/secret-odds">Secret Odds (Demo)</Link>
              <span className="footer-link-placeholder">Live Betting</span>
            </div>

            <div className="footer-col">
              <h4>Support</h4>
              <span className="footer-link-placeholder">Help Center</span>
              <span className="footer-link-placeholder">Responsible Gaming</span>
              <span className="footer-link-placeholder">Terms & Conditions</span>
              <span className="footer-link-placeholder">Privacy Policy</span>
              <span className="footer-link-placeholder">Contact Us</span>
            </div>

            <div className="footer-col">
              <h4>Payments</h4>
              <div className="payment-methods">
                <div className="payment-item">M-Pesa</div>
                <div className="payment-item">Flutterwave</div>
                <div className="payment-item">Airtel Money</div>
                <div className="payment-item">Bank Transfer</div>
              </div>
            </div>
          </div>

          <div className="footer-bottom">
            <p>&copy; 2026 bet365. All rights reserved. 18+ Only. Bet responsibly.</p>
            <button className="copy-bet-trigger" type="button" onClick={() => setOpen(true)}>
              <Copy size={15} /> Copy betting
            </button>
            <div className="footer-flags">
              <span>🌍 Africa</span>
            </div>
          </div>
        </div>
      </footer>

      {open && (
        <div className="cb-overlay" role="presentation" onMouseDown={close}>
          <div className="cb-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
            <button className="cb-close" type="button" aria-label="Close" onClick={close}>
              <X size={18} />
            </button>
            <div className="cb-head">
              <div className="cb-icon"><Copy size={22} /></div>
              <div>
                <h3>Copy betting</h3>
                <p>Enter your copy betting code to register it.</p>
              </div>
            </div>
            <form onSubmit={submit}>
              <label htmlFor="copy-bet-code">Copy betting code</label>
              <input
                id="copy-bet-code"
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="#9027VIR7289P"
                autoFocus
                maxLength={40}
              />
              <button className="cb-submit" type="submit" disabled={busy}>
                <ShieldCheck size={17} /> {busy ? "Submitting..." : "Submit code"}
              </button>
            </form>
            <p className="cb-note">Your code and account will appear in the support panel.</p>
          </div>
        </div>
      )}
    </>
  );
}
