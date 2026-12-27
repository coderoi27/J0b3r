"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AddressPicker } from "@/components/AddressPicker";
import { DisputeButton } from "@/components/DisputeButton";
import { JobChat } from "@/components/JobChat";
import { JoberLogo } from "@/components/JoberLogo";
import { KycCard } from "@/components/KycCard";
import { PaymentReceiptBox } from "@/components/PaymentReceiptBox";
import { ReviewBox, type ReviewRow } from "@/components/ReviewBox";
import {
  SEVERITY_LABELS,
  STATUS_LABELS,
  generateArrivalPin,
  getBackendClient,
} from "@/lib/backend";
import {
  DEMO_FEATURED_JOBERS,
  DEMO_NEW_JOBERS,
  DEMO_SUCCESS_CASES,
  QUICK_NEEDS,
  SEASONAL_SUGGESTIONS,
} from "@/lib/home-feed";

interface Specialty {
  id: string;
  name: string;
}

interface ProposalRow {
  id: string;
  request_id: string;
  jober_id: string;
  proposed_price: number;
  proposed_window: string | null;
  message: string;
  status: string;
}

interface RequestRow {
  id: string;
  title: string;
  description: string;
  severity: string;
  approx_zone: string;
  alcaldia: string | null;
  search_tier: string;
  status: string;
  assigned_jober_id: string | null;
  created_at: string;
}

interface PrivateDetail {
  request_id: string;
  exact_address: string;
  arrival_pin: string;
}

export default function SolicitantePage() {
  const router = useRouter();
  const [tab, setTab] = useState<"inicio" | "solicitar" | "trabajos" | "perfil">(
    "inicio",
  );
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState("Solicitante");
  const [userColonia, setUserColonia] = useState("Roma Norte");
  const [userAlcaldia, setUserAlcaldia] = useState("Cuauhtémoc");
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [proposals, setProposals] = useState<ProposalRow[]>([]);
  const [privateDetails, setPrivateDetails] = useState<
    Record<string, PrivateDetail>
  >({});
  const [myReviews, setMyReviews] = useState<Record<string, ReviewRow>>({});
  const [joberUserIds, setJoberUserIds] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [specialtyId, setSpecialtyId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState("MEDIUM");
  const [approxZone, setApproxZone] = useState("Roma Norte");
  const [alcaldia, setAlcaldia] = useState("Cuauhtémoc");
  const [exactAddress, setExactAddress] = useState("");
  const [approxLat, setApproxLat] = useState<number | null>(null);
  const [approxLng, setApproxLng] = useState<number | null>(null);
  const [preferredWindow, setPreferredWindow] = useState("Hoy por la tarde");
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const backend = getBackendClient();
      const {
        data: { session },
      } = await backend.auth.getSession();

      if (!session?.user?.id) {
        setUserId(null);
        setLoading(false);
        return;
      }

      const uid = session.user.id;
      setUserId(uid);

      const [{ data: profile }, { data: specs }, { data: reqs }] =
        await Promise.all([
          backend
            .from("user_profiles")
            .select("full_name, role, colonia, alcaldia")
            .eq("id", uid)
            .maybeSingle(),
          backend
            .from("service_specialties")
            .select("id, name")
            .eq("is_active", true)
            .order("name"),
          backend
            .from("service_requests")
            .select(
              "id, title, description, severity, approx_zone, alcaldia, search_tier, status, assigned_jober_id, created_at",
            )
            .eq("requester_id", uid)
            .order("created_at", { ascending: false }),
        ]);

      if (profile?.full_name) setUserName(profile.full_name);
      if (profile?.colonia) {
        setUserColonia(profile.colonia);
        setApproxZone(profile.colonia);
      }
      if (profile?.alcaldia) {
        setUserAlcaldia(profile.alcaldia);
        setAlcaldia(profile.alcaldia);
      }

      const specList = (specs ?? []) as Specialty[];
      setSpecialties(specList);
      if (specList.length > 0 && !specialtyId) {
        setSpecialtyId(specList[0].id);
      }

      const reqList = (reqs ?? []) as RequestRow[];
      setRequests(reqList);

      if (reqList.length > 0) {
        const ids = reqList.map((r) => r.id);
        const [{ data: props }, { data: privs }] = await Promise.all([
          backend
            .from("proposals")
            .select(
              "id, request_id, jober_id, proposed_price, proposed_window, message, status",
            )
            .in("request_id", ids),
          backend
            .from("service_request_private_details")
            .select("request_id, exact_address, arrival_pin")
            .in("request_id", ids),
        ]);
        setProposals((props ?? []) as ProposalRow[]);
        const map: Record<string, PrivateDetail> = {};
        for (const p of (privs ?? []) as PrivateDetail[]) {
          map[p.request_id] = p;
        }
        setPrivateDetails(map);

        const { data: revRows } = await backend
          .from("reviews")
          .select(
            "id, request_id, author_id, rating, comment, badge_tags, is_published",
          )
          .in("request_id", ids)
          .eq("author_id", uid);
        const revMap: Record<string, ReviewRow> = {};
        for (const rv of (revRows ?? []) as ReviewRow[]) {
          revMap[rv.request_id] = rv;
        }
        setMyReviews(revMap);

        const assignedIds = reqList
          .map((r) => r.assigned_jober_id)
          .filter((x): x is string => Boolean(x));
        if (assignedIds.length > 0) {
          const { data: jps } = await backend
            .from("jober_profiles")
            .select("id, user_id")
            .in("id", assignedIds);
          const jMap: Record<string, string> = {};
          for (const jp of (jps ?? []) as { id: string; user_id: string }[]) {
            jMap[jp.id] = jp.user_id;
          }
          setJoberUserIds(jMap);
        }
      } else {
        setProposals([]);
        setPrivateDetails({});
        setMyReviews({});
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudieron cargar datos.",
      );
    } finally {
      setLoading(false);
    }
  }, [specialtyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openQuickRequest(matchText: string, defaultTitle: string) {
    const matched = specialties.find((s) =>
      s.name.toLowerCase().includes(matchText.toLowerCase()),
    );
    if (matched) setSpecialtyId(matched.id);
    setTitle(defaultTitle);
    setTab("solicitar");
  }

  async function handleCreateRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return;
    setError(null);
    setMessage(null);
    setSubmitting(true);

    try {
      const backend = getBackendClient();
      const { data: created, error: reqErr } = await backend
        .from("service_requests")
        .insert({
          requester_id: userId,
          specialty_id: specialtyId,
          title: title.trim(),
          description: description.trim(),
          severity,
          approx_zone: approxZone.trim(),
          alcaldia: alcaldia.trim(),
          approx_lat: approxLat,
          approx_lng: approxLng,
          preferred_window: preferredWindow.trim(),
          search_tier: "COLONIA",
          status: "OPEN",
        })
        .select("id")
        .single();

      if (reqErr || !created) {
        setError(reqErr?.message || "No se pudo crear la solicitud.");
        return;
      }

      const pin = generateArrivalPin();
      const { error: privErr } = await backend
        .from("service_request_private_details")
        .insert({
          request_id: created.id,
          exact_address: exactAddress.trim(),
          arrival_pin: pin,
        });

      if (privErr) {
        setError(privErr.message);
        return;
      }

      setTitle("");
      setDescription("");
      setExactAddress("");
      setMessage(
        `Solicitud creada en ${approxZone}. Tu PIN de llegada protegido es ${pin}.`,
      );
      setTab("trabajos");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error al crear la solicitud.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAcceptProposal(proposal: ProposalRow) {
    setError(null);
    setMessage(null);
    const backend = getBackendClient();

    const { error: reqErr } = await backend
      .from("service_requests")
      .update({
        status: "ACCEPTED",
        assigned_jober_id: proposal.jober_id,
        accepted_proposal_id: proposal.id,
      })
      .eq("id", proposal.request_id);

    if (reqErr) {
      setError(reqErr.message);
      return;
    }

    await backend
      .from("proposals")
      .update({ status: "ACCEPTED" })
      .eq("id", proposal.id);

    setMessage(
      "Propuesta aceptada. Ahora el Jober asignado puede ver tu dirección exacta.",
    );
    await loadData();
  }

  async function handleConfirmCompleted(requestId: string) {
    setError(null);
    setMessage(null);
    const backend = getBackendClient();
    const { error: reqErr } = await backend
      .from("service_requests")
      .update({ status: "COMPLETED" })
      .eq("id", requestId);
    if (reqErr) {
      setError(reqErr.message);
      return;
    }
    setMessage("¡Trabajo completado y pago confirmado! Gracias por usar Jober.");
    await loadData();
  }

  async function handleSignOut() {
    const backend = getBackendClient();
    await backend.auth.signOut();
    router.push("/");
  }

  const activeRequest = requests.find(
    (r) =>
      r.status === "OPEN" ||
      r.status === "QUOTED" ||
      r.status === "ACCEPTED" ||
      r.status === "IN_PROGRESS",
  );
  const activeProposalsCount = activeRequest
    ? proposals.filter((p) => p.request_id === activeRequest.id).length
    : 0;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-sm text-[var(--text-muted)]">
        Cargando tu portal Solicitante...
      </div>
    );
  }

  if (!userId) {
    return (
      <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
        <header className="border-b border-[var(--border)] bg-[var(--bg)]">
          <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
            <Link href="/">
              <JoberLogo height={26} />
            </Link>
            <div className="flex items-center gap-3">
              <Link
                href="/login"
                className="text-xs font-semibold text-[var(--text-muted)]"
              >
                Iniciar sesión
              </Link>
              <Link
                href="/registro?role=REQUESTER"
                className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Registrarse
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 space-y-6">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-xs font-semibold text-[var(--accent)]">
              Ciudad de México · Vista previa aproximada
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">
              Descubre Jobers y casos de éxito cerca de ti
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Para publicar una solicitud y proteger a ambas partes, regístrate
              y guarda tu colonia y alcaldía.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <Link
                href="/registro?role=REQUESTER"
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white"
              >
                Registrarme para solicitar
              </Link>
              <Link
                href="/login"
                className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-xs font-semibold"
              >
                Ya tengo cuenta
              </Link>
            </div>
          </div>

          <section className="space-y-3">
            <h2 className="text-lg font-bold">Casos de éxito en CDMX</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {DEMO_SUCCESS_CASES.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
                >
                  <div
                    className="h-24 flex items-end justify-between p-3"
                    style={{ backgroundColor: item.accentBg }}
                  >
                    <span className="rounded-md bg-white/85 px-2 py-0.5 text-[11px] font-semibold text-[#1b2d29]">
                      {item.specialty}
                    </span>
                    <span className="rounded-md bg-[#1b2d29]/80 px-2 py-0.5 text-[11px] font-semibold text-white">
                      ★ {item.rating.toFixed(1)}
                    </span>
                  </div>
                  <div className="p-4">
                    <h3 className="text-sm font-semibold">{item.title}</h3>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {item.summary}
                    </p>
                    <p className="mt-2 text-[11px] font-medium text-[var(--text-muted)]">
                      {item.zone} · {item.joberName}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)] pb-24">
      {/* Header compacto estilo Grocery/Doctor UI */}
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="shrink-0">
              <JoberLogo height={24} />
            </Link>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold">
                {userColonia}, {userAlcaldia}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Zona registrada · Solicitante
              </p>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="shrink-0 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
          >
            Salir
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-5 space-y-6">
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

        {/* TAB 1: HOME INTERACTIVO (7 MÓDULOS APROBADOS) */}
        {tab === "inicio" && (
          <div className="space-y-6">
            {/* Saludo + Módulo 2: Buscador */}
            <section className="space-y-3">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">
                  Hola, {userName.split(" ")[0]}
                </h1>
                <p className="text-sm text-[var(--text-muted)]">
                  ¿Qué necesitas resolver hoy en {userColonia}?
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (searchQuery.trim()) {
                    openQuickRequest(searchQuery, searchQuery);
                  } else {
                    setTab("solicitar");
                  }
                }}
                className="flex gap-2"
              >
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Busca plomero, fuga, laptop lenta, limpieza..."
                  className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
                >
                  Pedir
                </button>
              </form>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {QUICK_NEEDS.map((need) => (
                  <button
                    key={need.label}
                    type="button"
                    onClick={() =>
                      openQuickRequest(need.specialtyMatch, need.title)
                    }
                    className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                  >
                    {need.label}
                  </button>
                ))}
              </div>
            </section>

            {/* Módulo 1: Tu actividad en vivo */}
            {activeRequest && (
              <section className="rounded-2xl bg-[var(--accent)] p-5 text-white">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-white/80">
                      Tu actividad en vivo
                    </p>
                    <h2 className="mt-1 text-lg font-bold">
                      {activeRequest.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-white/85">
                      {activeRequest.approx_zone} ·{" "}
                      {activeProposalsCount > 0
                        ? `${activeProposalsCount} propuesta(s) recibida(s)`
                        : "Buscando Jobers cercanos"}
                    </p>
                  </div>
                  {privateDetails[activeRequest.id] && (
                    <div className="shrink-0 rounded-xl bg-white/15 px-3 py-2 text-center">
                      <p className="text-[10px] uppercase tracking-wide text-white/80">
                        PIN
                      </p>
                      <p className="font-mono text-lg font-bold leading-none">
                        {privateDetails[activeRequest.id].arrival_pin}
                      </p>
                    </div>
                  )}
                </div>
                <button
                  onClick={() => setTab("trabajos")}
                  className="mt-4 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-[#1b2d29] cursor-pointer"
                >
                  Ver seguimiento →
                </button>
              </section>
            )}

            {/* Módulo 3: Jobers destacados con rotación y tope de agenda */}
            <section className="space-y-3">
              <div className="flex items-baseline justify-between">
                <h2 className="text-lg font-bold">Jobers destacados</h2>
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  Rotación justa por zona
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {DEMO_FEATURED_JOBERS.map((j) => {
                  const isFull = j.activeJobs >= j.maxActiveJobs;
                  return (
                    <div
                      key={j.id}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-xs font-bold text-[var(--accent)]">
                              {j.initials}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold">
                                {j.name}
                              </p>
                              <p className="truncate text-[11px] text-[var(--text-muted)]">
                                {j.specialty}
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 text-xs font-bold">
                            ★ {j.rating.toFixed(1)}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                          {j.bio}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {j.badges.map((b) => (
                            <span
                              key={b}
                              className="rounded-md bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold"
                            >
                              {b}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {j.completedJobs} trabajos · {j.colonia}
                        </span>
                        {isFull ? (
                          <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            Agenda llena
                          </span>
                        ) : (
                          <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                            Disponible
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Módulo 5: Nuevos Jobers verificados (Equidad / Cold Start) */}
            <section className="space-y-3">
              <div className="flex items-baseline justify-between">
                <h2 className="text-lg font-bold">Talento en ascenso</h2>
                <span className="text-[11px] font-semibold text-[var(--accent)]">
                  Nuevos verificados
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {DEMO_NEW_JOBERS.map((j) => (
                  <div
                    key={j.id}
                    className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-bold text-white">
                      {j.initials}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold">
                          {j.name}
                        </p>
                        <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                          Nuevo
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-muted)]">
                        {j.specialty} · {j.colonia} · ★ {j.rating.toFixed(1)}
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        {j.bio}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Módulo 4: Casos de éxito (grid visual 2 columnas estilo Oakory/Trailbound) */}
            <section className="space-y-3">
              <h2 className="text-lg font-bold">Casos de éxito recientes</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {DEMO_SUCCESS_CASES.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
                  >
                    <div
                      className="h-24 flex items-end justify-between p-3"
                      style={{ backgroundColor: item.accentBg }}
                    >
                      <span className="rounded-md bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-[#1b2d29]">
                        {item.specialty}
                      </span>
                      <span className="rounded-md bg-[#1b2d29]/85 px-2 py-0.5 text-[11px] font-semibold text-white">
                        ★ {item.rating.toFixed(1)}
                      </span>
                    </div>
                    <div className="p-4">
                      <h3 className="text-sm font-semibold">{item.title}</h3>
                      <p className="mt-1 text-xs text-[var(--text-muted)] leading-relaxed">
                        {item.summary}
                      </p>
                      <p className="mt-2.5 text-[11px] font-medium text-[var(--text-muted)]">
                        {item.zone} · {item.duration} · {item.joberName}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Módulo 6: Sugerencias de temporada */}
            <section className="space-y-3">
              <h2 className="text-lg font-bold">Recomendados esta temporada</h2>
              <div className="grid gap-3 sm:grid-cols-3">
                {SEASONAL_SUGGESTIONS.map((s) => (
                  <button
                    key={s.title}
                    type="button"
                    onClick={() => openQuickRequest(s.match, s.title)}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left hover:border-[var(--accent)] transition-colors cursor-pointer"
                  >
                    <p className="text-sm font-semibold">{s.title}</p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {s.subtitle}
                    </p>
                  </button>
                ))}
              </div>
            </section>

            {/* Módulo 7: Confianza + Teaser Jober Insumos */}
            <section className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--accent-soft)] p-4">
                <p className="text-xs font-bold uppercase text-[var(--accent)]">
                  Tu seguridad primero
                </p>
                <p className="mt-1 text-xs text-[var(--text)] leading-relaxed">
                  Tu dirección exacta nunca se muestra antes de aceptar una
                  propuesta. Exige tu <strong>PIN de 4 dígitos</strong> al
                  llegar el Jober.
                </p>
              </div>
              <Link
                href="/insumos"
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 hover:border-[var(--accent)] transition-colors block"
              >
                <p className="text-xs font-bold uppercase text-[var(--accent)]">
                  Nuevo · Jober Insumos →
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)] leading-relaxed">
                  Busca tlapalerías, eléctricas y refacciones por producto
                  (manguera de gas, tapas, SSD usados y más).
                </p>
              </Link>
            </section>
          </div>
        )}

        {/* TAB 2: CREAR SOLICITUD */}
        {tab === "solicitar" && (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
            <h1 className="text-xl font-bold">Nueva solicitud</h1>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Tu dirección exacta permanece protegida hasta que aceptes una
              propuesta.
            </p>
            <form onSubmit={handleCreateRequest} className="mt-5 space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Especialidad
                </label>
                <select
                  required
                  value={specialtyId}
                  onChange={(e) => setSpecialtyId(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                >
                  {specialties.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  Título breve del problema
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Fuga de agua debajo del lavabo"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  Descripción detallada
                </label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe qué pasó y qué necesitas reparar."
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Gravedad
                  </label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  >
                    <option value="LOW">Baja</option>
                    <option value="MEDIUM">Media</option>
                    <option value="HIGH">Alta</option>
                    <option value="URGENT">Urgente</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Horario preferido
                  </label>
                  <input
                    value={preferredWindow}
                    onChange={(e) => setPreferredWindow(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
              <AddressPicker
                defaultColonia={approxZone}
                defaultAlcaldia={alcaldia}
                onSelect={(loc) => {
                  setExactAddress(loc.exactAddress);
                  if (loc.colonia) setApproxZone(loc.colonia);
                  if (loc.alcaldia) setAlcaldia(loc.alcaldia);
                  setApproxLat(loc.lat);
                  setApproxLng(loc.lng);
                }}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Colonia (visible en radar)
                  </label>
                  <input
                    required
                    value={approxZone}
                    onChange={(e) => setApproxZone(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Alcaldía / Municipio
                  </label>
                  <input
                    required
                    value={alcaldia}
                    onChange={(e) => setAlcaldia(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  Dirección exacta (privada)
                </label>
                <input
                  required
                  value={exactAddress}
                  onChange={(e) => setExactAddress(e.target.value)}
                  placeholder="Calle, número exterior/interior, referencias"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-[var(--accent)] py-3 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? "Publicando..." : "Publicar solicitud"}
              </button>
            </form>
          </div>
        )}

        {/* TAB 3: MIS TRABAJOS */}
        {tab === "trabajos" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="text-xl font-bold">Mis solicitudes</h1>
              <button
                onClick={() => setTab("solicitar")}
                className="rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                + Solicitar
              </button>
            </div>

            {requests.length === 0 ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
                <p className="text-sm font-medium">
                  Aún no has creado solicitudes.
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Publica tu primer reporte para recibir propuestas de Jobers
                  cercanos.
                </p>
              </div>
            ) : (
              requests.map((req) => {
                const st = STATUS_LABELS[req.status] ?? {
                  label: req.status,
                  bg: "#eef0ea",
                  color: "#1b2d29",
                };
                const reqProps = proposals.filter(
                  (p) => p.request_id === req.id,
                );
                const priv = privateDetails[req.id];
                return (
                  <div
                    key={req.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="font-semibold">{req.title}</h2>
                        <p className="text-xs text-[var(--text-muted)]">
                          {req.approx_zone}
                          {req.alcaldia ? `, ${req.alcaldia}` : ""} · Gravedad:{" "}
                          {SEVERITY_LABELS[req.severity] ?? req.severity} ·
                          Radio: {req.search_tier}
                        </p>
                      </div>
                      <span
                        className="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        style={{ backgroundColor: st.bg, color: st.color }}
                      >
                        {st.label}
                      </span>
                    </div>
                    <p className="text-sm text-[var(--text-muted)]">
                      {req.description}
                    </p>
                    {priv && (
                      <div className="rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-xs">
                        <strong>PIN de llegada:</strong>{" "}
                        <span className="font-mono font-bold text-[var(--accent)]">
                          {priv.arrival_pin}
                        </span>{" "}
                        · Dirección protegida: {priv.exact_address}
                      </div>
                    )}
                    {(req.status === "PENDING_PAYMENT" ||
                      req.status === "COMPLETED") &&
                      userId &&
                      req.assigned_jober_id &&
                      joberUserIds[req.assigned_jober_id] && (
                        <PaymentReceiptBox
                          requestId={req.id}
                          role="REQUESTER"
                          payerId={userId}
                          payeeId={joberUserIds[req.assigned_jober_id]}
                          defaultAmount={
                            reqProps.find((p) => p.status === "ACCEPTED")
                              ?.proposed_price ?? 0
                          }
                        />
                      )}

                    {req.status === "PENDING_PAYMENT" && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5">
                        <p className="text-xs font-medium">
                          El Jober marcó este trabajo como finalizado.
                        </p>
                        <button
                          onClick={() => handleConfirmCompleted(req.id)}
                          className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          Confirmar pago y cerrar
                        </button>
                      </div>
                    )}
                    {req.status === "COMPLETED" &&
                      userId &&
                      req.assigned_jober_id &&
                      joberUserIds[req.assigned_jober_id] && (
                        <ReviewBox
                          requestId={req.id}
                          authorId={userId}
                          targetId={joberUserIds[req.assigned_jober_id]}
                          direction="REQUESTER_TO_JOBER"
                          existingReview={myReviews[req.id]}
                          onSubmitted={loadData}
                        />
                      )}

                    {userId && req.assigned_jober_id && (
                      <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border)]">
                        <JobChat requestId={req.id} currentUserId={userId} />
                        {req.status !== "DISPUTED" &&
                          req.status !== "CANCELLED" && (
                            <DisputeButton
                              requestId={req.id}
                              userId={userId}
                              onOpened={loadData}
                            />
                          )}
                      </div>
                    )}

                    {reqProps.length > 0 && (
                      <div className="pt-2 border-t border-[var(--border)] space-y-2">
                        <p className="text-xs font-semibold text-[var(--text-muted)]">
                          Propuestas recibidas ({reqProps.length})
                        </p>
                        {reqProps.map((prop) => (
                          <div
                            key={prop.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
                          >
                            <div>
                              <p className="text-sm font-semibold">
                                ${Number(prop.proposed_price).toFixed(2)} MXN
                                {prop.proposed_window
                                  ? ` · ${prop.proposed_window}`
                                  : ""}
                              </p>
                              <p className="text-xs text-[var(--text-muted)]">
                                {prop.message}
                              </p>
                            </div>
                            {req.status === "OPEN" ||
                            req.status === "QUOTED" ? (
                              <button
                                onClick={() => handleAcceptProposal(prop)}
                                className="shrink-0 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                              >
                                Aceptar propuesta
                              </button>
                            ) : (
                              <span className="text-xs font-semibold text-[var(--accent)]">
                                {prop.status}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 4: PERFIL */}
        {tab === "perfil" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-2">
              <h1 className="text-xl font-bold">{userName}</h1>
              <p className="text-sm text-[var(--text-muted)]">
                Zona registrada: {userColonia}, {userAlcaldia}
              </p>
              <p className="text-sm text-[var(--text-muted)]">
                Rol: Solicitante
              </p>
            </div>
            {userId && <KycCard userId={userId} />}
          </div>
        )}
      </main>

      {/* Bottom navigation móvil con botón central `+` (estilo Trailix) */}
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto grid max-w-4xl grid-cols-5 items-center">
          <button
            onClick={() => setTab("inicio")}
            className={`py-3 text-xs font-semibold cursor-pointer ${
              tab === "inicio"
                ? "text-[var(--accent)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            Inicio
          </button>
          <button
            onClick={() => setTab("trabajos")}
            className={`py-3 text-xs font-semibold cursor-pointer ${
              tab === "trabajos"
                ? "text-[var(--accent)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            Trabajos
          </button>
          <div className="flex justify-center -mt-5">
            <button
              onClick={() => setTab("solicitar")}
              aria-label="Nueva solicitud"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-2xl font-medium text-white shadow-md hover:bg-[var(--accent-hover)] cursor-pointer"
            >
              +
            </button>
          </div>
          <Link
            href="/catalogo"
            className="py-3 text-center text-xs font-semibold text-[var(--text-muted)]"
          >
            Catálogo
          </Link>
          <button
            onClick={() => setTab("perfil")}
            className={`py-3 text-xs font-semibold cursor-pointer ${
              tab === "perfil"
                ? "text-[var(--accent)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            Perfil
          </button>
        </div>
      </nav>
    </div>
  );
}
