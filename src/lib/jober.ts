export interface JoberSummary {
  id: string;
  display_name: string;
  avg_rating: number;
  rating_count: number;
  completed_jobs: number;
  colonia: string | null;
  alcaldia: string | null;
}

export const JOBER_SUMMARY_COLUMNS =
  "id, display_name, avg_rating, rating_count, completed_jobs, colonia, alcaldia";

export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
}

// Sin reseñas no hay promedio que mostrar: nunca "0.0 estrellas".
export function ratingLabel(jober: JoberSummary): string {
  if (jober.rating_count === 0) return "Nuevo en Jober";
  const noun = jober.rating_count === 1 ? "reseña" : "reseñas";
  return `★ ${Number(jober.avg_rating).toFixed(1)} (${jober.rating_count} ${noun})`;
}

export function jobsLabel(jober: JoberSummary): string {
  return jober.completed_jobs === 1
    ? "1 trabajo completado"
    : `${jober.completed_jobs} trabajos completados`;
}

export function zoneLabel(jober: JoberSummary): string {
  return (
    [jober.colonia, jober.alcaldia].filter(Boolean).join(", ") ||
    "Zona sin indicar"
  );
}
