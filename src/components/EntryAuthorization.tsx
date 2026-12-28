"use client";

import { useState } from "react";
import { getBackendClient } from "@/lib/backend";
import type { EntryAuthorization, EntryTerms } from "@/lib/job-records";
import { slotLabel } from "@/lib/schedule";

const PRIMARY =
  "rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60";
const SECONDARY =
  "rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60";

const DemoTag = () => (
  <span className="inline-block rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold">
    DEMO · sin validez legal
  </span>
);

const TermsBody = ({ body }: { body: string }) => (
  <ul className="list-disc space-y-1.5 pl-4 text-xs">
    {body.split("\n").map((line) => (
      <li key={line}>{line}</li>
    ))}
  </ul>
);

export interface EntryFacts {
  jober: string;
  job: string;
  when: string | null;
  address: string | null;
}

interface AuthorizeFormProps {
  terms: EntryTerms | null;
  facts: EntryFacts;
  submitLabel: string;
  /** Devuelve el mensaje de error, o null si se guardó. */
  onSubmit: (version: string) => Promise<string | null>;
  onCancel: () => void;
}

/** El Cliente lee a quién, para qué, dónde y cuándo, y autoriza de forma expresa. */
export function AuthorizeEntryForm({
  terms,
  facts,
  submitLabel,
  onSubmit,
  onCancel,
}: AuthorizeFormProps) {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!terms) {
    return (
      <p role="alert" className="text-xs text-red-700 dark:text-red-300">
        No se pudo cargar la autorización de ingreso. Recarga la página.
      </p>
    );
  }

  const rows = [
    ["Jober", facts.jober],
    ["Trabajo", facts.job],
    ["Fecha", facts.when ?? "La que acuerden aquí"],
    ["Domicilio", facts.address ?? "El de esta solicitud"],
  ];

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          setError(await onSubmit(terms.version));
        } catch (err) {
          setError(err instanceof Error ? err.message : "No se pudo guardar la autorización.");
        } finally {
          setBusy(false);
        }
      }}
      className="space-y-3 rounded-lg border border-[var(--accent)]/40 bg-[var(--surface)] p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{terms.title}</h3>
        <DemoTag />
      </div>
      <dl className="space-y-1 text-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="w-16 shrink-0 text-[var(--text-muted)]">{label}</dt>
            <dd className="min-w-0 break-words font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <TermsBody body={terms.body} />
      <label className="flex items-start gap-2 text-xs font-medium">
        <input
          type="checkbox"
          required
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
          className="mt-0.5"
        />
        Leí el texto y autorizo el ingreso.
      </label>
      {error && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !checked} className={PRIMARY}>
          {busy ? "Guardando..." : submitLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={SECONDARY}>
          Volver
        </button>
      </div>
    </form>
  );
}

const isLive = (a?: EntryAuthorization) => !!a && !a.revoked_at && !a.ended_at;

function history(a: EntryAuthorization): string {
  return [
    `Autorizada: ${slotLabel(a.granted_at)}`,
    a.activated_at && `Activada con PIN: ${slotLabel(a.activated_at)}`,
    a.ended_at && `Terminó: ${slotLabel(a.ended_at)}`,
    a.revoked_at && `Retirada: ${slotLabel(a.revoked_at)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

interface EntryBoxProps {
  role: "REQUESTER" | "JOBER";
  requestId: string;
  requestStatus: string;
  authorization?: EntryAuthorization;
  /** Solo para el Cliente. */
  terms?: EntryTerms | null;
  facts?: EntryFacts;
  onChanged: () => Promise<void>;
}

/** Estado de la autorización durante el trabajo. El Cliente puede retirarla o darla de nuevo. */
export function EntryBox({
  role,
  requestId,
  requestStatus,
  authorization,
  terms = null,
  facts,
  onChanged,
}: EntryBoxProps) {
  const [mode, setMode] = useState<"view" | "authorize" | "revoke">("view");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const live = isLive(authorization);
  const client = role === "REQUESTER";
  const canAuthorize =
    client && !live && ["ACCEPTED", "IN_PROGRESS"].includes(requestStatus);
  if (!authorization && requestStatus !== "ACCEPTED") return null;

  let title: string;
  if (live) {
    title = authorization?.activated_at
      ? "Ingreso autorizado y activo"
      : "Ingreso autorizado: se activa con el PIN";
  } else if (authorization?.ended_at) {
    title = "La autorización de ingreso terminó";
  } else if (client) {
    title = authorization
      ? "Retiraste la autorización de ingreso"
      : "Falta tu autorización de ingreso";
  } else {
    title = authorization
      ? "El Cliente retiró la autorización: no debes estar en el domicilio"
      : "El Cliente aún no autoriza tu ingreso: el PIN no funcionará";
  }
  const warn = !live && !authorization?.ended_at;

  async function revoke() {
    setBusy(true);
    setError(null);
    try {
      const { error: rpcErr } = await getBackendClient().rpc("revoke_entry", {
        p_request_id: requestId,
      });
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setMode("view");
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo retirar la autorización.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={`space-y-2.5 rounded-lg border px-3 py-2.5 ${
        warn
          ? "border-amber-500/30 bg-amber-500/10"
          : "border-[var(--border)] bg-[var(--bg)]"
      }`}
    >
      <p className="text-xs font-semibold">{title}</p>
      {authorization && (
        <details className="text-xs">
          <summary className="cursor-pointer text-[var(--text-muted)]">
            Ver lo autorizado
          </summary>
          <div className="mt-2 space-y-2">
            <DemoTag />
            <p className="text-[var(--text-muted)]">
              Versión {authorization.terms_version} · {history(authorization)}
            </p>
            <TermsBody body={authorization.terms_body} />
          </div>
        </details>
      )}
      {client && live && mode === "view" && (
        <button type="button" onClick={() => setMode("revoke")} className={SECONDARY}>
          Retirar autorización
        </button>
      )}
      {client && live && mode === "revoke" && (
        <div className="space-y-2">
          <p className="text-xs">
            {requestStatus === "ACCEPTED"
              ? "El PIN dejará de funcionar hasta que autorices de nuevo. La cita se conserva."
              : "Avisaremos al Jober que debe salir. El trabajo sigue abierto hasta que lo termine o reportes un problema."}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={revoke} className={PRIMARY}>
              Sí, retirar
            </button>
            <button type="button" disabled={busy} onClick={() => setMode("view")} className={SECONDARY}>
              Volver
            </button>
          </div>
        </div>
      )}
      {canAuthorize && mode !== "authorize" && (
        <button type="button" onClick={() => setMode("authorize")} className={PRIMARY}>
          {authorization ? "Autorizar de nuevo" : "Autorizar ingreso"}
        </button>
      )}
      {canAuthorize && mode === "authorize" && facts && (
        <AuthorizeEntryForm
          terms={terms}
          facts={facts}
          submitLabel="Autorizar ingreso"
          onCancel={() => setMode("view")}
          onSubmit={async (version) => {
            const { error: rpcErr } = await getBackendClient().rpc("authorize_entry", {
              p_request_id: requestId,
              p_terms_version: version,
            });
            if (rpcErr) return rpcErr.message;
            setMode("view");
            await onChanged();
            return null;
          }}
        />
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
