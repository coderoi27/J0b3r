"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { getBackendClient } from "@/lib/backend";
import {
  type BadgeDefinition,
  type BadgeProgress,
  jobsCount,
  loadBadges,
  requirementLabel,
} from "@/lib/badges";

interface BadgeAction {
  id: string;
  jober_id: string;
  badge_code: string;
  action: "REMOVED" | "RESTORED";
  reason: string;
  created_at: string;
}

const FIELD =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm";
const PRIMARY =
  "rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60";
const SECONDARY =
  "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60";

const codeFrom = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40);

async function fetchAll() {
  const backend = getBackendClient();
  const [badges, progress, actions] = await Promise.all([
    loadBadges(),
    backend.rpc("badge_progress"),
    backend
      .from("badge_actions")
      .select("id, jober_id, badge_code, action, reason, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  const error = progress.error ?? actions.error;
  if (error) throw new Error(error.message);
  return {
    badges,
    progress: (progress.data ?? []) as BadgeProgress[],
    actions: (actions.data ?? []) as BadgeAction[],
  };
}

interface BadgeFormProps {
  badge?: BadgeDefinition;
  nextOrder: number;
  onSaved: (message: string) => Promise<void>;
  onCancel: () => void;
}

function BadgeForm({ badge, nextOrder, onSaved, onCancel }: BadgeFormProps) {
  const id = useId();
  const [name, setName] = useState(badge?.name ?? "");
  const [description, setDescription] = useState(badge?.description ?? "");
  const [marks, setMarks] = useState(String(badge?.min_marks ?? 3));
  const [rating, setRating] = useState(String(badge?.min_rating ?? 4));
  const [order, setOrder] = useState(String(badge?.sort_order ?? nextOrder));
  const [active, setActive] = useState(badge?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const values = {
      name: name.trim(),
      description: description.trim(),
      min_marks: Number(marks),
      min_rating: Number(rating),
      sort_order: Number(order),
      is_active: active,
    };
    try {
      const table = getBackendClient().from("badge_definitions");
      const { error: saveErr } = badge
        ? await table.update(values).eq("code", badge.code)
        : await table.insert({ ...values, code: codeFrom(name) });
      if (saveErr) {
        setError(
          saveErr.code === "23505"
            ? "Ya existe una medalla con ese nombre."
            : saveErr.message,
        );
        return;
      }
      await onSaved(`Medalla «${values.name}» guardada.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la medalla.");
    } finally {
      setBusy(false);
    }
  }

  const number = (
    key: string,
    label: string,
    value: string,
    set: (v: string) => void,
    limits: { min: number; max: number; step: number },
  ) => (
    <div>
      <label htmlFor={`${id}-${key}`} className="mb-1 block text-xs font-semibold">
        {label}
      </label>
      <input
        id={`${id}-${key}`}
        type="number"
        required
        {...limits}
        value={value}
        onChange={(e) => set(e.target.value)}
        className={FIELD}
      />
    </div>
  );

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-lg border border-[var(--accent)]/40 bg-[var(--bg)] p-4"
    >
      <div>
        <label htmlFor={`${id}-name`} className="mb-1 block text-xs font-semibold">
          Nombre
        </label>
        <input
          id={`${id}-name`}
          required
          minLength={2}
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor={`${id}-description`} className="mb-1 block text-xs font-semibold">
          Descripción
        </label>
        <input
          id={`${id}-description`}
          required
          maxLength={200}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={FIELD}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {number("marks", "Trabajos necesarios", marks, setMarks, { min: 1, max: 100, step: 1 })}
        {number("rating", "Promedio mínimo (★)", rating, setRating, { min: 1, max: 5, step: 0.1 })}
        {number("order", "Orden", order, setOrder, { min: 0, max: 1000, step: 1 })}
      </div>
      <label className="flex items-center gap-2 text-xs font-medium">
        <input
          type="checkbox"
          checked={active}
          onChange={(e) => setActive(e.target.checked)}
        />
        Activa: se puede marcar en reseñas y aparece en los perfiles
      </label>
      {badge && (
        <p className="text-xs text-[var(--text-muted)]">
          Si cambias los requisitos, se recalcula quién tiene la medalla al guardar.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={PRIMARY}>
          {busy ? "Guardando..." : "Guardar"}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={SECONDARY}>
          Volver
        </button>
      </div>
    </form>
  );
}

interface HolderRowProps {
  row: BadgeProgress;
  badge?: BadgeDefinition;
  onSaved: (message: string) => Promise<void>;
}

function HolderRow({ row, badge, onSaved }: HolderRowProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const has = row.status === "ACTIVE";
  const name = badge?.name ?? row.badge_code;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error: rpcErr } = await getBackendClient().rpc("moderate_badge", {
        p_jober_id: row.jober_id,
        p_badge_code: row.badge_code,
        p_remove: has,
        p_reason: reason.trim(),
      });
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setOpen(false);
      setReason("");
      await onSaved(has ? `Medalla «${name}» retirada.` : `Medalla «${name}» devuelta a las reglas.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el cambio.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">
            {row.display_name} · {name}
          </p>
          <p className="text-[var(--text-muted)]">
            {has ? "La tiene" : row.removed_by_admin ? "Retirada por Admin" : "Aún no la tiene"}:{" "}
            marcada en {jobsCount(row.marks)}
            {badge ? ` de ${badge.min_marks}` : ""}, promedio{" "}
            {Number(row.avg_rating).toFixed(1)} ★
            {badge ? ` (mínimo ${Number(badge.min_rating).toFixed(1)})` : ""}
          </p>
        </div>
        {(has || row.removed_by_admin) && !open && (
          <button type="button" onClick={() => setOpen(true)} className={SECONDARY}>
            {has ? "Quitar" : "Devolver"}
          </button>
        )}
      </div>
      {open && (
        <form onSubmit={handleSubmit} className="space-y-2">
          <label htmlFor={id} className="block font-semibold">
            Motivo{has ? " (el Jober lo verá)" : ""}
          </label>
          <input
            id={id}
            required
            minLength={10}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={FIELD}
          />
          {error && (
            <p role="alert" className="text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={PRIMARY}>
              {has ? "Quitar medalla" : "Devolver medalla"}
            </button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)} className={SECONDARY}>
              Volver
            </button>
          </div>
        </form>
      )}
    </li>
  );
}

/** Gestión de medallas: reglas, quién las tiene y por qué. */
export function BadgesAdmin({ onNotice }: { onNotice: (message: string) => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchAll>> | null>(null);
  const [status, setStatus] = useState("Cargando medallas...");
  const [editing, setEditing] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetchAll().then(setData, (err: unknown) =>
        setStatus(err instanceof Error ? err.message : "No se pudieron cargar las medallas."),
      ),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  if (!data) {
    return (
      <p role="status" className="text-sm text-[var(--text-muted)]">
        {status}
      </p>
    );
  }

  const { badges, progress, actions } = data;
  const nextOrder = Math.max(0, ...badges.map((b) => b.sort_order)) + 1;
  const badgeOf = (code: string) => badges.find((b) => b.code === code);
  const joberOf = (jober: string) =>
    progress.find((p) => p.jober_id === jober)?.display_name ?? "Jober";
  const saved = async (message: string) => {
    setEditing(null);
    onNotice(message);
    await load();
  };
  const card = "rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3";

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Medallas y requisitos</h2>
          {editing !== "new" && (
            <button type="button" onClick={() => setEditing("new")} className={PRIMARY}>
              + Nueva medalla
            </button>
          )}
        </div>
        {editing === "new" && (
          <BadgeForm nextOrder={nextOrder} onSaved={saved} onCancel={() => setEditing(null)} />
        )}
        {badges.map((b) =>
          editing === b.code ? (
            <BadgeForm
              key={b.code}
              badge={b}
              nextOrder={nextOrder}
              onSaved={saved}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <div
              key={b.code}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {b.name}
                  {!b.is_active && (
                    <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">
                      Desactivada
                    </span>
                  )}
                </p>
                <p>{b.description}</p>
                <p className="text-[var(--text-muted)]">Requiere {requirementLabel(b)}.</p>
              </div>
              <button type="button" onClick={() => setEditing(b.code)} className={SECONDARY}>
                Editar
              </button>
            </div>
          ),
        )}
      </section>

      <section className={card}>
        <h2 className="font-semibold">Quién las tiene y por qué</h2>
        {progress.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">
            Ningún Jober tiene marcas todavía.
          </p>
        ) : (
          <ul className="space-y-2">
            {progress.map((row) => (
              <HolderRow
                key={`${row.jober_id}-${row.badge_code}`}
                row={row}
                badge={badgeOf(row.badge_code)}
                onSaved={saved}
              />
            ))}
          </ul>
        )}
      </section>

      {actions.length > 0 && (
        <section className={card}>
          <h2 className="font-semibold">Registro de cambios manuales</h2>
          <ul className="space-y-1.5 text-xs">
            {actions.map((a) => (
              <li key={a.id}>
                <strong>{a.action === "REMOVED" ? "Quitada" : "Devuelta"}</strong> ·{" "}
                {badgeOf(a.badge_code)?.name ?? a.badge_code} · {joberOf(a.jober_id)} ·{" "}
                {new Date(a.created_at).toLocaleString("es-MX", { timeZone: "America/Mexico_City" })}
                : {a.reason}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
