"use client";

import { useCallback, useEffect, useState } from "react";
import { getBackendClient } from "@/lib/backend";

interface MessageRow {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

interface JobChatProps {
  requestId: string;
  currentUserId: string;
}

export function JobChat({ requestId, currentUserId }: JobChatProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMessages = useCallback(async () => {
    try {
      const backend = getBackendClient();
      const { data, error: fetchErr } = await backend
        .from("job_messages")
        .select("id, sender_id, body, created_at")
        .eq("request_id", requestId)
        .order("created_at", { ascending: true });
      if (fetchErr) {
        setError(fetchErr.message);
        return;
      }
      setMessages((data ?? []) as MessageRow[]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error cargando mensajes.",
      );
    }
  }, [requestId]);

  useEffect(() => {
    if (!open) return;
    loadMessages();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadMessages();
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [open, loadMessages]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    setError(null);
    try {
      const backend = getBackendClient();
      const { error: insertErr } = await backend.from("job_messages").insert({
        request_id: requestId,
        sender_id: currentUserId,
        body: text,
        is_pre_acceptance: false,
      });
      if (insertErr) {
        setError(insertErr.message);
        return;
      }
      setDraft("");
      await loadMessages();
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="pt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
      >
        {open ? "Ocultar mensajes" : "Abrir mensajes / aclaraciones"}
      </button>

      {open && (
        <div className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2.5">
          <div className="max-h-48 overflow-y-auto space-y-2">
            {messages.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Aún no hay mensajes en este trabajo.
              </p>
            ) : (
              messages.map((m) => {
                const mine = m.sender_id === currentUserId;
                return (
                  <div
                    key={m.id}
                    className={`flex ${mine ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-lg px-3 py-1.5 text-xs ${
                        mine
                          ? "bg-[var(--accent)] text-white"
                          : "bg-[var(--surface)] border border-[var(--border)]"
                      }`}
                    >
                      {m.body}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleSend} className="flex gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Escribe un mensaje..."
              className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={sending}
              className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
            >
              Enviar
            </button>
          </form>

          {error && (
            <p className="text-xs text-red-600 dark:text-red-300">{error}</p>
          )}
        </div>
      )}
    </div>
  );
}
