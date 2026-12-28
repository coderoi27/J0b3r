export interface AddressComponent {
  long_name: string;
  types: string[];
}

const CDMX_ALCALDIAS = [
  "Álvaro Obregón",
  "Azcapotzalco",
  "Benito Juárez",
  "Coyoacán",
  "Cuajimalpa de Morelos",
  "Cuauhtémoc",
  "Gustavo A. Madero",
  "Iztacalco",
  "Iztapalapa",
  "La Magdalena Contreras",
  "Miguel Hidalgo",
  "Milpa Alta",
  "Tláhuac",
  "Tlalpan",
  "Venustiano Carranza",
  "Xochimilco",
];

export const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

/**
 * Alcaldía (CDMX) o municipio de una respuesta del Geocoder de Google.
 * Devuelve "" si no se puede saber: es mejor pedirla que inventarla.
 */
export function getAlcaldia(
  components: AddressComponent[] = [],
  formattedAddress = "",
): string {
  const byType = (type: string) =>
    components.find((c) => c.types.includes(type))?.long_name ?? "";

  const isCdmx =
    normalize(byType("administrative_area_level_1")) === "ciudad de mexico";

  if (!isCdmx) {
    return (
      byType("administrative_area_level_2") ||
      byType("administrative_area_level_3") ||
      byType("locality")
    );
  }

  const level3 = byType("administrative_area_level_3");
  if (level3) return level3;

  // Google a veces omite el componente, pero la incluye en el texto:
  // "…, Granada, Miguel Hidalgo, 11529 Ciudad de México, CDMX, México".
  const found = formattedAddress
    .split(",")
    .map((part) =>
      CDMX_ALCALDIAS.find((name) => normalize(name) === normalize(part)),
    )
    .filter((name) => name !== undefined);
  const last = found.at(-1);
  if (!last) return "";

  // Hay colonias que se llaman como una alcaldía. Si el nombre solo aparece
  // una vez y es el de la colonia, no sabemos cuál es la alcaldía.
  const isColonia = components.some(
    (c) =>
      (c.types.includes("sublocality") || c.types.includes("neighborhood")) &&
      normalize(c.long_name) === normalize(last),
  );
  return isColonia && found.length === 1 ? "" : last;
}

/** Colonia: Google pone a veces un "neighborhood" suelto ("Col") antes de la colonia real. */
export function getColonia(components: AddressComponent[] = []): string {
  for (const type of ["sublocality_level_1", "sublocality", "neighborhood"]) {
    const found = components.find((c) => c.types.includes(type));
    if (found) return found.long_name;
  }
  return "";
}

export type AddressLabel = "HOME" | "WORK" | "OTHER";

export interface SavedAddress {
  id: string;
  label: AddressLabel;
  name: string | null;
  formatted_address: string;
  colonia: string;
  alcaldia: string;
  unit: string | null;
  access_notes: string | null;
  lat: number | null;
  lng: number | null;
  place_id: string | null;
  is_default: boolean;
}

export const SAVED_ADDRESS_COLUMNS =
  "id, label, name, formatted_address, colonia, alcaldia, unit, access_notes, lat, lng, place_id, is_default";

export const ADDRESS_LABELS: Record<AddressLabel, string> = {
  HOME: "Casa",
  WORK: "Trabajo",
  OTHER: "Otro",
};

export const addressTitle = (a: Pick<SavedAddress, "label" | "name">) =>
  (a.label === "OTHER" && a.name) || ADDRESS_LABELS[a.label];

/** "Ezequiel 18, Guadalupe Tepeyac": lo que cabe en una tarjeta. */
export const shortAddress = (
  a: Pick<SavedAddress, "formatted_address" | "colonia">,
) => {
  const street = a.formatted_address.split(",")[0].trim();
  return street === a.colonia ? street : `${street}, ${a.colonia}`;
};
