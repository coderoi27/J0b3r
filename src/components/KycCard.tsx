"use client";

import { useCallback, useEffect, useState } from "react";
import { getBackendClient } from "@/lib/backend";

interface KycRecord {
  id: string;
  status: string;
  reviewer_notes: string | null;
  created_at: string;
}

interface KycCardProps {
  userId: string;
}

export function KycCard({ userId }: KycCardProps) {
  const [record, setRecord] = useState<KycRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadKyc = useCallback(async () => {
    const backend = getBackendClient();
    const { data } = await backend
      .from("verification_records")
      .select("id, status, reviewer_notes, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    setRecord((data ?? null) as KycRecord | null);
  }, [userId]);

  useEffect(() => {
    loadKyc();
  }, [loadKyc]);

  async function handleSubmit() {
    setSaving(true);
    setError(null);
    try {
      const backend = getBackendClient();
      const { error: rpcErr } = await backend.rpc("submit_demo_identity");
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      await loadKyc();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Verificación de identidad (KYC)</h2>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            record?.status === "VERIFIED"
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : record?.status === "PENDING_REVIEW"
                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                : record?.status === "REJECTED"
                  ? "bg-red-500/15 text-red-700 dark:text-red-300"
                  : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
          }`}
        >
          {record?.status === "VERIFIED"
            ? "Verificado"
            : record?.status === "PENDING_REVIEW"
              ? "En revisión"
              : record?.status === "REJECTED"
                ? "Rechazado"
                : "Sin verificar"}
        </span>
      </div>

      {record?.status === "VERIFIED" && (
        <p className="text-xs text-[var(--text-muted)]">
          Tu identidad está verificada. Esto genera mayor confianza en la
          comunidad Jober.
        </p>
      )}

      {record?.status === "PENDING_REVIEW" && (
        <p className="text-xs text-[var(--text-muted)]">
          Tu verificación está en revisión por el equipo de Admin.
        </p>
      )}

      {(!record || record.status === "REJECTED") && (
        <div className="space-y-3">
          <p className="text-xs text-[var(--text-muted)]">
            Esta demo no recibe identificaciones ni selfies. Se envía a Admin
            este documento de muestra.
          </p>
          <div
            role="img"
            aria-label="Documento de muestra, demo sin validez"
            className="max-w-xs rounded-lg border-2 border-dashed border-amber-500/50 bg-amber-500/10 p-3 text-xs"
          >
            <p className="font-bold text-amber-700 dark:text-amber-300">
              DEMO · DOCUMENTO DE MUESTRA
            </p>
            <p className="mt-2 font-semibold">Persona Ficticia de Ejemplo</p>
            <p className="text-[var(--text-muted)]">
              Folio: MUESTRA-0000 · Sin validez oficial
            </p>
          </div>
          {error && (
            <p className="text-xs text-red-600 dark:text-red-300">{error}</p>
          )}
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            {saving ? "Enviando..." : "Enviar documento de muestra"}
          </button>
        </div>
      )}
    </div>
  );
}
