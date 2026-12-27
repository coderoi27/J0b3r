"use client";

import { useEffect, useRef, useState } from "react";

export interface MapStorePoint {
  id: string;
  name: string;
  colonia: string;
  alcaldia: string;
  lat: number | null;
  lng: number | null;
  avg_rating: number;
  is_claimed?: boolean;
}

interface StoresMapProps {
  stores: MapStorePoint[];
}

export function StoresMap({ stores }: StoresMapProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);

  const validStores = stores.filter(
    (s) => typeof s.lat === "number" && typeof s.lng === "number",
  );

  useEffect(() => {
    if (!apiKey) return;
    if (window.google?.maps) {
      setReady(true);
      return;
    }
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey,
    )}&libraries=places&language=es&region=MX`;
    script.async = true;
    script.defer = true;
    script.onload = () => setReady(Boolean(window.google?.maps));
    document.head.appendChild(script);
  }, [apiKey]);

  useEffect(() => {
    if (!ready || !containerRef.current || !window.google?.maps?.Map) return;
    const Maps = window.google.maps;
    const MapCtor = Maps.Map;
    if (!MapCtor) return;
    const center =
      validStores.length > 0
        ? { lat: validStores[0].lat!, lng: validStores[0].lng! }
        : { lat: 19.4326, lng: -99.1332 };

    const map = new MapCtor(containerRef.current, {
      center,
      zoom: 12,
      disableDefaultUI: false,
      mapTypeControl: false,
      streetViewControl: false,
    });

    if (Maps.Marker) {
      for (const s of validStores) {
        new Maps.Marker({
          position: { lat: s.lat!, lng: s.lng! },
          map,
          title: `${s.name} · ${s.colonia} (★ ${Number(s.avg_rating).toFixed(1)})`,
        });
      }
    }
  }, [ready, validStores]);

  if (!apiKey) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--text-muted)]">
        Configura <code>NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> para ver el mapa
        interactivo de tiendas.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        className="h-96 w-full rounded-xl border border-[var(--border)] overflow-hidden"
      />
      <p className="text-xs text-[var(--text-muted)]">
        Mostrando <strong>{validStores.length}</strong> tienda(s) con ubicación
        en el mapa.
      </p>
    </div>
  );
}
