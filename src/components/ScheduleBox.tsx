"use client";

import { useState } from "react";
import { DurationField, StartField } from "@/components/SlotFields";
import { getBackendClient } from "@/lib/backend";
import {
  type ScheduleChange,
  durationLabel,
  fromInput,
  minutesBetween,
  slotLabel,
} from "@/lib/schedule";

interface ScheduleBoxProps {
  requestId: string;
  userId: string;
  /** Solo un trabajo aceptado y sin iniciar puede cambiar de fecha. */
  canChange: boolean;
  start: string | null;
  end: string | null;
  pending?: ScheduleChange;
  onChanged: () => Promise<void>;
}

/** Fecha reservada y su cambio: una parte propone y la otra acepta. */
export function ScheduleBox({
  requestId,
  userId,
  canChange,
  start,
  end,
  pending,
  onChanged,
}: ScheduleBoxProps) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [minutes, setMinutes] = useState(60);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!start && !canChange) return null;
  const mine = pending?.proposed_by === userId;

  async function run(fn: string, args: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const { error: rpcErr } = await getBackendClient().rpc(fn, args);
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setOpen(false);
      setValue("");
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cambiar la fecha.");
    } finally {
      setBusy(false);
    }
  }

  const respond = (accept: boolean) =>
    run("respond_schedule_change", { p_change_id: pending?.id, p_accept: accept });

  const primary =
    "rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60";
  const secondary =
    "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60";

  return (
    <div className="space-y-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs text-[var(--text-muted)]">Fecha reservada</p>
          <p className="text-sm font-semibold">
            {start && end
              ? `${slotLabel(start)} · ${durationLabel(minutesBetween(start, end))}`
              : "Sin fecha acordada"}
          </p>
        </div>
        {canChange && !open && (
          <button type="button" onClick={() => setOpen(true)} className={secondary}>
            {pending ? "Proponer otra" : start ? "Cambiar fecha" : "Proponer fecha"}
          </button>
        )}
      </div>

      {canChange && pending && (
        <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5">
          <p className="text-xs">
            {mine ? "Propusiste otra fecha:" : "Te proponen otra fecha:"}{" "}
            <strong>{slotLabel(pending.starts_at)}</strong>
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            {mine
              ? "La fecha cambia solo si la otra parte acepta."
              : "Si no la aceptas, no cambia nada."}
          </p>
          <div className="flex flex-wrap gap-2">
            {mine ? (
              <button type="button" disabled={busy} onClick={() => respond(false)} className={secondary}>
                Retirar
              </button>
            ) : (
              <>
                <button type="button" disabled={busy} onClick={() => respond(true)} className={primary}>
                  Aceptar fecha
                </button>
                <button type="button" disabled={busy} onClick={() => respond(false)} className={secondary}>
                  No aceptar
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {canChange && open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run("propose_schedule_change", {
              p_request_id: requestId,
              p_starts_at: fromInput(value),
              p_duration_minutes: minutes,
            });
          }}
          className="space-y-2.5"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <StartField value={value} onChange={setValue} />
            {!start && <DurationField value={minutes} onChange={setMinutes} />}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={primary}>
              Proponer fecha
            </button>
            <button type="button" onClick={() => setOpen(false)} className={secondary}>
              Volver
            </button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
