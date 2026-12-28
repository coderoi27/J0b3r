"use client";

import { useEffect, useRef, useState } from "react";

interface PinMapProps {
  lat: number;
  lng: number;
  onMove: (lat: number, lng: number) => void;
}

/** Mapa con un pin que se arrastra. Para mostrar otra dirección, cambia su `key`. */
export function PinMap({ lat, lng, onMove }: PinMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  // Mover el pin no debe volver a crear el mapa.
  const [start] = useState({ lat, lng });

  useEffect(() => {
    const maps = window.google?.maps;
    if (!containerRef.current || !maps?.Map || !maps.Marker) return;
    const map = new maps.Map(containerRef.current, {
      center: start,
      zoom: 17,
      disableDefaultUI: true,
      zoomControl: true,
      gestureHandling: "cooperative",
    });
    const marker = new maps.Marker({
      position: start,
      map,
      draggable: true,
      title: "Arrastra el pin hasta tu puerta",
    });
    marker.addListener("dragend", () => {
      const position = marker.getPosition();
      if (position) onMove(position.lat(), position.lng());
    });
  }, [start, onMove]);

  return (
    <div
      ref={containerRef}
      className="h-48 w-full overflow-hidden rounded-lg border border-[var(--border)]"
    />
  );
}
