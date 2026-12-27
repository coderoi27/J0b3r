"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { JoberLogo } from "@/components/JoberLogo";
import { getBackendClient } from "@/lib/backend";

export default function AdminPage() {
  const [section, setSection] = useState<
    "resumen" | "kyc" | "catalogo" | "disputas"
  >("resumen");
  const [counts, setCounts] = useState({
    categories: 0,
    specialties: 0,
    badges: 0,
  });

  useEffect(() => {
    async function loadPublicStats() {
      try {
        const backend = getBackendClient();
        const [cats, specs, badges] = await Promise.all([
          backend
            .from("service_categories")
            .select("*", { count: "exact", head: true }),
          backend
            .from("service_specialties")
            .select("*", { count: "exact", head: true }),
          backend
            .from("badge_definitions")
            .select("*", { count: "exact", head: true }),
        ]);
        setCounts({
          categories: cats.count ?? 0,
          specialties: specs.count ?? 0,
          badges: badges.count ?? 0,
        });
      } catch {
        // Sin conexión aún en entorno local.
      }
    }
    loadPublicStats();
  }, []);

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--text)]">
      <aside className="hidden md:flex w-60 flex-col border-r border-[var(--border)] bg-[var(--surface)] p-5 gap-6">
        <Link href="/">
          <JoberLogo height={26} />
        </Link>
        <nav className="flex flex-col gap-1 text-sm font-medium">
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

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--text-muted)]">
          {section === "resumen" &&
            "Resumen conectado en vivo al esquema PostgreSQL con RLS de AWS Amplify Gen 3. Inicia sesión con un usuario de rol ADMIN para administrar colas privadas (KYC, disputas y solicitudes de apoyo)."}
          {section === "kyc" &&
            "Cola de verificaciones de identidad (Solicitantes y Jobers). Protegida por política RLS public.is_admin()."}
          {section === "catalogo" &&
            "Gestión CRUD de categorías y especialidades. Los conteos superiores se consultan en vivo desde PostgreSQL."}
          {section === "disputas" &&
            "Cola de resolución de disputas sobre pagos, calidad o incumplimientos."}
        </div>
      </main>
    </div>
  );
}
