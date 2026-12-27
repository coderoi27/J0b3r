"use client";

import { useEffect, useRef, useState } from "react";

export interface SelectedLocation {
  exactAddress: string;
  colonia: string;
  alcaldia: string;
  lat: number | null;
  lng: number | null;
}

interface AddressPickerProps {
  onSelect: (loc: SelectedLocation) => void;
  defaultColonia?: string;
  defaultAlcaldia?: string;
}

interface PlacePrediction {
  placeId: string;
  text: string;
}

declare global {
  interface Window {
    google?: {
      maps?: {
        importLibrary?: (lib: string) => Promise<unknown>;
        Map?: new (
          el: HTMLElement,
          opts: Record<string, unknown>,
        ) => { setCenter: (c: { lat: number; lng: number }) => void };
        Marker?: new (opts: Record<string, unknown>) => {
          setPosition: (c: { lat: number; lng: number }) => void;
        };
        Geocoder?: new () => {
          geocode: (
            req: Record<string, unknown>,
          ) => Promise<{
            results?: Array<{
              formatted_address?: string;
              geometry?: {
                location?: { lat: () => number; lng: () => number };
              };
              address_components?: Array<{
                long_name: string;
                types: string[];
              }>;
            }>;
          }>;
        };
      };
    };
  }
}

let mapsScriptPromise: Promise<boolean> | null = null;

function loadGoogleMaps(apiKey: string): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.google?.maps) return Promise.resolve(true);
  if (mapsScriptPromise) return mapsScriptPromise;

  mapsScriptPromise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey,
    )}&libraries=places&language=es&region=MX`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(Boolean(window.google?.maps));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return mapsScriptPromise;
}

function extractMexicoParts(
  components?: Array<{ long_name: string; types: string[] }>,
) {
  let colonia = "";
  let alcaldia = "";
  if (!components) return { colonia, alcaldia };

  for (const c of components) {
    if (
      !colonia &&
      (c.types.includes("neighborhood") ||
        c.types.includes("sublocality_level_2") ||
        c.types.includes("sublocality_level_1"))
    ) {
      colonia = c.long_name;
    }
    if (
      !alcaldia &&
      (c.types.includes("administrative_area_level_3") ||
        c.types.includes("administrative_area_level_2") ||
        c.types.includes("sublocality"))
    ) {
      if (c.long_name !== colonia) {
        alcaldia = c.long_name;
      }
    }
  }
  if (!alcaldia) {
    const loc = components.find((c) => c.types.includes("locality"));
    if (loc) alcaldia = loc.long_name;
  }
  return { colonia, alcaldia };
}

export function AddressPicker({
  onSelect,
  defaultColonia = "",
  defaultAlcaldia = "",
}: AddressPickerProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";
  const [ready, setReady] = useState(false);
  const [query, setQuery] = useState("");
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [locating, setLocating] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<{
    setCenter: (c: { lat: number; lng: number }) => void;
  } | null>(null);
  const markerRef = useRef<{
    setPosition: (c: { lat: number; lng: number }) => void;
  } | null>(null);

  useEffect(() => {
    if (!apiKey) return;
    loadGoogleMaps(apiKey).then((ok) => setReady(ok));
  }, [apiKey]);

  useEffect(() => {
    if (!ready || !coords || !mapContainerRef.current || !window.google?.maps)
      return;
    const Maps = window.google.maps;
    if (!Maps.Map || !Maps.Marker) return;

    if (!mapRef.current) {
      mapRef.current = new Maps.Map(mapContainerRef.current, {
        center: coords,
        zoom: 16,
        disableDefaultUI: true,
        zoomControl: true,
      });
      markerRef.current = new Maps.Marker({
        position: coords,
        map: mapRef.current,
      });
    } else {
      mapRef.current.setCenter(coords);
      markerRef.current?.setPosition(coords);
    }
  }, [ready, coords]);

  async function handleSearchChange(value: string) {
    setQuery(value);
    setStatusNote(null);
    if (!ready || value.trim().length < 3) {
      setPredictions([]);
      return;
    }

    try {
      const placesLib = (await window.google?.maps?.importLibrary?.(
        "places",
      )) as {
        AutocompleteSuggestion?: {
          fetchAutocompleteSuggestions: (req: {
            input: string;
            includedRegionCodes?: string[];
            language?: string;
          }) => Promise<{
            suggestions?: Array<{
              placePrediction?: {
                placeId?: string;
                text?: { toString: () => string };
              };
            }>;
          }>;
        };
      };

      const res =
        await placesLib?.AutocompleteSuggestion?.fetchAutocompleteSuggestions({
          input: value,
          includedRegionCodes: ["mx"],
          language: "es",
        });

      const items: PlacePrediction[] = (res?.suggestions ?? [])
        .map((s) => ({
          placeId: s.placePrediction?.placeId ?? "",
          text: s.placePrediction?.text?.toString() ?? "",
        }))
        .filter((p) => p.placeId && p.text);

      setPredictions(items.slice(0, 5));
    } catch {
      setPredictions([]);
    }
  }

  async function handlePickPrediction(pred: PlacePrediction) {
    setPredictions([]);
    setQuery(pred.text);
    setStatusNote("Ubicación seleccionada");

    try {
      const Geocoder = window.google?.maps?.Geocoder;
      if (!Geocoder) {
        onSelect({
          exactAddress: pred.text,
          colonia: defaultColonia,
          alcaldia: defaultAlcaldia,
          lat: null,
          lng: null,
        });
        return;
      }
      const geo = new Geocoder();
      const { results } = await geo.geocode({ placeId: pred.placeId });
      const top = results?.[0];
      const lat = top?.geometry?.location?.lat() ?? null;
      const lng = top?.geometry?.location?.lng() ?? null;
      const parts = extractMexicoParts(top?.address_components);

      if (lat !== null && lng !== null) {
        setCoords({ lat, lng });
      }
      onSelect({
        exactAddress: top?.formatted_address ?? pred.text,
        colonia: parts.colonia || defaultColonia,
        alcaldia: parts.alcaldia || defaultAlcaldia,
        lat,
        lng,
      });
    } catch {
      onSelect({
        exactAddress: pred.text,
        colonia: defaultColonia,
        alcaldia: defaultAlcaldia,
        lat: null,
        lng: null,
      });
    }
  }

  function handleUseMyLocation() {
    if (!navigator.geolocation) {
      setStatusNote("Tu navegador no soporta geolocalización.");
      return;
    }
    setLocating(true);
    setStatusNote(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCoords({ lat, lng });

        try {
          const Geocoder = window.google?.maps?.Geocoder;
          if (ready && Geocoder) {
            const geo = new Geocoder();
            const { results } = await geo.geocode({ location: { lat, lng } });
            const top = results?.[0];
            const parts = extractMexicoParts(top?.address_components);
            const addr = top?.formatted_address ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
            setQuery(addr);
            onSelect({
              exactAddress: addr,
              colonia: parts.colonia || defaultColonia,
              alcaldia: parts.alcaldia || defaultAlcaldia,
              lat,
              lng,
            });
            setStatusNote("Ubicación detectada.");
          } else {
            onSelect({
              exactAddress: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
              colonia: defaultColonia,
              alcaldia: defaultAlcaldia,
              lat,
              lng,
            });
            setStatusNote("Coordenadas detectadas.");
          }
        } catch {
          setStatusNote("No se pudo obtener la dirección exacta.");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setStatusNote("Permiso de ubicación denegado.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  if (!apiKey) return null;

  return (
    <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold">
          Buscar dirección (Google Maps)
        </label>
        <button
          type="button"
          onClick={handleUseMyLocation}
          disabled={locating}
          className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer disabled:opacity-60"
        >
          {locating ? "Detectando..." : "Usar mi ubicación"}
        </button>
      </div>

      <div className="relative">
        <input
          value={query}
          onChange={(e) => handleSearchChange(e.target.value)}
          placeholder="Ej. Calle Martha 125, Guadalupe Tepeyac..."
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
        />
        {predictions.length > 0 && (
          <ul className="absolute z-30 mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-lg overflow-hidden">
            {predictions.map((p) => (
              <li key={p.placeId}>
                <button
                  type="button"
                  onClick={() => handlePickPrediction(p)}
                  className="w-full px-3 py-2 text-left text-xs hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
                >
                  {p.text}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {statusNote && (
        <p className="text-[11px] font-medium text-[var(--accent)]">
          {statusNote}
        </p>
      )}

      {coords && (
        <div
          ref={mapContainerRef}
          className="h-44 w-full overflow-hidden rounded-lg border border-[var(--border)]"
        />
      )}
    </div>
  );
}
