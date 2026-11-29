import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Bell } from "lucide-react";
import { useNotifications } from "../p2p/hooks";
import "./NotificationsBell.scss";

const KIND_ICON: Record<string, string> = {
  info: "🔔",
  bonus: "🎁",
  warning: "⚠️",
  promo: "🔥",
};

export default function NotificationsBell({ dark = false }: { dark?: boolean }) {
  const { list, unread, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const recent = list.slice(0, 6);

  return (
    <div className={`ntf-shell${dark ? " is-dark" : ""}`}>
      <button
        onClick={() => setOpen((o) => !o)}
        title="Notifications"
        aria-label="Notifications"
        className={`ntf-bell-btn${unread > 0 ? " has-unread" : ""}`}
      >
        <Bell size={18} strokeWidth={2.2} />
        {unread > 0 && <span className="ntf-bell-badge">{unread > 99 ? "99+" : unread}</span>}
      </button>

      {open && (
        <>
          <div className="ntf-scrim" onClick={() => setOpen(false)} />
          <div className="ntf-drop">
            <div className="ntf-drop-head">
              <b className="ntf-drop-title">
                Notifications {unread > 0 && <span>({unread} new)</span>}
              </b>
              {unread > 0 && (
                <button className="ntf-mark-all" onClick={() => markAllRead()}>
                  Mark all read
                </button>
              )}
            </div>
            <div className="ntf-list">
              {recent.length === 0 ? (
                <div className="ntf-empty">No notifications yet.</div>
              ) : (
                recent.map((n) => (
                  <button
                    key={n.id}
                    className={`ntf-item${n.read ? "" : " is-unread"}`}
                    onClick={() => markRead(n.id)}
                  >
                    <span className="ntf-item-ico">{KIND_ICON[n.kind] || "🔔"}</span>
                    <span className="ntf-item-copy">
                      <b className="ntf-item-title">{n.title}</b>
                      <small className="ntf-item-text">{n.message}</small>
                      <small className="ntf-item-time">{new Date(n.ts).toLocaleString()}</small>
                    </span>
                    {!n.read && <span className="ntf-unread-dot" />}
                  </button>
                ))
              )}
            </div>
            <Link className="ntf-view-all" to="/notifications" onClick={() => setOpen(false)}>
              View all notifications
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
