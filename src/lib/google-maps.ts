import type { AddressComponent } from "@/lib/address";

interface LatLng {
  lat: number;
  lng: number;
}

interface GoogleMarker {
  getPosition: () => { lat: () => number; lng: () => number } | null;
  addListener: (event: string, handler: () => void) => void;
}

interface GooglePlace {
  id: string;
  formattedAddress?: string | null;
  location?: { lat: () => number; lng: () => number } | null;
  addressComponents?: Array<{ longText: string | null; types: string[] }>;
  fetchFields: (req: { fields: string[] }) => Promise<unknown>;
}

interface PlacePrediction {
  placeId: string;
  types: string[];
  mainText: { text: string } | null;
  secondaryText: { text: string } | null;
  toPlace: () => GooglePlace;
}

interface PlacesLibrary {
  AutocompleteSessionToken: new () => object;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions: (req: {
      input: string;
      includedRegionCodes: string[];
      language: string;
      sessionToken: object;
    }) => Promise<{
      suggestions: Array<{ placePrediction: PlacePrediction | null }>;
    }>;
  };
}

declare global {
  interface Window {
    google?: {
      maps?: {
        importLibrary?: (lib: string) => Promise<unknown>;
        Map?: new (el: HTMLElement, opts: Record<string, unknown>) => object;
        Marker?: new (opts: Record<string, unknown>) => GoogleMarker;
        Geocoder?: new () => {
          geocode: (req: { location: LatLng }) => Promise<{
            results?: Array<{
              place_id?: string;
              formatted_address?: string;
              address_components?: AddressComponent[];
            }>;
          }>;
        };
      };
    };
  }
}

let mapsScriptPromise: Promise<boolean> | null = null;

export function loadGoogleMaps(): Promise<boolean> {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!apiKey || typeof window === "undefined") return Promise.resolve(false);
  mapsScriptPromise ??= new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey,
    )}&libraries=places&language=es&region=MX`;
    script.async = true;
    script.onload = () => resolve(Boolean(window.google?.maps));
    script.onerror = () => {
      mapsScriptPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });
  return mapsScriptPromise;
}

export interface FoundAddress extends LatLng {
  placeId: string | null;
  formattedAddress: string;
  components: AddressComponent[];
  /** Tiene número, o es un lugar con nombre (plaza, hospital, escuela). */
  isPrecise: boolean;
}

export interface AddressSuggestion {
  placeId: string;
  main: string;
  secondary: string;
  resolve: () => Promise<FoundAddress>;
}

const hasNumber = (components: AddressComponent[]) =>
  components.some((c) => c.types.includes("street_number"));

const withoutCountry = (address: string) => address.replace(/, México$/, "");

/**
 * Una sesión agrupa lo que se escribe y la dirección elegida en un solo cobro.
 * Hay que crear otra después de elegir.
 */
export async function createAddressSearch() {
  const places = (await window.google?.maps?.importLibrary?.(
    "places",
  )) as PlacesLibrary;
  const sessionToken = new places.AutocompleteSessionToken();

  return async (input: string): Promise<AddressSuggestion[]> => {
    const { suggestions } =
      await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input,
        includedRegionCodes: ["mx"],
        language: "es",
        sessionToken,
      });
    return suggestions.flatMap(({ placePrediction: p }) =>
      p
        ? [
            {
              placeId: p.placeId,
              main: p.mainText?.text ?? "",
              secondary: p.secondaryText?.text ?? "",
              resolve: async () => {
                const place = p.toPlace();
                await place.fetchFields({
                  fields: ["addressComponents", "formattedAddress", "location"],
                });
                if (!place.location || !place.formattedAddress) {
                  throw new Error("Google no devolvió la dirección.");
                }
                const components = (place.addressComponents ?? []).map((c) => ({
                  long_name: c.longText ?? "",
                  types: c.types,
                }));
                const address = withoutCountry(place.formattedAddress);
                // La dirección de un lugar no trae su nombre, y sin él no se encuentra.
                const placeName = p.types.includes("establishment")
                  ? p.mainText?.text
                  : undefined;
                return {
                  placeId: place.id,
                  formattedAddress:
                    placeName && !address.startsWith(placeName)
                      ? `${placeName}, ${address}`
                      : address,
                  lat: place.location.lat(),
                  lng: place.location.lng(),
                  components,
                  isPrecise: Boolean(placeName) || hasNumber(components),
                };
              },
            },
          ]
        : [],
    );
  };
}

export async function findAddressAt(location: LatLng): Promise<FoundAddress> {
  const Geocoder = window.google?.maps?.Geocoder;
  if (!Geocoder) throw new Error("Google Maps no está disponible.");
  const top = (await new Geocoder().geocode({ location })).results?.[0];
  if (!top?.formatted_address) throw new Error("Sin dirección en ese punto.");
  return {
    ...location,
    placeId: top.place_id ?? null,
    formattedAddress: withoutCountry(top.formatted_address),
    components: top.address_components ?? [],
    isPrecise: hasNumber(top.address_components ?? []),
  };
}
