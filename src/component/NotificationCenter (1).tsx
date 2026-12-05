import React, { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, RefreshCw } from "lucide-react";

const CHANGE_EVENT = "edutrack:notifications-changed";

export const notifyNotificationsChanged = () =>
  window.dispatchEvent(new Event(CHANGE_EVENT));

/**
 * Authenticated fetch helper. Throws an Error that carries `status`
 * when the server answered with a non-2xx response.
 */
export async function notificationFetch(path: string, init: RequestInit = {}) {
  const token =
    window.sessionStorage.getItem("mpc_jwt_token") ||
    window.localStorage.getItem("mpc_jwt_token") ||
    window.localStorage.getItem("token");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token && !headers.Authorization) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, {
    ...init,
    credentials: "include",
    headers,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    const err: any = new Error(data?.message || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/** Use this in a sidebar/header to show an unread badge. */
export function useUnreadCount(pollMs = 30000) {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const data = await notificationFetch("/api/notifications/unread-count");
      setCount(Number(data.unread_count) || 0);
    } catch {
      /* keep the previous count */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, pollMs);
    window.addEventListener(CHANGE_EVENT, refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(CHANGE_EVENT, refresh);
    };
  }, [refresh, pollMs]);

  return { count, refresh };
}

const TYPE_STYLES: Record<string, string> = {
  "General Announcement":
    "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300",
  "Academic Announcement":
    "bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300",
  "Important Notice":
    "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300",
  "System Update":
    "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  "Maintenance Notice":
    "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  Reminder: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

const formatDate = (value?: string | null) => {
  if (!value) return "—";
  const d = new Date(value.includes("T") ? value : value.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

export function NotificationCenter({
  showToast,
}: {
  showToast: (msg: string) => void;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "unread">("all");

  const load = useCallback(async () => {
    try {
      const data = await notificationFetch("/api/notifications/my");
      setItems(data.notifications ?? []);
      setUnread(Number(data.unread_count) || 0);
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Unable to load notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [load]);

  const markRead = async (id: number) => {
    try {
      await notificationFetch(`/api/notifications/${id}/read`, { method: "PATCH" });
      await load();
      notifyNotificationsChanged();
    } catch (e: any) {
      showToast(e?.message || "Unable to mark as read.");
    }
  };

  const markAll = async () => {
    try {
      await notificationFetch("/api/notifications/read-all", { method: "PATCH" });
      showToast("All notifications marked as read.");
      await load();
      notifyNotificationsChanged();
    } catch (e: any) {
      showToast(e?.message || "Unable to update notifications.");
    }
  };

  const visible = filter === "unread" ? items.filter((n) => !n.is_read) : items;
  const btn =
    "inline-flex min-h-[36px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#1f3a6b] dark:bg-blue-950/50 dark:text-[#d8bd60]">
            <Bell size={20} />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white">
              Notifications
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {unread} unread of {items.length}
            </p>
          </div>
          {unread > 0 && (
            <span className="ml-1 rounded-full bg-[#c9a227] px-2 py-0.5 text-[11px] font-extrabold text-[#142850]">
              {unread}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={btn}
            onClick={() => setFilter(filter === "all" ? "unread" : "all")}
          >
            {filter === "all" ? "Show unread only" : "Show all"}
          </button>
          <button
            type="button"
            className={btn}
            onClick={markAll}
            disabled={unread === 0}
          >
            <CheckCheck size={14} /> Mark all read
          </button>
          <button type="button" className={btn} onClick={() => void load()}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading notifications...
        </p>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
          {filter === "unread" ? "You're all caught up." : "No notifications yet."}
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((n) => {
            const isUnread = !n.is_read;
            return (
              <article
                key={n.id}
                className={
                  "rounded-2xl border bg-white p-4 shadow-sm transition dark:bg-slate-900 " +
                  (isUnread
                    ? "border-[#c9a227]/60 border-l-4 border-l-[#c9a227] bg-amber-50/40 dark:bg-amber-950/10"
                    : "border-slate-200 dark:border-slate-700")
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          "rounded-full px-2.5 py-1 text-[10px] font-extrabold tracking-wide " +
                          (TYPE_STYLES[n.type] ?? TYPE_STYLES.Reminder)
                        }
                      >
                        {String(n.type).toUpperCase()}
                      </span>
                      {isUnread && (
                        <span className="rounded-full bg-[#1f3a6b] px-2 py-0.5 text-[10px] font-bold text-white dark:bg-[#c9a227] dark:text-[#142850]">
                          NEW
                        </span>
                      )}
                    </div>
                    <h4 className="mt-2 font-bold text-slate-900 dark:text-white">
                      {n.title}
                    </h4>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600 dark:text-slate-300">
                      {n.message}
                    </p>
                    <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
                      {formatDate(n.published_at || n.created_at)}
                    </p>
                  </div>
                  {isUnread && (
                    <button
                      type="button"
                      className={btn}
                      onClick={() => void markRead(n.id)}
                    >
                      <CheckCheck size={14} /> Mark as read
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default NotificationCenter;
