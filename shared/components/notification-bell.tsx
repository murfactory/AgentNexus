// shared/components/notification-bell.tsx
"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { Bell } from "lucide-react";

interface NotificationItem {
  id: string;
  source: string;
  sourceId: string | null;
  title: string;
  body: string | null;
  linkUrl: string | null;
  createdAt: string;
}

interface ApiResponse {
  unreadCount: number;
  items: NotificationItem[];
}

const POLL_INTERVAL_MS = 60_000;

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return "gerade eben";
  if (m < 60) return `vor ${m} Min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `vor ${h} h`;
  const d = Math.floor(h / 24);
  return `vor ${d} d`;
}

export function NotificationBell() {
  const [data, setData] = useState<ApiResponse>({ unreadCount: 0, items: [] });
  const [open, setOpen] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) setData((await res.json()) as ApiResponse);
    } catch {
      // network blip — keep last known state
    }
  }, []);

  useEffect(() => {
    void load();
    intervalRef.current = setInterval(load, POLL_INTERVAL_MS);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [load]);

  async function handleItemClick(item: NotificationItem) {
    try {
      await fetch(`/api/notifications/${item.id}`, { method: "PATCH" });
    } catch { /* swallow */ }
    if (item.linkUrl) window.open(item.linkUrl, "_blank", "noopener,noreferrer");
    void load();
  }

  async function handleMarkAllRead() {
    try {
      await fetch("/api/notifications/mark-all-read", { method: "POST" });
    } catch { /* swallow */ }
    void load();
  }

  const badgeText = data.unreadCount > 9 ? "9+" : String(data.unreadCount);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-9 w-9 items-center justify-center rounded-full text-zinc-300 hover:bg-white/5 hover:text-white"
        aria-label="Benachrichtigungen"
      >
        <Bell className="h-5 w-5" />
        {data.unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-[18px] text-white">
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-md border border-[#2d3136] bg-[#1a1d21] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#2d3136] px-3 py-2">
              <span className="text-sm font-semibold text-white">Benachrichtigungen</span>
              {data.unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Alle als gelesen
                </button>
              )}
            </div>
            <ul className="max-h-96 overflow-auto">
              {data.items.length === 0 && (
                <li className="px-3 py-6 text-center text-sm text-zinc-500">Keine neuen Benachrichtigungen</li>
              )}
              {data.items.map((it) => (
                <li key={it.id} className="border-b border-[#2d3136] last:border-b-0">
                  <button
                    type="button"
                    onClick={() => handleItemClick(it)}
                    className="block w-full px-3 py-2 text-left hover:bg-white/5"
                  >
                    <div className="text-sm font-medium text-white">{it.title}</div>
                    {it.body && <div className="mt-0.5 line-clamp-2 text-xs text-zinc-400">{it.body}</div>}
                    <div className="mt-1 text-[11px] text-zinc-500">{relativeTime(it.createdAt)}</div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
