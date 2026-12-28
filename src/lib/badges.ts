import { getBackendClient } from "@/lib/backend";

export interface BadgeDefinition {
  code: string;
  name: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  min_marks: number;
  min_rating: number;
}

export interface BadgeProgress {
  jober_id: string;
  display_name: string;
  badge_code: string;
  marks: number;
  avg_rating: number;
  status: string | null;
  removed_by_admin: boolean;
}

/** Todas las medallas en su orden, incluidas las desactivadas. */
export async function loadBadges(): Promise<BadgeDefinition[]> {
  const { data, error } = await getBackendClient()
    .from("badge_definitions")
    .select(
      "code, name, description, sort_order, is_active, min_marks, min_rating",
    )
    .order("sort_order")
    .order("name");
  if (error) throw new Error("No se pudieron cargar las medallas.");
  return (data ?? []) as BadgeDefinition[];
}

export const jobsCount = (n: number) => `${n} ${n === 1 ? "trabajo" : "trabajos"}`;

export const requirementLabel = (b: BadgeDefinition) =>
  `${jobsCount(b.min_marks)} en que el Cliente la marque y promedio de ${Number(b.min_rating).toFixed(1)} ★ o más`;
