"use client";

import { useId, useState } from "react";
import { DURATIONS, durationLabel, inputLimits } from "@/lib/schedule";

const FIELD =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm";

interface StartFieldProps {
  value: string;
  onChange: (value: string) => void;
}

/** Fecha y hora de la cita, en hora del centro de México. */
export function StartField({ value, onChange }: StartFieldProps) {
  const id = useId();
  const [limits] = useState(() => inputLimits());
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold">
        Fecha y hora
      </label>
      <input
        id={id}
        type="datetime-local"
        required
        min={limits.min}
        max={limits.max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={FIELD}
      />
    </div>
  );
}

interface DurationFieldProps {
  value: number;
  onChange: (value: number) => void;
}

export function DurationField({ value, onChange }: DurationFieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold">
        Tiempo estimado
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={FIELD}
      >
        {DURATIONS.map((m) => (
          <option key={m} value={m}>
            {durationLabel(m)}
          </option>
        ))}
      </select>
    </div>
  );
}
