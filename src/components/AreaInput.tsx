"use client";

import { useEffect, useState } from "react";
import { normalize } from "@/lib/address";
import { loadServiceAreas, type ServiceArea } from "@/lib/areas";

interface AreaInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  className: string;
}

const key = (text: string) => normalize(text).replaceAll(".", "");

/** Alcaldía o municipio con sugerencias del catálogo. El servidor decide si hay cobertura. */
export function AreaInput({ id, value, onChange, className }: AreaInputProps) {
  const [areas, setAreas] = useState<ServiceArea[]>([]);

  useEffect(() => {
    // Sin catálogo se puede escribir igual.
    loadServiceAreas().then(setAreas, () => {});
  }, []);

  return (
    <>
      <input
        id={id}
        list={`${id}-options`}
        required
        maxLength={120}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          // "gustavo a madero" queda como "Gustavo A. Madero".
          const match = areas.find((a) => key(a.name) === key(value));
          if (match) onChange(match.name);
        }}
        placeholder="Ej. Cuauhtémoc"
        className={className}
      />
      <datalist id={`${id}-options`}>
        {areas.map((a) => (
          <option key={a.id} value={a.name}>
            {a.city}
          </option>
        ))}
      </datalist>
    </>
  );
}
