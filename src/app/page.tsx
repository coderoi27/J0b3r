import Link from "next/link";
import { JoberLogo } from "@/components/JoberLogo";
import { REPUTATION_BADGES, SERVICE_CATEGORIES } from "@/lib/catalog";

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" aria-label="Ir al inicio de Jober">
            <JoberLogo height={30} />
          </Link>
          <nav className="flex items-center gap-4 text-sm font-medium">
            <Link
              href="/catalogo"
              className="text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
            >
              Catálogo
            </Link>
            <Link
              href="/insumos"
              className="text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
            >
              Insumos
            </Link>
            <Link
              href="/#como-funciona"
              className="hidden sm:inline text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
            >
              Cómo funciona
            </Link>
            <Link
              href="/#impacto"
              className="hidden sm:inline text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
            >
              Impacto
            </Link>
            <Link
              href="/login"
              className="text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
            >
              Iniciar sesión
            </Link>
            <Link
              href="/registro"
              className="rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors"
            >
              Crear cuenta
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 sm:pt-20">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
              <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
              Hecho en México · Social Good
            </span>
            <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl leading-[1.08]">
              Encuentra ayuda confiable cerca de ti, sin depender del azar.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-[var(--text-muted)] leading-relaxed max-w-2xl">
              Jober conecta en tiempo real a{" "}
              <strong className="font-semibold text-[var(--text)]">
                Solicitantes
              </strong>{" "}
              con{" "}
              <strong className="font-semibold text-[var(--text)]">
                Jobers
              </strong>{" "}
              verificados en su colonia: plomería, electricidad, reparación de
              equipos, carpintería, limpieza, fotografía y más.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                href="/registro?role=REQUESTER"
                className="inline-flex h-12 items-center justify-center rounded-lg bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors"
              >
                Necesito un servicio
              </Link>
              <Link
                href="/registro?role=JOBER"
                className="inline-flex h-12 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-6 text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface-muted)] transition-colors"
              >
                Ofrezco un oficio (Soy Jober)
              </Link>
            </div>
          </div>

          {/* Preview Cards */}
          <div className="mt-12 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Seguridad
              </p>
              <p className="mt-2 text-lg font-semibold">
                Dirección protegida + PIN
              </p>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Solo compartimos la zona aproximada hasta que aceptas una
                propuesta. El trabajo inicia con un PIN de llegada de 4 dígitos.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Reputación real
              </p>
              <p className="mt-2 text-lg font-semibold">
                Reseñas ciegas y medallas
              </p>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Ambos califican al finalizar. El buen trabajo se convierte en
                medallas visibles y un portafolio sin exponer datos privados.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Cobertura inteligente
              </p>
              <p className="mt-2 text-lg font-semibold">
                Colonia → Región → CDMX
              </p>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Si no hay un Jober disponible en tu colonia, la solicitud amplía
                su radio automáticamente hasta encontrar ayuda cercana.
              </p>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section
          id="como-funciona"
          className="border-y border-[var(--border)] bg-[var(--surface-muted)]/60 py-14"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              ¿Cómo funciona?
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[var(--text-muted)]">
              Un flujo claro y seguro de principio a fin, tanto para
              Solicitantes como para Jobers.
            </p>
            <div className="mt-8 grid gap-5 sm:grid-cols-3">
              {[
                {
                  step: "01",
                  title: "Publica tu necesidad",
                  body: "Describe el problema, sube fotos, indica gravedad y horario. Tu dirección exacta permanece oculta.",
                },
                {
                  step: "02",
                  title: "Compara propuestas",
                  body: "Jobers verificados cercanos revisan el caso, envían precio y fecha, y puedes comparar sus medallas e historial.",
                },
                {
                  step: "03",
                  title: "Confirma, paga y reseña",
                  body: "Valida la llegada con PIN, confirma el pago acordado y construye la reputación de ambas partes.",
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6"
                >
                  <span className="text-xs font-bold text-[var(--accent)]">
                    PASO {item.step}
                  </span>
                  <h3 className="mt-2 text-lg font-semibold">{item.title}</h3>
                  <p className="mt-2 text-sm text-[var(--text-muted)] leading-relaxed">
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Categories preview */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Un catálogo que crece con cada oficio
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[var(--text-muted)]">
                Desde plomería y electricidad hasta reparación de computadoras,
                cocina o fotografía.
              </p>
            </div>
            <Link
              href="/catalogo"
              className="text-sm font-semibold text-[var(--accent)] hover:underline"
            >
              Ver catálogo completo →
            </Link>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {SERVICE_CATEGORIES.map((category) => (
              <div
                key={category.slug}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
              >
                <h3 className="text-lg font-semibold">{category.name}</h3>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  {category.description}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {category.specialties.slice(0, 5).map((spec) => (
                    <span
                      key={spec}
                      className="rounded-md bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
                    >
                      {spec}
                    </span>
                  ))}
                  {category.specialties.length > 5 && (
                    <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)]">
                      +{category.specialties.length - 5} más
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Badges */}
        <section className="border-t border-[var(--border)] bg-[var(--surface)] py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Medallas que respaldan cada trabajo
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[var(--text-muted)]">
              La reputación se gana y se conserva trabajo tras trabajo.
            </p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {REPUTATION_BADGES.map((badge) => (
                <div
                  key={badge.code}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-5"
                >
                  <span
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-sm font-bold"
                    style={{ backgroundColor: badge.softBg, color: badge.color }}
                  >
                    {badge.code === "TRUST"
                      ? "★"
                      : badge.code === "FAIR_PRICE"
                        ? "$"
                        : badge.code === "PROFESSIONAL"
                          ? "✓"
                          : "⚡"}
                  </span>
                  <h3 className="mt-3 text-base font-semibold">{badge.name}</h3>
                  <p className="mt-1 text-sm text-[var(--text-muted)] leading-relaxed">
                    {badge.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Social Impact */}
        <section id="impacto" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--accent-soft)] p-6 sm:p-10">
            <p className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
              Centro de Crecimiento
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl max-w-2xl">
              La tecnología como puerta abierta, no como barrera.
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[var(--text-muted)] max-w-2xl leading-relaxed">
              Además de conectar oportunidades en tiempo real, Jober impulsa la
              inclusión digital y económica de los Jobers mediante capacitación
              técnica y digital y acceso progresivo a programas de apoyo para
              adquirir herramientas.
            </p>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--surface)] py-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <JoberLogo height={24} />
          <p className="text-xs text-[var(--text-muted)]">
            Jober · Construido con AWS Amplify Gen 3 para el hackathon Amplify
            Your Ideas (Social Good).
          </p>
        </div>
      </footer>
    </div>
  );
}
