"use client";

import { useEffect, useState } from "react";
import { getBackendClient } from "@/lib/backend";
import { type BadgeDefinition, loadBadges } from "@/lib/badges";

const REQUESTER_TAG_OPTIONS = [
  { code: "GOOD_MANNER", label: "Buen trato" },
  { code: "ON_TIME_PAY", label: "Pago puntual" },
  { code: "CLEAR_INFO", label: "Información clara" },
] as const;

export interface ReviewRow {
  id: string;
  request_id: string;
  author_id: string;
  rating: number;
  comment: string;
  badge_tags: string[];
  is_published: boolean;
}

interface ReviewBoxProps {
  requestId: string;
  direction: "REQUESTER_TO_JOBER" | "JOBER_TO_REQUESTER";
  existingReview?: ReviewRow;
  onSubmitted: () => Promise<void> | void;
}

export function ReviewBox({
  requestId,
  direction,
  existingReview,
  onSubmitted,
}: ReviewBoxProps) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [badges, setBadges] = useState<BadgeDefinition[]>([]);
  const rateJober = direction === "REQUESTER_TO_JOBER";
  const needsBadges = rateJober && !existingReview;

  // Las medallas las define Admin; sin ellas aún se puede calificar.
  useEffect(() => {
    if (!needsBadges) return;
    let active = true;
    loadBadges().then(
      (rows) => active && setBadges(rows.filter((b) => b.is_active)),
      () => active && setError("No se cargaron las medallas. Recarga la página para marcarlas."),
    );
    return () => {
      active = false;
    };
  }, [needsBadges]);

  const options: readonly { code: string; label: string }[] = rateJober
    ? badges.map((b) => ({ code: b.code, label: b.name }))
    : REQUESTER_TAG_OPTIONS;

  function toggleTag(code: string) {
    setTags((prev) =>
      prev.includes(code) ? prev.filter((t) => t !== code) : [...prev, code],
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const backend = getBackendClient();
      const { error: rpcErr } = await backend.rpc("submit_review", {
        p_request_id: requestId,
        p_rating: rating,
        p_comment: comment.trim(),
        p_badge_tags: tags,
      });

      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }

      await onSubmitted();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar la reseña.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (existingReview) {
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs space-y-1">
        <p className="font-semibold text-[var(--accent)]">
          ✓ Tu reseña fue enviada ({existingReview.rating} ★)
        </p>
        <p className="text-[var(--text-muted)]">
          {existingReview.is_published
            ? "Reseña publicada (ambas partes calificaron)."
            : "Reseña ciega: se publicará cuando la otra parte también califique."}
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold">
          {direction === "REQUESTER_TO_JOBER"
            ? "Califica al Jober (reseña ciega)"
            : "Califica al Cliente (reseña ciega)"}
        </p>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => setRating(star)}
              className={`text-base cursor-pointer ${
                star <= rating ? "text-amber-500" : "text-[var(--border)]"
              }`}
              aria-label={`${star} estrellas`}
            >
              ★
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = tags.includes(opt.code);
          return (
            <button
              key={opt.code}
              type="button"
              onClick={() => toggleTag(opt.code)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      <textarea
        rows={2}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="Comparte cómo fue tu experiencia (opcional)..."
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
      />

      {error && (
        <p className="text-xs text-red-600 dark:text-red-300">{error}</p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
      >
        {submitting ? "Guardando..." : "Enviar reseña ciega"}
      </button>
    </form>
  );
}
