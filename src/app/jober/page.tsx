"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  CancelRequestButton,
  CancellationNotice,
  type CancellationInfo,
} from "@/components/CancelRequest";
import { DisputeButton } from "@/components/DisputeButton";
import {
  JobAddress,
  PRIVATE_DETAIL_COLUMNS,
  type PrivateDetail,
} from "@/components/JobAddress";
import { JoberAreas } from "@/components/JoberAreas";
import { JobChat } from "@/components/JobChat";
import { JobEvidenceBox } from "@/components/JobEvidenceBox";
import { JoberLogo } from "@/components/JoberLogo";
import { KycCard } from "@/components/KycCard";
import { NotificationBell } from "@/components/NotificationBell";
import { PaymentReceiptBox } from "@/components/PaymentReceiptBox";
import { type MyProposal, ProposalForm } from "@/components/ProposalForm";
import { ReviewBox, type ReviewRow } from "@/components/ReviewBox";
import { ScheduleBox } from "@/components/ScheduleBox";
import { loadServiceAreas, type ServiceArea } from "@/lib/areas";
import {
  SEVERITY_LABELS,
  STATUS_LABELS,
  getBackendClient,
} from "@/lib/backend";
import {
  SCHEDULE_CHANGE_COLUMNS,
  type ScheduleChange,
  durationLabel,
  slotLabel,
} from "@/lib/schedule";

interface JoberProfile {
  id: string;
  display_name: string;
  is_available: boolean;
  completed_jobs: number;
  xp_points: number;
  experience_level: string;
  colonia: string | null;
  alcaldia: string | null;
}

interface RequestRow extends CancellationInfo {
  id: string;
  title: string;
  description: string;
  severity: string;
  approx_zone: string;
  alcaldia: string | null;
  search_tier: string;
  status: string;
  preferred_window: string | null;
  assigned_jober_id: string | null;
  requester_id: string;
  specialty_id: string;
  scheduled_start: string | null;
  scheduled_end: string | null;
}

interface JoberBadgeRow {
  badge_code: string;
  status: string;
  progress: number;
}

interface SpecialtyOption {
  id: string;
  name: string;
}

export default function JoberPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"radar" | "trabajos" | "crecimiento" | "perfil">(
    "radar",
  );
  const [loading, setLoading] = useState(true);
  const [jober, setJober] = useState<JoberProfile | null>(null);
  const [radar, setRadar] = useState<RequestRow[]>([]);
  const [assigned, setAssigned] = useState<RequestRow[]>([]);
  const [privateDetails, setPrivateDetails] = useState<
    Record<string, PrivateDetail>
  >({});
  const [myReviews, setMyReviews] = useState<Record<string, ReviewRow>>({});
  const [myBadges, setMyBadges] = useState<JoberBadgeRow[]>([]);
  const [allSpecialties, setAllSpecialties] = useState<SpecialtyOption[]>([]);
  const [mySpecialtyIds, setMySpecialtyIds] = useState<string[]>([]);
  const [allAreas, setAllAreas] = useState<ServiceArea[]>([]);
  const [myAreaIds, setMyAreaIds] = useState<string[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [quoteFor, setQuoteFor] = useState<string | null>(null);
  const [myProposals, setMyProposals] = useState<Record<string, MyProposal>>({});
  const [changes, setChanges] = useState<Record<string, ScheduleChange>>({});
  const [pinInputs, setPinInputs] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const backend = getBackendClient();
      const {
        data: { session },
      } = await backend.auth.getSession();

      if (!session?.user?.id) {
        setJober(null);
        setLoading(false);
        return;
      }

      const { data: jp } = await backend
        .from("jober_profiles")
        .select(
          "id, display_name, is_available, completed_jobs, xp_points, experience_level, colonia, alcaldia",
        )
        .eq("user_id", session.user.id)
        .maybeSingle();

      if (!jp) {
        setJober(null);
        setLoading(false);
        return;
      }

      const joberRow = jp as JoberProfile;
      setJober(joberRow);
      setUserId(session.user.id);

      const [{ data: openReqs }, { data: myReqs }, { data: badges }, { data: specs }, { data: mySpecs }, areas, { data: myAreas }, { data: myProps }, { data: pending }] =
        await Promise.all([
          backend
            .from("service_requests")
            .select(
              "id, title, description, severity, approx_zone, alcaldia, search_tier, status, preferred_window, assigned_jober_id, requester_id, scheduled_start, scheduled_end, specialty_id, cancel_reason, cancelled_by_role, cancelled_at",
            )
            .in("status", ["OPEN", "QUOTED"])
            .order("created_at", { ascending: false }),
          backend
            .from("service_requests")
            .select(
              "id, title, description, severity, approx_zone, alcaldia, search_tier, status, preferred_window, assigned_jober_id, requester_id, scheduled_start, scheduled_end, specialty_id, cancel_reason, cancelled_by_role, cancelled_at",
            )
            .eq("assigned_jober_id", joberRow.id)
            .order("created_at", { ascending: false }),
          backend
            .from("jober_badges")
            .select("badge_code, status, progress")
            .eq("jober_id", joberRow.id),
          backend
            .from("service_specialties")
            .select("id, name")
            .eq("is_active", true)
            .order("name"),
          backend
            .from("jober_specialties")
            .select("specialty_id")
            .eq("jober_id", joberRow.id),
          loadServiceAreas(),
          backend
            .from("jober_service_areas")
            .select("service_area_id")
            .eq("jober_id", joberRow.id),
          backend
            .from("proposals")
            .select(
              "request_id, proposed_price, starts_at, duration_minutes, message",
            )
            .eq("jober_id", joberRow.id)
            .eq("status", "PENDING"),
          backend
            .from("schedule_changes")
            .select(SCHEDULE_CHANGE_COLUMNS)
            .eq("status", "PENDING"),
        ]);

      setMyBadges((badges ?? []) as JoberBadgeRow[]);
      setAllSpecialties((specs ?? []) as SpecialtyOption[]);
      setMySpecialtyIds(
        ((mySpecs ?? []) as { specialty_id: string }[]).map(
          (s) => s.specialty_id,
        ),
      );

      setAllAreas(areas);
      setMyAreaIds(
        ((myAreas ?? []) as { service_area_id: string }[]).map(
          (a) => a.service_area_id,
        ),
      );

      // La base solo entrega las solicitudes de sus especialidades y zonas.
      setRadar((openReqs ?? []) as RequestRow[]);
      setMyProposals(
        Object.fromEntries(
          ((myProps ?? []) as MyProposal[]).map((p) => [p.request_id, p]),
        ),
      );
      setChanges(
        Object.fromEntries(
          ((pending ?? []) as ScheduleChange[]).map((c) => [c.request_id, c]),
        ),
      );
      const myList = (myReqs ?? []) as RequestRow[];
      // Agenda: primero lo reservado, del más próximo al más lejano; después, lo demás.
      const upcoming = (r: RequestRow) =>
        ["ACCEPTED", "IN_PROGRESS"].includes(r.status) && r.scheduled_start
          ? new Date(r.scheduled_start).getTime()
          : Infinity;
      setAssigned(
        [...myList].sort((a, b) =>
          upcoming(a) === upcoming(b) ? 0 : upcoming(a) - upcoming(b),
        ),
      );

      if (myList.length > 0) {
        const myIds = myList.map((r) => r.id);
        const [{ data: privs }, { data: revRows }] = await Promise.all([
          backend
            .from("service_request_private_details")
            .select(PRIVATE_DETAIL_COLUMNS)
            .in("request_id", myIds),
          backend
            .from("reviews")
            .select(
              "id, request_id, author_id, rating, comment, badge_tags, is_published",
            )
            .in("request_id", myIds)
            .eq("author_id", session.user.id),
        ]);
        const map: Record<string, PrivateDetail> = {};
        for (const p of (privs ?? []) as unknown as PrivateDetail[]) {
          map[p.request_id] = p;
        }
        setPrivateDetails(map);
        const revMap: Record<string, ReviewRow> = {};
        for (const rv of (revRows ?? []) as ReviewRow[]) {
          revMap[rv.request_id] = rv;
        }
        setMyReviews(revMap);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo cargar el radar.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function toggleSpecialty(specialtyId: string) {
    if (!jober) return;
    setError(null);
    const backend = getBackendClient();
    const hasIt = mySpecialtyIds.includes(specialtyId);
    if (hasIt) {
      const { error: delErr } = await backend
        .from("jober_specialties")
        .delete()
        .eq("jober_id", jober.id)
        .eq("specialty_id", specialtyId);
      if (!delErr) {
        setMySpecialtyIds((prev) => prev.filter((id) => id !== specialtyId));
        await loadData();
      } else {
        setError(delErr.message);
      }
    } else {
      const { error: insErr } = await backend
        .from("jober_specialties")
        .insert({ jober_id: jober.id, specialty_id: specialtyId });
      if (!insErr) {
        setMySpecialtyIds((prev) => [...prev, specialtyId]);
        await loadData();
      } else {
        setError(insErr.message);
      }
    }
  }

  async function toggleAvailability() {
    if (!jober) return;
    const backend = getBackendClient();
    const next = !jober.is_available;
    const { error: upErr } = await backend
      .from("jober_profiles")
      .update({ is_available: next })
      .eq("id", jober.id);
    if (!upErr) {
      setJober({ ...jober, is_available: next });
    }
  }

  async function handleProposalSent() {
    setError(null);
    setQuoteFor(null);
    setMessage("Propuesta enviada al Cliente.");
    await loadData();
  }

  async function handleVerifyPinAndStart(requestId: string) {
    setError(null);
    setMessage(null);
    const entered = (pinInputs[requestId] || "").trim();
    if (!entered || entered.length !== 4) {
      setError("Ingresa el PIN de 4 dígitos que te dictó el Cliente.");
      return;
    }
    const backend = getBackendClient();
    const { data: ok, error: rpcErr } = await backend.rpc(
      "verify_arrival_pin",
      { p_request_id: requestId, p_pin: entered },
    );
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    if (!ok) {
      setError(
        "PIN incorrecto. Verifica los 4 dígitos con el Cliente; tienes 5 intentos en total.",
      );
      return;
    }
    setMessage("PIN verificado en servidor. ¡El trabajo ya está en curso!");
    await loadData();
  }

  async function handleMarkFinished(requestId: string) {
    setError(null);
    setMessage(null);
    const backend = getBackendClient();
    const { error: upErr } = await backend.rpc("finish_job", {
      p_request_id: requestId,
    });
    if (upErr) {
      setError(upErr.message);
      return;
    }
    setMessage("Trabajo marcado como finalizado. Esperando confirmación de pago.");
    await loadData();
  }

  async function handleCancelled() {
    setError(null);
    setMessage("Cancelación registrada.");
    await loadData();
  }

  async function handleSignOut() {
    const backend = getBackendClient();
    await backend.auth.signOut();
    router.push("/");
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-sm text-[var(--text-muted)]">
        Cargando tu radar Jober...
      </div>
    );
  }

  if (!jober) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[var(--bg)] px-4 text-center">
        <JoberLogo height={34} />
        <h1 className="text-xl font-bold">Inicia sesión como Jober</h1>
        <p className="max-w-sm text-sm text-[var(--text-muted)]">
          Regístrate o inicia sesión con una cuenta de Jober para recibir
          solicitudes cercanas y enviar propuestas.
        </p>
        <div className="flex gap-3">
          <Link
            href="/login"
            className="rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Iniciar sesión
          </Link>
          <Link
            href="/registro?role=JOBER"
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-semibold"
          >
            Registrarme como Jober
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)] pb-20">
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <Link href="/">
              <JoberLogo height={26} />
            </Link>
            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent)]">
              Jober
            </span>
          </div>
          <div className="flex items-center gap-3">
            <NotificationBell
              onNew={loadData}
              onOpen={(n) =>
                setTab(n.type === "NEW_REQUEST" || n.type === "PROPOSAL_REJECTED" ? "radar" : "trabajos")
              }
            />
            <button
              onClick={handleSignOut}
              className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 space-y-4">
        <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div>
            <p className="font-semibold">{jober.display_name}</p>
            <p className="text-xs text-[var(--text-muted)]">
              {jober.colonia || "CDMX"} · Nivel {jober.experience_level} ·{" "}
              {jober.xp_points} XP
            </p>
          </div>
          <button
            onClick={toggleAvailability}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              jober.is_available
                ? "bg-[var(--accent)] text-white"
                : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
            }`}
          >
            {jober.is_available ? "● Disponible" : "○ Ocupado"}
          </button>
        </div>

        {message && (
          <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-4 py-3 text-sm font-medium text-[var(--accent)]">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {tab === "radar" && (
          <div className="space-y-3">
            <h1 className="text-xl font-bold">Radar de oportunidades</h1>
            {(mySpecialtyIds.length === 0 || myAreaIds.length === 0) && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs">
                Aún no has elegido{" "}
                {mySpecialtyIds.length > 0
                  ? "tus zonas"
                  : myAreaIds.length > 0
                    ? "tus especialidades"
                    : "tus especialidades ni tus zonas"}
                . Ve a{" "}
                <button
                  type="button"
                  onClick={() => setTab("perfil")}
                  className="font-semibold underline cursor-pointer"
                >
                  Perfil
                </button>{" "}
                para completarlas: sin ellas no podemos avisarte de
                solicitudes.
              </div>
            )}
            <p className="text-xs text-[var(--text-muted)]">
              Solo mostramos la zona aproximada. La dirección exacta se libera
              al aceptar tu propuesta.
            </p>
            {!jober.is_available && (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs">
                Estás como Ocupado: puedes ver el Radar, pero no te enviaremos
                avisos de solicitudes nuevas.
              </p>
            )}
            {radar.length === 0 ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--text-muted)]">
                No hay solicitudes abiertas de tus especialidades en tus zonas por
                ahora.
              </div>
            ) : (
              radar.map((req) => {
                const mine = myProposals[req.id];
                return (
                <div
                  key={req.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-semibold">{req.title}</h2>
                      <p className="text-xs text-[var(--text-muted)]">
                        Zona: {req.approx_zone}
                        {req.alcaldia ? `, ${req.alcaldia}` : ""} · Gravedad:{" "}
                        {SEVERITY_LABELS[req.severity] ?? req.severity}
                        {req.search_tier === "CITY" ? " · Busca en toda la ciudad" : ""}
                      </p>
                    </div>
                    <button
                      onClick={() =>
                        setQuoteFor(quoteFor === req.id ? null : req.id)
                      }
                      className="shrink-0 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      {quoteFor === req.id
                        ? "Cancelar"
                        : mine
                          ? "Cambiar propuesta"
                          : "Enviar propuesta"}
                    </button>
                  </div>
                  <p className="text-sm text-[var(--text-muted)]">
                    {req.description}
                  </p>
                  {req.preferred_window && (
                    <p className="text-xs">
                      <strong>El Cliente prefiere:</strong> {req.preferred_window}
                    </p>
                  )}
                  {mine && quoteFor !== req.id && (
                    <p className="rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-xs">
                      <strong>Tu propuesta:</strong> $
                      {Number(mine.proposed_price).toFixed(2)} MXN
                      {mine.starts_at && mine.duration_minutes
                        ? ` · ${slotLabel(mine.starts_at)} · ${durationLabel(mine.duration_minutes)}`
                        : " · falta la fecha: actualízala para que puedan aceptarla"}
                    </p>
                  )}
                  {quoteFor === req.id && (
                    <ProposalForm
                      requestId={req.id}
                      joberId={jober.id}
                      current={mine}
                      onSent={handleProposalSent}
                    />
                  )}
                </div>
                );
              })
            )}
          </div>
        )}

        {tab === "trabajos" && (
          <div className="space-y-3">
            <h1 className="text-xl font-bold">Trabajos asignados</h1>
            {assigned.length === 0 ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--text-muted)]">
                Aún no tienes trabajos aceptados.
              </div>
            ) : (
              assigned.map((req) => {
                const priv = privateDetails[req.id];
                const st = STATUS_LABELS[req.status] ?? {
                  label: req.status,
                  bg: "#eef0ea",
                  color: "#1b2d29",
                };
                return (
                  <div
                    key={req.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2"
                  >
                    <div className="flex items-start justify-between">
                      <h2 className="font-semibold">{req.title}</h2>
                      <span
                        className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        style={{ backgroundColor: st.bg, color: st.color }}
                      >
                        {st.label}
                      </span>
                    </div>
                    {userId && req.status !== "CANCELLED" && (
                      <ScheduleBox
                        requestId={req.id}
                        userId={userId}
                        canChange={req.status === "ACCEPTED"}
                        start={req.scheduled_start}
                        end={req.scheduled_end}
                        pending={changes[req.id]}
                        onChanged={loadData}
                      />
                    )}
                    {priv && <JobAddress detail={priv} />}
                    {req.status === "CANCELLED" && (
                      <CancellationNotice info={req} />
                    )}
                    {req.status === "ACCEPTED" && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <input
                          maxLength={4}
                          inputMode="numeric"
                          value={pinInputs[req.id] || ""}
                          onChange={(e) =>
                            setPinInputs((prev) => ({
                              ...prev,
                              [req.id]: e.target.value.replace(/\D/g, ""),
                            }))
                          }
                          placeholder="PIN (4 dígitos)"
                          className="w-36 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs font-mono tracking-widest outline-none focus:border-[var(--accent)]"
                        />
                        <button
                          onClick={() => handleVerifyPinAndStart(req.id)}
                          className="rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                        >
                          Validar PIN e iniciar
                        </button>
                      </div>
                    )}
                    {req.status === "IN_PROGRESS" && (
                      <div className="pt-2">
                        <button
                          onClick={() => handleMarkFinished(req.id)}
                          className="rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                        >
                          Marcar trabajo finalizado
                        </button>
                      </div>
                    )}
                    {(req.status === "PENDING_PAYMENT" ||
                      req.status === "COMPLETED") && (
                        <PaymentReceiptBox
                          requestId={req.id}
                          role="JOBER"
                          requestStatus={req.status}
                          onConfirmed={loadData}
                        />
                      )}

                    {(req.status === "IN_PROGRESS" ||
                      req.status === "PENDING_PAYMENT" ||
                      req.status === "COMPLETED") &&
                      jober && (
                        <JobEvidenceBox
                          requestId={req.id}
                          joberId={jober.id}
                          specialtyId={req.specialty_id}
                        />
                      )}

                    {req.status === "COMPLETED" && (
                      <div className="pt-2">
                        <ReviewBox
                          requestId={req.id}
                          direction="JOBER_TO_REQUESTER"
                          existingReview={myReviews[req.id]}
                          onSubmitted={loadData}
                        />
                      </div>
                    )}
                    {userId && (
                      <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border)]">
                        <JobChat requestId={req.id} currentUserId={userId} />
                        {["ACCEPTED", "IN_PROGRESS", "PENDING_PAYMENT"].includes(
                          req.status,
                        ) && (
                            <DisputeButton
                              requestId={req.id}
                              onOpened={loadData}
                            />
                          )}
                        {req.status === "ACCEPTED" && (
                          <CancelRequestButton
                            requestId={req.id}
                            assigned
                            onCancelled={handleCancelled}
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === "crecimiento" && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-3">
            <h1 className="text-xl font-bold">Centro de Crecimiento</h1>
            <p className="text-sm text-[var(--text-muted)]">
              Accede a capacitación técnica y digital, y desbloquea solicitudes
              de microcrédito para herramientas conforme acumulas trabajos
              verificados.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4">
                <p className="font-semibold text-sm">
                  Curso: Presupuestos claros y trato profesional
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Aumenta tus probabilidades de ganar la medalla Precio Justo.
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4">
                <p className="font-semibold text-sm">
                  Apoyo para herramientas (Microcrédito)
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Disponible al completar 3 trabajos verificados con buena
                  reputación.
                </p>
              </div>
            </div>
          </div>
        )}

        {tab === "perfil" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
              <div>
                <h1 className="text-xl font-bold">{jober.display_name}</h1>
                <p className="text-sm text-[var(--text-muted)]">
                  Trabajos completados: {jober.completed_jobs} · Nivel:{" "}
                  {jober.experience_level} · {jober.xp_points} XP
                </p>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                  Medallas obtenidas ({myBadges.length})
                </p>
                {myBadges.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    Aún no tienes medallas. Completa trabajos y recibe reseñas
                    para ganarlas.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {myBadges.map((b) => (
                      <span
                        key={b.badge_code}
                        className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]"
                      >
                        {b.badge_code === "TRUST"
                          ? "★ Confianza"
                          : b.badge_code === "FAIR_PRICE"
                            ? "$ Precio Justo"
                            : b.badge_code === "PROFESSIONAL"
                              ? "✓ Trato Profesional"
                              : "⚡ Rapidez"}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
              <div>
                <h2 className="text-sm font-semibold">
                  Mis especialidades ({mySpecialtyIds.length})
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Tu Radar y tus avisos solo incluirán los oficios que
                  selecciones aquí.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {allSpecialties.map((sp) => {
                  const selected = mySpecialtyIds.includes(sp.id);
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => toggleSpecialty(sp.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition-colors ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)]"
                      }`}
                    >
                      {selected ? "✓ " : ""}
                      {sp.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <JoberAreas
              joberId={jober.id}
              areas={allAreas}
              selected={myAreaIds}
              onChanged={loadData}
            />
            {userId && <KycCard userId={userId} />}
          </div>
        )}
      </main>

      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto grid max-w-4xl grid-cols-4">
          {(
            [
              ["radar", "Radar"],
              ["trabajos", "Trabajos"],
              ["crecimiento", "Crecimiento"],
              ["perfil", "Perfil"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`py-3 text-xs font-semibold transition-colors cursor-pointer ${
                tab === id
                  ? "text-[var(--accent)] border-t-2 border-[var(--accent)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
