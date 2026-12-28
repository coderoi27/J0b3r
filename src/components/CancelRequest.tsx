"use client";

import { useState } from "react";
import { getBackendClient } from "@/lib/backend";

export interface CancellationInfo {
  cancel_reason: string | null;
  cancelled_by_role: string | null;
  cancelled_at: string | null;
}

const ROLE_LABELS: Record<string, string> = {
  REQUESTER: "el Cliente",
  JOBER: "el Jober",
  ADMIN: "Admin",
};

export function CancellationNotice({ info }: { info: CancellationInfo }) {
  // Sin rol registrado, la cancelación viene de una disputa resuelta por Admin.
  const who = info.cancelled_by_role
    ? `Cancelada por ${ROLE_LABELS[info.cancelled_by_role]}`
    : "Cancelada por Admin al resolver una disputa";
  return (
    <div className="rounded-lg border border-red-400/40 bg-red-500/5 px-3 py-2.5 text-xs space-y-1">
      <p className="font-semibold text-red-700 dark:text-red-300">
        {who}
        {info.cancelled_at
          ? ` · ${new Date(info.cancelled_at).toLocaleDateString("es-MX")}`
          : ""}
      </p>
      <p className="break-words">
        Motivo: {info.cancel_reason || "sin motivo registrado"}
      </p>
    </div>
  );
}

interface CancelRequestButtonProps {
  requestId: string;
  assigned: boolean;
  onCancelled: () => Promise<void> | void;
}

export function CancelRequestButton({
  requestId,
  assigned,
  onCancelled,
}: CancelRequestButtonProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const { error: rpcErr } = await getBackendClient().rpc("cancel_request", {
        p_request_id: requestId,
        p_reason: reason.trim(),
      });
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setOpen(false);
      await onCancelled();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cancelar.");
    } finally {
      setSending(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-start py-1 text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
      >
        {assigned ? "Cancelar trabajo" : "Cancelar solicitud"}
      </button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-red-400/40 bg-red-500/5 p-3 space-y-2.5"
    >
      <p className="text-xs font-semibold text-red-700 dark:text-red-300">
        ¿Seguro que quieres cancelar? No se puede deshacer.
      </p>
      <p className="text-xs text-[var(--text-muted)]">
        {assigned
          ? "La otra parte verá tu motivo y el Jober dejará de ver la dirección. No hay cobros ni sanciones."
          : "Se rechazarán las propuestas pendientes. No hay cobros ni sanciones."}
      </p>
      <textarea
        rows={2}
        required
        maxLength={500}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        aria-label="Motivo de la cancelación"
        placeholder="Motivo de la cancelación (obligatorio)"
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs"
      />
      {error && (
        <p className="text-xs text-red-600 dark:text-red-300">{error}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={sending || !reason.trim()}
          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
        >
          {sending ? "Cancelando..." : "Sí, cancelar"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium cursor-pointer"
        >
          No, volver
        </button>
      </div>
    </form>
  );
}
