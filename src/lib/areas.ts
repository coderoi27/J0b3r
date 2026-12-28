import { getBackendClient } from "@/lib/backend";

export interface ServiceArea {
  id: string;
  city: string;
  name: string;
}

export async function loadServiceAreas(): Promise<ServiceArea[]> {
  const { data } = await getBackendClient()
    .from("service_areas")
    .select("id, city, name");
  // La base ordena "Álvaro" después de la Z.
  return ((data ?? []) as ServiceArea[]).sort(
    (a, b) =>
      a.city.localeCompare(b.city, "es") || a.name.localeCompare(b.name, "es"),
  );
}
