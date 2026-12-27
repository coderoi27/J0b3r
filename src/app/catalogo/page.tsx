import Link from "next/link";
import { JoberLogo } from "@/components/JoberLogo";
import { SERVICE_CATEGORIES } from "@/lib/catalog";

export default function CatalogoPage() {
  const totalSpecialties = SERVICE_CATEGORIES.reduce(
    (sum, cat) => sum + cat.specialties.length,
    0,
  );

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" aria-label="Ir al inicio de Jober">
            <JoberLogo height={30} />
          </Link>
          <Link
            href="/"
            className="text-sm font-semibold text-[var(--accent)] hover:underline"
          >
            ← Volver al inicio
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <span className="inline-flex rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
          {SERVICE_CATEGORIES.length} categorías · {totalSpecialties}{" "}
          especialidades
        </span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
          Catálogo de servicios
        </h1>
        <p className="mt-2 max-w-2xl text-sm sm:text-base text-[var(--text-muted)]">
          Nuestro catálogo es dinámico y administrable desde la consola{" "}
          <code className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-xs">
            /admin
          </code>{" "}
          en PostgreSQL (AWS Amplify Gen 3), para sumar nuevos oficios y
          servicios sin modificar código.
        </p>

        <div className="mt-8 space-y-6">
          {SERVICE_CATEGORIES.map((category) => (
            <section
              key={category.slug}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6"
            >
              <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                <h2 className="text-xl font-semibold">{category.name}</h2>
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  {category.specialties.length} especialidades
                </span>
              </div>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                {category.description}
              </p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {category.specialties.map((specialty) => (
                  <div
                    key={specialty}
                    className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] px-4 py-3 text-sm font-medium"
                  >
                    <span>{specialty}</span>
                    <span className="text-xs font-semibold text-[var(--accent)]">
                      Disponible
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
