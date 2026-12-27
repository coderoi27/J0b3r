"use client";

import { useCallback, useEffect, useState } from "react";
import { getBackendClient } from "@/lib/backend";

interface EvidenceRow {
  id: string;
  summary: string;
  photo_keys: string[];
  public_portfolio: boolean;
}

interface JobEvidenceBoxProps {
  requestId: string;
  joberId: string;
  specialtyId: string;
}

function compressToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 900;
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
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.onerror = () => reject(new Error("No se pudo leer la imagen."));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("Error al abrir el archivo."));
    reader.readAsDataURL(file);
  });
}

export function JobEvidenceBox({
  requestId,
  joberId,
  specialtyId,
}: JobEvidenceBoxProps) {
  const [evidence, setEvidence] = useState<EvidenceRow | null>(null);
  const [summary, setSummary] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [publicPortfolio, setPublicPortfolio] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadEvidence = useCallback(async () => {
    const backend = getBackendClient();
    const { data } = await backend
      .from("job_evidences")
      .select("id, summary, photo_keys, public_portfolio")
      .eq("request_id", requestId)
      .eq("jober_id", joberId)
      .maybeSingle();
    setEvidence((data ?? null) as EvidenceRow | null);
  }, [requestId, joberId]);

  useEffect(() => {
    loadEvidence();
  }, [loadEvidence]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const backend = getBackendClient();
      const { error: err } = await backend.from("job_evidences").insert({
        request_id: requestId,
        jober_id: joberId,
        specialty_id: specialtyId,
        summary: summary.trim(),
        photo_keys: photo ? [photo] : [],
        public_portfolio: publicPortfolio,
      });
      if (err) {
        setError(err.message);
        return;
      }
      setSummary("");
      setPhoto(null);
      await loadEvidence();
    } finally {
      setSaving(false);
    }
  }

  if (evidence) {
    const imgSrc = evidence.photo_keys?.[0];
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs space-y-2">
        <p className="font-semibold text-[var(--accent)]">
          ✓ Evidencia guardada en tu portafolio (sin datos del Solicitante)
        </p>
        {evidence.summary && (
          <p className="text-[var(--text-muted)]">{evidence.summary}</p>
        )}
        {imgSrc && imgSrc.startsWith("data:image/") && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={imgSrc}
            alt="Evidencia del trabajo realizado"
            className="max-h-44 rounded-lg border border-[var(--border)] object-contain"
          />
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2.5"
    >
      <p className="text-xs font-semibold">
        Subir evidencia del resultado (portafolio público)
      </p>
      <input
        required
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
        placeholder="Ej. Cambio de llave angular y prueba de presión sin fuga."
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
      />
      <input
        type="file"
        accept="image/*"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) setPhoto(await compressToDataUrl(f));
        }}
        className="block w-full text-[11px] file:mr-2 file:rounded-md file:border-0 file:bg-[var(--accent-soft)] file:px-2.5 file:py-1 file:font-semibold file:text-[var(--accent)]"
      />
      <label className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
        <input
          type="checkbox"
          checked={publicPortfolio}
          onChange={(e) => setPublicPortfolio(e.target.checked)}
        />
        Mostrar en mi portafolio público (sin exponer nombre ni dirección)
      </label>
      {error && (
        <p className="text-xs text-red-600 dark:text-red-300">{error}</p>
      )}
      <button
        type="submit"
        disabled={saving}
        className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
      >
        {saving ? "Guardando..." : "Guardar evidencia"}
      </button>
    </form>
  );
}
