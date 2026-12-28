"use client";

import { useId, useState } from "react";
import { getBackendClient } from "@/lib/backend";
import type { JobReport } from "@/lib/job-records";

const FIELD =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm";

interface FinishJobFormProps {
  requestId: string;
  onFinished: () => Promise<void>;
}

/** Terminar exige explicar el trabajo, aquí y de viva voz. */
export function FinishJobForm({ requestId, onFinished }: FinishJobFormProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [work, setWork] = useState("");
  const [advice, setAdvice] = useState("");
  const [explained, setExplained] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
      >
        Terminar trabajo
      </button>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error: rpcErr } = await getBackendClient().rpc("finish_job", {
        p_request_id: requestId,
        p_work_done: work.trim(),
        p_recommendations: advice.trim(),
        p_explained_in_person: explained,
      });
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      await onFinished();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo terminar el trabajo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
    >
      <div>
        <label htmlFor={`${id}-work`} className="mb-1 block text-xs font-semibold">
          ¿Qué hiciste?
        </label>
        <textarea
          id={`${id}-work`}
          rows={3}
          required
          minLength={20}
          maxLength={2000}
          value={work}
          onChange={(e) => setWork(e.target.value)}
          placeholder="Ej. Cambié el empaque de la llave y probé la presión: ya no gotea."
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor={`${id}-advice`} className="mb-1 block text-xs font-semibold">
          Recomendaciones (opcional)
        </label>
        <textarea
          id={`${id}-advice`}
          rows={2}
          maxLength={1000}
          value={advice}
          onChange={(e) => setAdvice(e.target.value)}
          placeholder="Ej. Revisar la llave de paso en seis meses."
          className={FIELD}
        />
      </div>
      <label className="flex items-start gap-2 text-xs font-medium">
        <input
          type="checkbox"
          required
          checked={explained}
          onChange={(e) => setExplained(e.target.checked)}
          className="mt-0.5"
        />
        Ya se lo expliqué de viva voz al Cliente.
      </label>
      {error && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
        >
          {busy ? "Guardando..." : "Enviar y terminar"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setOpen(false)}
          className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
        >
          Volver
        </button>
      </div>
    </form>
  );
}

export function JobReportView({ report }: { report: JobReport }) {
  return (
    <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm">
      <p className="text-xs text-[var(--text-muted)]">Trabajo realizado</p>
      <p className="whitespace-pre-line break-words">{report.work_done}</p>
      {report.recommendations && (
        <>
          <p className="pt-1 text-xs text-[var(--text-muted)]">Recomendaciones</p>
          <p className="whitespace-pre-line break-words">{report.recommendations}</p>
        </>
      )}
    </div>
  );
}
