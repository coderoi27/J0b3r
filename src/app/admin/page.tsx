"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { JoberLogo } from "@/components/JoberLogo";
import { getBackendClient } from "@/lib/backend";

interface KycRow {
  id: string;
  user_id: string;
  status: string;
  created_at: string;
}

interface DisputeRow {
  id: string;
  request_id: string;
  reason: string;
  details: string;
  status: string;
  created_at: string;
}

interface CategoryRow {
  id: string;
  name: string;
}

interface SpecialtyRow {
  id: string;
  name: string;
  slug: string;
  is_active: boolean;
}

type AuthState =
  | "loading"
  | "bootstrap"
  | "unauthenticated"
  | "forbidden"
  | "admin";

export default function AdminPage() {
  const router = useRouter();
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [section, setSection] = useState<
    "resumen" | "kyc" | "catalogo" | "disputas"
  >("resumen");
  const [counts, setCounts] = useState({
    categories: 0,
    specialties: 0,
    badges: 0,
  });
  const [kycRows, setKycRows] = useState<KycRow[]>([]);
  const [disputeRows, setDisputeRows] = useState<DisputeRow[]>([]);
  const [specialtyRows, setSpecialtyRows] = useState<SpecialtyRow[]>([]);
  const [categoryRows, setCategoryRows] = useState<CategoryRow[]>([]);
  const [newSpecName, setNewSpecName] = useState("");
  const [newSpecCatId, setNewSpecCatId] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const backend = getBackendClient();
      const {
        data: { session },
      } = await backend.auth.getSession();

      if (!session?.user?.id) {
        const { data: hasAdmin } = await backend.rpc("admin_exists");
        setAuthState(hasAdmin === false ? "bootstrap" : "unauthenticated");
        return;
      }

      const { data: profile } = await backend
        .from("user_profiles")
        .select("role")
        .eq("id", session.user.id)
        .maybeSingle();

      if (profile?.role !== "ADMIN") {
        const { data: hasAdmin } = await backend.rpc("admin_exists");
        setAuthState(hasAdmin === false ? "bootstrap" : "forbidden");
        return;
      }

      setAuthState("admin");

      const [cats, specs, badges, specList, catList, kyc, disp] =
        await Promise.all([
          backend
            .from("service_categories")
            .select("*", { count: "exact", head: true }),
          backend
            .from("service_specialties")
            .select("*", { count: "exact", head: true }),
          backend
            .from("badge_definitions")
            .select("*", { count: "exact", head: true }),
          backend
            .from("service_specialties")
            .select("id, name, slug, is_active")
            .order("name"),
          backend
            .from("service_categories")
            .select("id, name")
            .order("sort_order"),
          backend
            .from("verification_records")
            .select("id, user_id, status, created_at")
            .order("created_at", { ascending: false }),
          backend
            .from("disputes")
            .select("id, request_id, reason, details, status, created_at")
            .order("created_at", { ascending: false }),
        ]);

      setCounts({
        categories: cats.count ?? 0,
        specialties: specs.count ?? 0,
        badges: badges.count ?? 0,
      });
      setSpecialtyRows((specList.data ?? []) as SpecialtyRow[]);
      const cRows = (catList.data ?? []) as CategoryRow[];
      setCategoryRows(cRows);
      if (cRows.length > 0) {
        setNewSpecCatId((prev) => prev || cRows[0].id);
      }
      setKycRows((kyc.data ?? []) as KycRow[]);
      setDisputeRows((disp.data ?? []) as DisputeRow[]);
    } catch {
      setAuthState("unauthenticated");
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function updateKyc(id: string, status: "VERIFIED" | "REJECTED") {
    const backend = getBackendClient();
    const { error } = await backend
      .from("verification_records")
      .update({ status, reviewed_at: new Date().toISOString() })
      .eq("id", id);
    if (!error) {
      setNotice(`Verificación marcada como ${status}.`);
      await loadData();
    }
  }

  async function handleAddSpecialty(e: React.FormEvent) {
    e.preventDefault();
    const name = newSpecName.trim();
    if (!name || !newSpecCatId) return;
    const slug = name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const backend = getBackendClient();
    const { error } = await backend.from("service_specialties").insert({
      category_id: newSpecCatId,
      name,
      slug,
      is_active: true,
    });
    if (!error) {
      setNewSpecName("");
      setNotice(`Especialidad "${name}" agregada al catálogo.`);
      await loadData();
    } else {
      setNotice(`Error: ${error.message}`);
    }
  }

  async function toggleSpecialty(row: SpecialtyRow) {
    const backend = getBackendClient();
    const { error } = await backend
      .from("service_specialties")
      .update({ is_active: !row.is_active })
      .eq("id", row.id);
    if (!error) {
      await loadData();
    }
  }

  async function resolveDispute(id: string) {
    const backend = getBackendClient();
    const { error } = await backend
      .from("disputes")
      .update({
        status: "RESOLVED",
        resolution: "Revisado y resuelto por operación Jober.",
        resolved_at: new Date().toISOString(),
      })
      .eq("id", id);
    if (!error) {
      setNotice("Disputa marcada como resuelta.");
      await loadData();
    }
  }

  async function handleBootstrapAdmin(e: React.FormEvent) {
    e.preventDefault();
    setBootstrapError(null);
    setBootstrapping(true);
    try {
      const backend = getBackendClient();
      const {
        data: { session },
      } = await backend.auth.getSession();

      if (!session?.user?.id) {
        const { data, error: signUpErr } = await backend.auth.signUp.email({
          email: adminEmail.trim(),
          password: adminPassword,
          name: adminName.trim(),
        });
        if (signUpErr) {
          setBootstrapError(signUpErr.message || "No se pudo crear la cuenta.");
          return;
        }
        if (!data?.session) {
          setBootstrapError(
            "Revisa tu correo para confirmar la cuenta e inicia sesión en /login.",
          );
          return;
        }
      }

      const { error: rpcErr } = await backend.rpc("bootstrap_first_admin", {
        p_full_name: adminName.trim(),
      });
      if (rpcErr) {
        setBootstrapError(rpcErr.message);
        return;
      }

      setNotice("Administrador Cero registrado. Este formulario quedó bloqueado permanentemente.");
      await loadData();
    } catch (err) {
      setBootstrapError(
        err instanceof Error ? err.message : "Error al registrar admin.",
      );
    } finally {
      setBootstrapping(false);
    }
  }

  async function handleSignOut() {
    const backend = getBackendClient();
    await backend.auth.signOut();
    router.push("/login");
  }

  if (authState === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-sm text-[var(--text-muted)]">
        Verificando acceso administrativo...
      </div>
    );
  }

  if (authState === "bootstrap") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--bg)] px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 space-y-5">
          <div className="flex flex-col items-center gap-2 text-center">
            <JoberLogo height={30} />
            <h1 className="text-xl font-bold">
              Configuración inicial — Administrador Cero
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              No existe ningún administrador registrado todavía. Una vez creado
              este primer usuario, este formulario desaparecerá y se bloqueará
              permanentemente en PostgreSQL.
            </p>
          </div>
          <form onSubmit={handleBootstrapAdmin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium mb-1">
                Nombre completo
              </label>
              <input
                required
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Ej. Rodrigo Admin"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Correo electrónico
              </label>
              <input
                type="email"
                required
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="admin@jober.mx"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Contraseña (mín. 8 caracteres)
              </label>
              <input
                type="password"
                minLength={8}
                required
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm"
              />
            </div>
            {bootstrapError && (
              <div className="rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {bootstrapError}
              </div>
            )}
            <button
              type="submit"
              disabled={bootstrapping}
              className="w-full rounded-lg bg-[var(--accent)] py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {bootstrapping
                ? "Registrando Administrador Cero..."
                : "Crear primer Administrador"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (authState === "unauthenticated") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[var(--bg)] px-4 text-center">
        <JoberLogo height={34} />
        <h1 className="text-xl font-bold">Acceso restringido — Consola Admin</h1>
        <p className="max-w-sm text-sm text-[var(--text-muted)]">
          Inicia sesión con una cuenta de rol <strong>ADMIN</strong> para
          acceder al panel operativo, catálogo, KYC y disputas.
        </p>
        <div className="flex gap-3">
          <Link
            href="/login"
            className="rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Iniciar sesión
          </Link>
          <Link
            href="/"
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-semibold"
          >
            Volver al inicio
          </Link>
        </div>
      </div>
    );
  }

  if (authState === "forbidden") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[var(--bg)] px-4 text-center">
        <JoberLogo height={34} />
        <h1 className="text-xl font-bold">No tienes permisos de Admin</h1>
        <p className="max-w-sm text-sm text-[var(--text-muted)]">
          Tu sesión actual no pertenece al rol <strong>ADMIN</strong>. Cambia de
          cuenta o regresa a tu portal.
        </p>
        <div className="flex gap-3">
          <button
            onClick={handleSignOut}
            className="rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            Cambiar de cuenta
          </button>
          <Link
            href="/"
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-semibold"
          >
            Inicio
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--text)]">
      <aside className="hidden md:flex w-60 flex-col border-r border-[var(--border)] bg-[var(--surface)] p-5 gap-6">
        <Link href="/">
          <JoberLogo height={26} />
        </Link>
        <nav className="flex flex-col gap-1 text-sm font-medium flex-1">
          {(
            [
              ["resumen", "Resumen"],
              ["kyc", "Verificaciones KYC"],
              ["catalogo", "Catálogo dinámico"],
              ["disputas", "Disputas"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSection(id)}
              className={`rounded-lg px-3 py-2 text-left transition-colors cursor-pointer ${
                section === id
                  ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
        <button
          onClick={handleSignOut}
          className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
        >
          Cerrar sesión
        </button>
      </aside>

      <main className="flex-1 p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Consola Admin</h1>
            <p className="text-sm text-[var(--text-muted)]">
              Supervisión operativa, catálogo y confianza de Jober.
            </p>
          </div>
          <Link
            href="/"
            className="text-sm font-semibold text-[var(--accent)] hover:underline"
          >
            ← Inicio
          </Link>
        </div>

        {notice && (
          <div className="rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-4 py-2.5 text-sm font-medium text-[var(--accent)]">
            {notice}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
              Categorías en PostgreSQL
            </p>
            <p className="mt-2 text-3xl font-bold">{counts.categories}</p>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
              Especialidades activas
            </p>
            <p className="mt-2 text-3xl font-bold">{counts.specialties}</p>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
              Medallas configuradas
            </p>
            <p className="mt-2 text-3xl font-bold">{counts.badges}</p>
          </div>
        </div>

        {section === "resumen" && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--text-muted)]">
            Sesión <strong>ADMIN</strong> verificada · {kycRows.length}{" "}
            verificaciones KYC · {disputeRows.length} disputas ·{" "}
            {specialtyRows.length} especialidades.
          </div>
        )}

        {section === "kyc" && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
            <h2 className="font-semibold">Cola de verificaciones KYC</h2>
            {kycRows.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">
                No hay verificaciones pendientes.
              </p>
            ) : (
              kycRows.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold">Usuario: {row.user_id}</p>
                    <p className="text-[var(--text-muted)]">
                      Estado: {row.status}
                    </p>
                  </div>
                  {row.status === "PENDING_REVIEW" && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => updateKyc(row.id, "VERIFIED")}
                        className="rounded-lg bg-[var(--accent)] px-3 py-1.5 font-semibold text-white cursor-pointer"
                      >
                        Aprobar
                      </button>
                      <button
                        onClick={() => updateKyc(row.id, "REJECTED")}
                        className="rounded-lg border border-red-400/50 px-3 py-1.5 font-semibold text-red-600 cursor-pointer"
                      >
                        Rechazar
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {section === "catalogo" && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
            <h2 className="font-semibold">
              Especialidades en PostgreSQL ({specialtyRows.length})
            </h2>
            <form
              onSubmit={handleAddSpecialty}
              className="flex flex-wrap gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
            >
              <select
                value={newSpecCatId}
                onChange={(e) => setNewSpecCatId(e.target.value)}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
              >
                {categoryRows.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                required
                value={newSpecName}
                onChange={(e) => setNewSpecName(e.target.value)}
                placeholder="Nueva especialidad (ej. Jardinería)"
                className="flex-1 min-w-44 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                + Agregar
              </button>
            </form>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {specialtyRows.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                >
                  <span className="font-medium truncate">{s.name}</span>
                  <button
                    onClick={() => toggleSpecialty(s)}
                    className={`shrink-0 font-semibold cursor-pointer ${
                      s.is_active
                        ? "text-[var(--accent)]"
                        : "text-[var(--text-muted)] line-through"
                    }`}
                  >
                    {s.is_active ? "Activa" : "Inactiva"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === "disputas" && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
            <h2 className="font-semibold">Cola de disputas</h2>
            {disputeRows.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">
                Sin disputas abiertas.
              </p>
            ) : (
              disputeRows.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold">{d.reason}</p>
                    <p className="text-[var(--text-muted)]">
                      {d.details} · Estado: {d.status}
                    </p>
                  </div>
                  {d.status !== "RESOLVED" && (
                    <button
                      onClick={() => resolveDispute(d.id)}
                      className="rounded-lg bg-[var(--accent)] px-3 py-1.5 font-semibold text-white cursor-pointer"
                    >
                      Resolver disputa
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  );
}
