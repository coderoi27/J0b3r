"use client";

import { useState } from "react";
import { getBackendClient } from "@/lib/backend";

interface DisputeButtonProps {
  requestId: string;
  userId: string;
  onOpened: () => Promise<void> | void;
}

export function DisputeButton({
  requestId,
  userId,
  onOpened,
}: DisputeButtonProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("Desacuerdo en el servicio");
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const backend = getBackendClient();
      const { error: dispErr } = await backend.from("disputes").insert({
        request_id: requestId,
        opened_by_id: userId,
        reason,
        details: details.trim(),
        status: "OPEN",
      });
      if (dispErr) {
        setError(dispErr.message);
        return;
      }
      await backend
        .from("service_requests")
        .update({ status: "DISPUTED" })
        .eq("id", requestId);
      setOpen(false);
      await onOpened();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo abrir la disputa.",
      );
    } finally {
      setSending(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
      >
        Reportar problema / disputa
      </button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-red-400/40 bg-red-500/5 p-3 space-y-2.5"
    >
      <p className="text-xs font-semibold text-red-700 dark:text-red-300">
        Abrir disputa para revisión de Admin
      </p>
      <select
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs"
      >
        <option>Desacuerdo en el servicio</option>
        <option>Problema con el pago o comprobante</option>
        <option>Incumplimiento / no se presentó</option>
        <option>Trato inadecuado</option>
      </select>
      <textarea
        rows={2}
        required
        value={details}
        onChange={(e) => setDetails(e.target.value)}
        placeholder="Describe brevemente qué ocurrió..."
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs"
      />
      {error && (
        <p className="text-xs text-red-600 dark:text-red-300">{error}</p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={sending}
          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
        >
          {sending ? "Enviando..." : "Enviar disputa"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium cursor-pointer"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
