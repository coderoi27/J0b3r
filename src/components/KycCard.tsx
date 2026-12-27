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

function compressToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 800;
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.7));
      };
      img.onerror = () => reject(new Error("No se pudo leer la imagen."));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("Error al abrir el archivo."));
    reader.readAsDataURL(file);
  });
}

export function KycCard({ userId }: KycCardProps) {
  const [record, setRecord] = useState<KycRecord | null>(null);
  const [idFront, setIdFront] = useState<string | null>(null);
  const [selfie, setSelfie] = useState<string | null>(null);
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!idFront || !selfie) {
      setError("Sube tu identificación (frente) y una selfie.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const backend = getBackendClient();
      const { error: insErr } = await backend
        .from("verification_records")
        .insert({
          user_id: userId,
          id_front_key: idFront,
          selfie_key: selfie,
          status: "PENDING_REVIEW",
        });
      if (insErr) {
        setError(insErr.message);
        return;
      }
      await backend
        .from("user_profiles")
        .update({ kyc_status: "PENDING_REVIEW" })
        .eq("id", userId);
      setIdFront(null);
      setSelfie(null);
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
          Tus documentos están en revisión por el equipo de Admin.
        </p>
      )}

      {(!record || record.status === "REJECTED") && (
        <form onSubmit={handleSubmit} className="space-y-3">
          <p className="text-xs text-[var(--text-muted)]">
            Sube una foto de tu identificación oficial y una selfie para que
            Admin valide tu identidad. *(Solo demostración MVP — no subas datos
            sensibles reales si no lo deseas).*
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium space-y-1">
              <span>Identificación (frente)</span>
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setIdFront(await compressToDataUrl(f));
                }}
                className="block w-full text-[11px] file:mr-2 file:rounded-md file:border-0 file:bg-[var(--accent-soft)] file:px-2.5 file:py-1 file:font-semibold file:text-[var(--accent)]"
              />
            </label>
            <label className="block text-xs font-medium space-y-1">
              <span>Selfie</span>
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setSelfie(await compressToDataUrl(f));
                }}
                className="block w-full text-[11px] file:mr-2 file:rounded-md file:border-0 file:bg-[var(--accent-soft)] file:px-2.5 file:py-1 file:font-semibold file:text-[var(--accent)]"
              />
            </label>
          </div>
          {error && (
            <p className="text-xs text-red-600 dark:text-red-300">{error}</p>
          )}
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            {saving ? "Enviando..." : "Enviar verificación"}
          </button>
        </form>
      )}
    </div>
  );
}
