"use client";

import { useEffect, useState } from "react";
import { getBackendClient } from "@/lib/backend";
import {
  type BadgeDefinition,
  type BadgeProgress,
  loadBadges,
  requirementLabel,
} from "@/lib/badges";

/** Medallas del Jober: las que tiene y qué le falta para las demás. */
export function MyBadges({ joberId }: { joberId: string }) {
  const [badges, setBadges] = useState<BadgeDefinition[]>([]);
  const [progress, setProgress] = useState<BadgeProgress[]>([]);
  const [status, setStatus] = useState("Cargando medallas...");

  useEffect(() => {
    let active = true;
    Promise.all([
      loadBadges(),
      getBackendClient().rpc("badge_progress", { p_jober_id: joberId }),
    ]).then(
      ([defs, { data, error }]) => {
        if (!active) return;
        setBadges(defs.filter((b) => b.is_active));
        setProgress((data ?? []) as BadgeProgress[]);
        setStatus(error ? "No se pudieron cargar tus medallas." : "");
      },
      () => active && setStatus("No se pudieron cargar tus medallas."),
    );
    return () => {
      active = false;
    };
  }, [joberId]);

  const earned = progress.filter((p) => p.status === "ACTIVE").length;
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
        Mis medallas ({earned})
      </p>
      {status ? (
        <p role="status" className="text-xs text-[var(--text-muted)]">
          {status}
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {badges.map((b) => {
            const mine = progress.find((p) => p.badge_code === b.code);
            const marks = mine?.marks ?? 0;
            const has = mine?.status === "ACTIVE";
            return (
              <li
                key={b.code}
                className={`space-y-1.5 rounded-lg border p-3 text-xs ${
                  has
                    ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                    : "border-[var(--border)] bg-[var(--bg)]"
                }`}
              >
                <p className="flex justify-between gap-2 font-semibold">
                  <span>{b.name}</span>
                  <span className="shrink-0">
                    {has
                      ? "✓ Obtenida"
                      : mine?.removed_by_admin
                        ? "Retirada por Jober"
                        : `${Math.min(marks, b.min_marks)} de ${b.min_marks}`}
                  </span>
                </p>
                <p className="text-[var(--text-muted)]">
                  Requiere {requirementLabel(b)}.
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
