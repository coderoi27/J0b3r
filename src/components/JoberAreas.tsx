"use client";

import { useState } from "react";
import type { ServiceArea } from "@/lib/areas";
import { getBackendClient } from "@/lib/backend";

interface JoberAreasProps {
  joberId: string;
  areas: ServiceArea[];
  selected: string[];
  onChanged: () => Promise<void>;
}

/** Alcaldías y municipios donde trabaja el Jober: deciden qué reportes ve y le avisan. */
export function JoberAreas({ joberId, areas, selected, onChanged }: JoberAreasProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(areaId: string) {
    setSaving(true);
    setError(null);
    const table = getBackendClient().from("jober_service_areas");
    const { error: saveErr } = selected.includes(areaId)
      ? await table.delete().eq("jober_id", joberId).eq("service_area_id", areaId)
      : await table.insert({ jober_id: joberId, service_area_id: areaId });
    if (saveErr) setError("No se pudo guardar tu zona. Intenta de nuevo.");
    else await onChanged();
    setSaving(false);
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
      <div>
        <h2 className="text-sm font-semibold">
          Zonas donde trabajo ({selected.length})
        </h2>
        <p className="text-xs text-[var(--text-muted)]">
          Te avisaremos de solicitudes en estas alcaldías y municipios. Si un
          Cliente amplía su búsqueda, también verás las de esa ciudad.
        </p>
      </div>
      {[...new Set(areas.map((a) => a.city))].map((city) => (
        <fieldset key={city} disabled={saving} className="space-y-2">
          <legend className="text-xs font-semibold text-[var(--text-muted)]">
            {city}
          </legend>
          <div className="flex flex-wrap gap-2">
            {areas
              .filter((a) => a.city === city)
              .map((a) => {
                const active = selected.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggle(a.id)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition-colors ${
                      active
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)]"
                    }`}
                  >
                    {active ? "✓ " : ""}
                    {a.name}
                  </button>
                );
              })}
          </div>
        </fieldset>
      ))}
      {error && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
