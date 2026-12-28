"use client";

import { useEffect, useRef, useState } from "react";
import { getBackendClient } from "@/lib/backend";

export interface Notice {
  id: string;
  type: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

interface NotificationBellProps {
  onOpen: (notice: Notice) => void;
  /** Llegó algo nuevo con la página abierta. */
  onNew: () => void;
}

const POLL_MS = 15000;
const LIMIT = 30;

const timeLabel = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

export function NotificationBell({ onOpen, onNew }: NotificationBellProps) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef<string | null | undefined>(undefined);
  const notifyNew = useRef(onNew);

  useEffect(() => {
    notifyNew.current = onNew;
  }, [onNew]);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data, error } = await getBackendClient()
        .from("notifications")
        .select("id, type, title, body, is_read, created_at")
        .order("created_at", { ascending: false })
        .limit(LIMIT);
      // Un fallo de red conserva lo que ya se veía; se reintenta en la siguiente vuelta.
      if (!active || error) return;
      const rows = (data ?? []) as Notice[];
      const newest = rows[0]?.id ?? null;
      if (latest.current !== undefined && newest !== latest.current) {
        notifyNew.current();
      }
      latest.current = newest;
      setNotices(rows);
    }
    const refresh = () => {
      if (document.visibilityState === "visible") load().catch(() => {});
    };
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, [open]);

  async function markRead(ids: string[]) {
    if (ids.length === 0) return;
    const { error } = await getBackendClient()
      .from("notifications")
      .update({ is_read: true })
      .in("id", ids);
    if (!error) {
      setNotices((prev) =>
        prev.map((n) => (ids.includes(n.id) ? { ...n, is_read: true } : n)),
      );
    }
  }

  const unread = notices.filter((n) => !n.is_read);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={unread.length > 0 ? `Avisos, ${unread.length} sin leer` : "Avisos"}
        onClick={() => setOpen(!open)}
        className="relative flex h-10 w-10 items-center justify-center rounded-full hover:bg-[var(--surface-muted)] cursor-pointer"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
        >
          <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7Z" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        </svg>
        {unread.length > 0 && (
          <span className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-4 text-white">
            {unread.length === LIMIT ? `${LIMIT}+` : unread.length}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 z-40 rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-lg overflow-hidden sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <h2 className="text-sm font-semibold">Avisos</h2>
            {unread.length > 0 && (
              <button
                type="button"
                onClick={() => markRead(unread.map((n) => n.id))}
                className="text-xs font-semibold text-[var(--accent)] cursor-pointer"
              >
                Marcar como leídos
              </button>
            )}
          </div>
          {notices.length === 0 ? (
            <p className="p-6 text-center text-sm text-[var(--text-muted)]">
              Aún no tienes avisos.
            </p>
          ) : (
            <ul className="max-h-[60vh] divide-y divide-[var(--border)] overflow-y-auto">
              {notices.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (!n.is_read) markRead([n.id]);
                      onOpen(n);
                    }}
                    className={`w-full px-4 py-3 text-left cursor-pointer hover:bg-[var(--surface-muted)] ${
                      n.is_read ? "" : "bg-[var(--accent-soft)]"
                    }`}
                  >
                    <p className={`text-sm ${n.is_read ? "" : "font-semibold"}`}>
                      {n.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {n.body}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {timeLabel(n.created_at)}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
