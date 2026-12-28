"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { JoberLogo } from "@/components/JoberLogo";
import { getBackendClient } from "@/lib/backend";
import { loadBadges } from "@/lib/badges";
import {
  JOBER_SUMMARY_COLUMNS,
  type JoberSummary,
  initialsOf,
  jobsLabel,
  ratingLabel,
  zoneLabel,
} from "@/lib/jober";

interface PublicReview {
  rating: number;
  comment: string;
  badge_tags: string[];
  created_at: string;
}

interface PublicEvidence {
  id: string;
  summary: string;
  photo_keys: string[];
}

interface PublicProfile {
  jober: JoberSummary & { bio: string };
  specialties: string[];
  badges: string[];
  badgeNames: Record<string, string>;
  reviews: PublicReview[];
  evidences: PublicEvidence[];
  identityReviewed: boolean;
}

// Solo pide columnas públicas: nada de autores, solicitudes, contacto ni ubicación base.
async function fetchProfile(id: string): Promise<PublicProfile | null> {
  const backend = getBackendClient();
  const { data, error } = await backend
    .from("jober_profiles")
    .select(`${JOBER_SUMMARY_COLUMNS}, bio, user_id`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("No se pudo cargar el perfil.");
  if (!data) return null;
  const jober = data as unknown as PublicProfile["jober"] & { user_id: string };

  const [specs, badges, reviews, evidences, identity, definitions] = await Promise.all([
    backend
      .from("jober_specialties")
      .select("service_specialties(name)")
      .eq("jober_id", id),
    backend
      .from("jober_badges")
      .select("badge_code")
      .eq("jober_id", id)
      .eq("status", "ACTIVE"),
    backend
      .from("reviews")
      .select("rating, comment, badge_tags, created_at")
      .eq("target_id", jober.user_id)
      .eq("direction", "REQUESTER_TO_JOBER")
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(20),
    backend
      .from("job_evidences")
      .select("id, summary, photo_keys")
      .eq("jober_id", id)
      .eq("public_portfolio", true)
      .order("created_at", { ascending: false })
      .limit(12),
    // Requiere sesión; un visitante simplemente no ve el sello.
    backend.rpc("is_identity_reviewed", { p_jober_id: id }),
    loadBadges(),
  ]);
  if (specs.error || badges.error || reviews.error || evidences.error) {
    throw new Error("No se pudo cargar el perfil completo.");
  }

  return {
    jober,
    specialties: (
      (specs.data ?? []) as unknown as {
        service_specialties: { name: string } | null;
      }[]
    ).flatMap((s) => (s.service_specialties ? [s.service_specialties.name] : [])),
    badges: definitions
      .filter(
        (d) =>
          d.is_active &&
          ((badges.data ?? []) as { badge_code: string }[]).some(
            (b) => b.badge_code === d.code,
          ),
      )
      .map((d) => d.code),
    badgeNames: Object.fromEntries(definitions.map((d) => [d.code, d.name])),
    reviews: (reviews.data ?? []) as PublicReview[],
    evidences: (evidences.data ?? []) as PublicEvidence[],
    identityReviewed: identity.data === true,
  };
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="text-xs text-[var(--text-muted)]">{children}</p>
);

const Chip = ({ children }: { children: React.ReactNode }) => (
  <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
    {children}
  </span>
);

function ProfileView() {
  const { id } = useParams<{ id: string }>();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [status, setStatus] = useState("Cargando perfil...");

  useEffect(() => {
    let active = true;
    fetchProfile(id).then(
      (result) => {
        if (!active) return;
        setProfile(result);
        if (!result) setStatus("No encontramos este perfil.");
      },
      (err: unknown) => {
        if (!active) return;
        setStatus(
          err instanceof Error ? err.message : "No se pudo cargar el perfil.",
        );
      },
    );
    return () => {
      active = false;
    };
  }, [id]);

  if (!profile) {
    return (
      <p
        role="status"
        className="py-10 text-center text-sm text-[var(--text-muted)]"
      >
        {status}
      </p>
    );
  }

  const { jober, badgeNames } = profile;
  const badgeName = (code: string) => badgeNames[code] ?? code;
  return (
    <>
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <div className="flex items-start gap-4">
          <span
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-lg font-bold text-[var(--accent)]"
          >
            {initialsOf(jober.display_name)}
          </span>
          <div className="min-w-0 space-y-1">
            <h1 className="break-words text-xl font-bold">
              {jober.display_name}
            </h1>
            <p className="text-sm font-semibold">{ratingLabel(jober)}</p>
            <p className="text-xs text-[var(--text-muted)]">
              {jobsLabel(jober)} · {zoneLabel(jober)}
            </p>
            {profile.identityReviewed && (
              <p className="text-xs font-semibold text-[var(--accent)]">
                ✓ Identidad revisada (demo)
              </p>
            )}
          </div>
        </div>
        <p className="whitespace-pre-line break-words text-sm text-[var(--text-muted)]">
          {jober.bio || "Este Jober aún no ha escrito su descripción."}
        </p>
      </section>

      <Section title="Especialidades">
        {profile.specialties.length === 0 ? (
          <Empty>Aún no ha elegido especialidades.</Empty>
        ) : (
          <div className="flex flex-wrap gap-2">
            {profile.specialties.map((name) => (
              <Chip key={name}>{name}</Chip>
            ))}
          </div>
        )}
      </Section>

      <Section title="Medallas">
        {profile.badges.length === 0 ? (
          <Empty>Aún no tiene medallas.</Empty>
        ) : (
          <div className="flex flex-wrap gap-2">
            {profile.badges.map((code) => (
              <Chip key={code}>{badgeName(code)}</Chip>
            ))}
          </div>
        )}
      </Section>

      <Section title="Reseñas de Clientes">
        {profile.reviews.length === 0 ? (
          <Empty>Aún no tiene reseñas publicadas.</Empty>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {profile.reviews.map((review) => (
              <li
                key={review.created_at}
                className="space-y-1 py-3 first:pt-0 last:pb-0"
              >
                <p className="text-sm font-semibold">
                  ★ {review.rating}
                  <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">
                    {new Date(review.created_at).toLocaleDateString("es-MX")}
                  </span>
                </p>
                {review.comment && (
                  <p className="break-words text-sm">{review.comment}</p>
                )}
                {review.badge_tags.length > 0 && (
                  <p className="text-xs text-[var(--text-muted)]">
                    {review.badge_tags.map(badgeName).join(" · ")}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Trabajos publicados">
        {profile.evidences.length === 0 ? (
          <Empty>Aún no ha publicado evidencias.</Empty>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {profile.evidences.map((evidence) => {
              const photo = evidence.photo_keys[0];
              return (
                <figure
                  key={evidence.id}
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2"
                >
                  {photo?.startsWith("data:image/") && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={photo}
                      alt="Resultado del trabajo"
                      className="max-h-48 w-full rounded-md object-contain"
                    />
                  )}
                  <figcaption className="break-words text-xs">
                    {evidence.summary}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        )}
      </Section>
    </>
  );
}

export default function JoberProfilePage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
      <header className="border-b border-[var(--border)]">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <Link href="/" aria-label="Inicio Jober">
            <JoberLogo height={26} />
          </Link>
          <Link
            href="/solicitante#trabajos"
            className="text-xs font-semibold text-[var(--accent)] hover:underline"
          >
            ← Mis solicitudes
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 space-y-4">
        <Suspense
          fallback={
            <p className="py-10 text-center text-sm text-[var(--text-muted)]">
              Cargando perfil...
            </p>
          }
        >
          <ProfileView />
        </Suspense>
      </main>
    </div>
  );
}
