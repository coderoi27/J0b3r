"use client";

import { useId, useState } from "react";
import { DurationField, StartField } from "@/components/SlotFields";
import { getBackendClient } from "@/lib/backend";
import { fromInput, toInput } from "@/lib/schedule";

export interface MyProposal {
  request_id: string;
  proposed_price: number;
  starts_at: string | null;
  duration_minutes: number | null;
  message: string;
}

interface ProposalFormProps {
  requestId: string;
  joberId: string;
  /** La propuesta vigente, si ya envió una: enviar otra la sustituye. */
  current?: MyProposal;
  onSent: () => Promise<void>;
}

export function ProposalForm({ requestId, joberId, current, onSent }: ProposalFormProps) {
  const id = useId();
  const [price, setPrice] = useState(current ? String(current.proposed_price) : "");
  const [start, setStart] = useState(current?.starts_at ? toInput(current.starts_at) : "");
  const [minutes, setMinutes] = useState(current?.duration_minutes ?? 60);
  const [text, setText] = useState(current?.message ?? "");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const { error: sendErr } = await getBackendClient().from("proposals").insert({
        request_id: requestId,
        jober_id: joberId,
        proposed_price: Number(price),
        starts_at: fromInput(start),
        duration_minutes: minutes,
        message: text.trim(),
      });
      if (sendErr) {
        setError(sendErr.message);
        return;
      }
      await onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo enviar la propuesta.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3"
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <StartField value={start} onChange={setStart} />
        <DurationField value={minutes} onChange={setMinutes} />
        <div>
          <label htmlFor={`${id}-price`} className="mb-1 block text-xs font-semibold">
            Costo total (MXN)
          </label>
          <input
            id={`${id}-price`}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            required
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="Ej. 450"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
          />
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-text`} className="mb-1 block text-xs font-semibold">
          ¿Qué harás y qué incluye?
        </label>
        <textarea
          id={`${id}-text`}
          rows={3}
          required
          maxLength={1000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ej. Reviso la fuga, cambio el empaque y pruebo la presión. Incluye material."
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
        />
      </div>
      <p className="text-xs text-[var(--text-muted)]">
        Si el Cliente acepta, ese horario queda reservado en tu agenda.
      </p>
      {error && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={sending}
        className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
      >
        {sending ? "Enviando..." : current ? "Actualizar propuesta" : "Enviar propuesta"}
      </button>
    </form>
  );
}
