"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { PinMap } from "@/components/PinMap";
import {
  ADDRESS_LABELS,
  type AddressLabel,
  type SavedAddress,
  getAlcaldia,
  getColonia,
} from "@/lib/address";
import { getBackendClient } from "@/lib/backend";
import {
  type AddressSuggestion,
  type FoundAddress,
  createAddressSearch,
  findAddressAt,
  loadGoogleMaps,
} from "@/lib/google-maps";

interface AddressFormProps {
  initial?: SavedAddress;
  onSaved: (id: string) => Promise<void> | void;
  onCancel?: () => void;
}

interface Picked {
  placeId: string | null;
  formattedAddress: string;
  lat: number | null;
  lng: number | null;
}

const INPUT =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm";
const SEARCH_DELAY_MS = 300;

export function AddressForm({ initial, onSaved, onCancel }: AddressFormProps) {
  const id = useId();
  const [label, setLabel] = useState<AddressLabel>(initial?.label ?? "HOME");
  const [name, setName] = useState(initial?.name ?? "");
  const [query, setQuery] = useState(initial?.formatted_address ?? "");
  const [picked, setPicked] = useState<Picked | null>(
    initial
      ? {
          placeId: initial.place_id,
          formattedAddress: initial.formatted_address,
          lat: initial.lat,
          lng: initial.lng,
        }
      : null,
  );
  const [colonia, setColonia] = useState(initial?.colonia ?? "");
  const [alcaldia, setAlcaldia] = useState(initial?.alcaldia ?? "");
  // Google no siempre indica colonia o alcaldía; solo entonces se piden.
  const [askZone, setAskZone] = useState(false);
  const [unit, setUnit] = useState(initial?.unit ?? "");
  const [notes, setNotes] = useState(initial?.access_notes ?? "");

  const [maps, setMaps] = useState<"loading" | "ready" | "failed">("loading");
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [hint, setHint] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const searchRef = useRef<ReturnType<typeof createAddressSearch> | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Descarta respuestas que llegan después de que cambió la búsqueda.
  const turnRef = useRef(0);

  useEffect(() => {
    loadGoogleMaps().then((ok) => setMaps(ok ? "ready" : "failed"));
    return () => clearTimeout(timerRef.current);
  }, []);

  const manual = maps === "failed";
  const showZone = manual || askZone;

  function handleQueryChange(value: string) {
    setQuery(value);
    setPicked(null);
    setAskZone(false);
    setHint(null);
    setError(null);
    setActive(-1);
    clearTimeout(timerRef.current);
    const turn = ++turnRef.current;
    if (maps !== "ready" || value.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    timerRef.current = setTimeout(async () => {
      try {
        searchRef.current ??= createAddressSearch();
        const search = await searchRef.current;
        const found = await search(value.trim());
        if (turn !== turnRef.current) return;
        setSuggestions(found);
        if (found.length === 0) {
          setHint("Sin resultados. Prueba con calle, número y colonia.");
        }
      } catch {
        if (turn !== turnRef.current) return;
        searchRef.current = null;
        setSuggestions([]);
        setMaps("failed");
      }
    }, SEARCH_DELAY_MS);
  }

  function applyFound(found: FoundAddress) {
    const foundColonia = getColonia(found.components);
    const foundAlcaldia = getAlcaldia(found.components, found.formattedAddress);
    setPicked(found);
    setQuery(found.formattedAddress);
    setColonia(foundColonia);
    setAlcaldia(foundAlcaldia);
    setAskZone(!foundColonia || !foundAlcaldia);
    setHint(
      found.isPrecise
        ? null
        : "Esta dirección no tiene número. Si lo conoces, búscala con número o anótalo en Referencias.",
    );
  }

  async function handlePick(suggestion: AddressSuggestion) {
    const turn = ++turnRef.current;
    clearTimeout(timerRef.current);
    setSuggestions([]);
    setActive(-1);
    setQuery([suggestion.main, suggestion.secondary].filter(Boolean).join(", "));
    // Al elegir termina la sesión de búsqueda de Google.
    searchRef.current = null;
    try {
      const found = await suggestion.resolve();
      if (turn === turnRef.current) applyFound(found);
    } catch {
      if (turn === turnRef.current) {
        setError("No pudimos abrir esa dirección. Elígela otra vez.");
      }
    }
  }

  function handleSearchKey(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (suggestions[active]) handlePick(suggestions[active]);
    } else if (e.key === "Escape") {
      setSuggestions([]);
    } else if (
      (e.key === "ArrowDown" || e.key === "ArrowUp") &&
      suggestions.length > 0
    ) {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) =>
        i < 0 && step < 0
          ? suggestions.length - 1
          : (i + step + suggestions.length) % suggestions.length,
      );
    }
  }

  function handleUseMyLocation() {
    if (!navigator.geolocation) {
      setHint("Tu navegador no permite detectar la ubicación.");
      return;
    }
    const turn = ++turnRef.current;
    clearTimeout(timerRef.current);
    setSuggestions([]);
    setLocating(true);
    setHint(null);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const found = await findAddressAt({
            lat: coords.latitude,
            lng: coords.longitude,
          });
          if (turn === turnRef.current) applyFound(found);
        } catch {
          setHint("No encontramos la dirección. Escríbela en el buscador.");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setHint("No tenemos permiso para ver tu ubicación. Escribe tu dirección.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  const handlePinMove = useCallback((lat: number, lng: number) => {
    setPicked((p) => p && { ...p, lat, lng });
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const address: Picked | null =
      picked ??
      (manual
        ? { placeId: null, formattedAddress: query, lat: null, lng: null }
        : null);
    if (!address) {
      setError("Elige tu dirección de la lista.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const { data, error: rpcErr } = await getBackendClient().rpc(
        "save_address",
        {
          p_label: label,
          p_name: label === "OTHER" ? name.trim() : null,
          p_formatted_address: address.formattedAddress.trim(),
          p_colonia: colonia.trim(),
          p_alcaldia: alcaldia.trim(),
          p_unit: unit.trim(),
          p_access_notes: notes.trim(),
          p_lat: address.lat,
          p_lng: address.lng,
          p_place_id: address.placeId,
          p_address_id: initial?.id ?? null,
        },
      );
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      await onSaved(data as string);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar la dirección.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo">
        {(Object.keys(ADDRESS_LABELS) as AddressLabel[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={label === key}
            onClick={() => setLabel(key)}
            className={`rounded-full border px-4 py-2 text-xs font-semibold cursor-pointer ${
              label === key
                ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                : "border-[var(--border)] bg-[var(--surface)]"
            }`}
          >
            {ADDRESS_LABELS[key]}
          </button>
        ))}
      </div>

      {label === "OTHER" && (
        <div>
          <label htmlFor={`${id}-name`} className="block text-sm font-medium mb-1">
            Nombre
          </label>
          <input
            id={`${id}-name`}
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Casa de mamá"
            className={INPUT}
          />
        </div>
      )}

      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <label htmlFor={`${id}-search`} className="block text-sm font-medium">
            Dirección
          </label>
          {!manual && (
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={locating || maps !== "ready"}
              className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer disabled:opacity-60"
            >
              {locating ? "Detectando..." : "Usar mi ubicación"}
            </button>
          )}
        </div>
        <div className="relative">
          <input
            id={`${id}-search`}
            required
            maxLength={300}
            autoComplete="off"
            role="combobox"
            aria-expanded={suggestions.length > 0}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${id}-option-${active}` : undefined}
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={handleSearchKey}
            placeholder="Calle y número, ej. Ezequiel 18"
            className={INPUT}
          />
          {suggestions.length > 0 && (
            <div className="absolute z-30 mt-1 w-full overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-lg">
              <ul id={`${id}-list`} role="listbox" aria-label="Direcciones encontradas">
                {suggestions.map((s, i) => (
                  <li
                    key={s.placeId}
                    id={`${id}-option-${i}`}
                    role="option"
                    aria-selected={i === active}
                    onClick={() => handlePick(s)}
                    className={`cursor-pointer px-4 py-2.5 hover:bg-[var(--accent-soft)] ${
                      i === active ? "bg-[var(--accent-soft)]" : ""
                    }`}
                  >
                    <span className="block text-sm font-semibold">{s.main}</span>
                    <span className="block text-xs text-[var(--text-muted)]">
                      {s.secondary}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="px-4 py-1.5 text-right text-[11px] text-[var(--text-muted)]">
                Google Maps
              </p>
            </div>
          )}
        </div>
        {manual && (
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            El buscador no está disponible. Escribe la dirección completa.
          </p>
        )}
        {hint && (
          <p role="status" className="mt-1 text-xs text-[var(--text-muted)]">
            {hint}
          </p>
        )}
      </div>

      {maps === "ready" && picked?.lat != null && picked.lng != null && (
        <div className="space-y-1.5">
          <PinMap
            key={picked.placeId ?? picked.formattedAddress}
            lat={picked.lat}
            lng={picked.lng}
            onMove={handlePinMove}
          />
          <p className="text-xs text-[var(--text-muted)]">
            {colonia && alcaldia ? `${colonia}, ${alcaldia}. ` : ""}Arrastra el
            pin si tu puerta está en otro punto.
          </p>
        </div>
      )}

      {showZone && (
        <div className="space-y-2">
          {!manual && (
            <p className="text-xs text-[var(--text-muted)]">
              Google no indicó todos los datos. Complétalos una sola vez.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={`${id}-colonia`} className="block text-sm font-medium mb-1">
                Colonia
              </label>
              <input
                id={`${id}-colonia`}
                required
                maxLength={120}
                value={colonia}
                onChange={(e) => setColonia(e.target.value)}
                className={INPUT}
              />
            </div>
            <div>
              <label htmlFor={`${id}-alcaldia`} className="block text-sm font-medium mb-1">
                Alcaldía o municipio
              </label>
              <input
                id={`${id}-alcaldia`}
                required
                maxLength={120}
                value={alcaldia}
                onChange={(e) => setAlcaldia(e.target.value)}
                className={INPUT}
              />
            </div>
          </div>
        </div>
      )}

      <div>
        <label htmlFor={`${id}-unit`} className="block text-sm font-medium mb-1">
          Interior, piso o depto. (opcional)
        </label>
        <input
          id={`${id}-unit`}
          maxLength={60}
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          placeholder="Ej. Int. 4, piso 2"
          className={INPUT}
        />
      </div>
      <div>
        <label htmlFor={`${id}-notes`} className="block text-sm font-medium mb-1">
          Referencias (opcional)
        </label>
        <textarea
          id={`${id}-notes`}
          rows={2}
          maxLength={300}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Entre calles, color de fachada, cómo entrar..."
          className={INPUT}
        />
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          El Jober verá la dirección y estos datos solo cuando aceptes su
          propuesta.
        </p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-300">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] cursor-pointer disabled:opacity-60"
        >
          {saving ? "Guardando..." : "Guardar dirección"}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[var(--border)] px-4 py-2.5 text-sm font-medium cursor-pointer"
          >
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
