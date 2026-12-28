"use client";

import { useState } from "react";
import { AddressForm } from "@/components/AddressForm";
import { type SavedAddress, addressTitle, shortAddress } from "@/lib/address";
import { getBackendClient } from "@/lib/backend";

function AddressText({ address }: { address: SavedAddress }) {
  return (
    <span className="block min-w-0">
      <span className="block text-sm font-semibold">
        {addressTitle(address)}
        {address.is_default && (
          <span className="ml-2 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
            Principal
          </span>
        )}
      </span>
      <span className="block text-xs text-[var(--text-muted)] break-words">
        {shortAddress(address)}
        {address.unit ? ` · ${address.unit}` : ""}
      </span>
    </span>
  );
}

const CARD = "rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4";
const LINK =
  "py-1 text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer disabled:opacity-60";

interface AddressPickerProps {
  addresses: SavedAddress[];
  selected: SavedAddress | undefined;
  onSelect: (id: string) => void;
  onChanged: () => Promise<void>;
}

/** Para solicitar: muestra la dirección elegida y permite cambiarla o agregar otra. */
export function AddressPicker({
  addresses,
  selected,
  onSelect,
  onChanged,
}: AddressPickerProps) {
  const [mode, setMode] = useState<"card" | "list" | "new">("card");

  async function handleSaved(id: string) {
    await onChanged();
    onSelect(id);
    setMode("card");
  }

  if (!selected || mode === "new") {
    return (
      <div className={CARD}>
        <AddressForm
          onSaved={handleSaved}
          onCancel={selected ? () => setMode("list") : undefined}
        />
      </div>
    );
  }

  if (mode === "card") {
    return (
      <div className={`${CARD} flex items-center justify-between gap-3`}>
        <AddressText address={selected} />
        <button
          type="button"
          onClick={() => setMode("list")}
          className={`${LINK} shrink-0`}
        >
          Cambiar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {addresses.map((a) => (
        <button
          key={a.id}
          type="button"
          aria-pressed={a.id === selected.id}
          onClick={() => {
            onSelect(a.id);
            setMode("card");
          }}
          className={`block w-full rounded-xl border bg-[var(--surface)] p-4 text-left cursor-pointer hover:border-[var(--accent)] ${
            a.id === selected.id
              ? "border-[var(--accent)]"
              : "border-[var(--border)]"
          }`}
        >
          <AddressText address={a} />
        </button>
      ))}
      <button type="button" onClick={() => setMode("new")} className={LINK}>
        + Agregar dirección
      </button>
    </div>
  );
}

interface AddressBookProps {
  addresses: SavedAddress[];
  onChanged: () => Promise<void>;
}

/** Para el Perfil: administra las direcciones guardadas. */
export function AddressBook({ addresses, onChanged }: AddressBookProps) {
  // "new", o el id de la dirección que se edita.
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: "set_default_address" | "delete_address", id: string) {
    setBusy(true);
    setError(null);
    try {
      const { error: rpcErr } = await getBackendClient().rpc(fn, {
        p_address_id: id,
      });
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setDeleting(null);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaved() {
    await onChanged();
    setEditing(null);
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Mis direcciones</h2>
        {editing === null && (
          <button
            type="button"
            onClick={() => setEditing("new")}
            className="rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] cursor-pointer"
          >
            + Agregar
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-300">
          {error}
        </p>
      )}
      {editing === "new" && (
        <div className={CARD}>
          <AddressForm
            onSaved={handleSaved}
            onCancel={() => setEditing(null)}
          />
        </div>
      )}
      {addresses.length === 0 && editing === null && (
        <p className={`${CARD} text-sm text-[var(--text-muted)]`}>
          Aún no tienes direcciones. Agrega la primera para solicitar un Jober.
        </p>
      )}
      {addresses.map((a) => (
        <div key={a.id} className={`${CARD} space-y-2`}>
          {editing === a.id ? (
            <AddressForm
              initial={a}
              onSaved={handleSaved}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <>
              <AddressText address={a} />
              {deleting === a.id ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs">
                    ¿Borrar esta dirección? Tus solicitudes no cambian.
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => run("delete_address", a.id)}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                  >
                    Sí, borrar
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(null)}
                    className={LINK}
                  >
                    No, volver
                  </button>
                </div>
              ) : (
                editing === null && (
                  <div className="flex flex-wrap gap-4">
                    <button
                      type="button"
                      onClick={() => setEditing(a.id)}
                      className={LINK}
                    >
                      Editar
                    </button>
                    {!a.is_default && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => run("set_default_address", a.id)}
                        className={LINK}
                      >
                        Usar como principal
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleting(a.id)}
                      className="py-1 text-xs font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      Borrar
                    </button>
                  </div>
                )
              )}
            </>
          )}
        </div>
      ))}
    </section>
  );
}
