"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AreaInput } from "@/components/AreaInput";
import { JoberLogo } from "@/components/JoberLogo";
import { getBackendClient } from "@/lib/backend";

function RegistroForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialRole =
    searchParams.get("role") === "JOBER" ? "JOBER" : "REQUESTER";
  const completing = searchParams.get("completar") === "1";

  const [role, setRole] = useState<"REQUESTER" | "JOBER">(initialRole);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [alcaldia, setAlcaldia] = useState("");
  const [colonia, setColonia] = useState("");
  const [bio, setBio] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);

    try {
      const backend = getBackendClient();

      // Cuenta ya creada a la que solo le falta el perfil (viene de /login).
      let hasSession = false;
      if (completing) {
        const {
          data: { session },
        } = await backend.auth.getSession();
        if (!session?.user?.id) {
          router.push("/login");
          return;
        }
        hasSession = true;
      }

      if (!hasSession) {
        const { data, error: signUpError } = await backend.auth.signUp.email({
          email: email.trim(),
          password,
          name: fullName.trim(),
        });

        if (signUpError?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") {
          // Registro a medias: con la misma contraseña se retoma donde quedó.
          const { error: signInError } = await backend.auth.signIn.email({
            email: email.trim(),
            password,
          });
          if (signInError) {
            setError(
              "Ya existe una cuenta con ese correo. Si es tuya, usa la misma contraseña para terminar tu registro.",
            );
            return;
          }
        } else if (signUpError) {
          setError(
            signUpError.code === "PASSWORD_TOO_SHORT"
              ? "La contraseña debe tener al menos 8 caracteres."
              : signUpError.message || "No se pudo crear la cuenta.",
          );
          return;
        } else if (!data?.session) {
          setNotice(
            "Cuenta creada. Revisa tu correo para confirmarla antes de iniciar sesión.",
          );
          return;
        }
      }

      // El servidor crea los perfiles en una transacción y conserva el rol si ya existía.
      const { data: savedRole, error: profileError } = await backend.rpc(
        "complete_registration",
        {
          p_role: role,
          p_full_name: fullName.trim(),
          p_alcaldia: alcaldia.trim(),
          p_colonia: colonia.trim(),
          p_bio: bio.trim(),
        },
      );

      if (profileError) {
        setError(
          `Tu cuenta existe, pero falta tu perfil: ${profileError.message} Vuelve a enviar el formulario para reintentar.`,
        );
        return;
      }

      router.push(
        savedRole === "JOBER"
          ? "/jober"
          : savedRole === "ADMIN"
            ? "/admin"
            : "/solicitante",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Error al conectar con el servidor.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
      <h1 className="text-2xl font-bold tracking-tight">
        {completing ? "Termina tu registro" : "Crea tu cuenta"}
      </h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Elige cómo quieres participar en Jober.
      </p>

      {/* Selector de rol */}
      <div className="mt-5 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setRole("REQUESTER")}
          className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
            role === "REQUESTER"
              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
              : "border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--surface-muted)]"
          }`}
        >
          <p className="text-sm font-semibold">Soy Cliente</p>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Necesito ayuda o una reparación
          </p>
        </button>
        <button
          type="button"
          onClick={() => setRole("JOBER")}
          className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
            role === "JOBER"
              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
              : "border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--surface-muted)]"
          }`}
        >
          <p className="text-sm font-semibold">Soy Jober</p>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Ofrezco un oficio o servicio
          </p>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="fullName" className="block text-sm font-medium mb-1">
            Nombre completo
          </label>
          <input
            id="fullName"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Ej. María López"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
          />
        </div>

        {!completing && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="email" className="block text-sm font-medium mb-1">
                Correo electrónico
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.com"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium mb-1"
              >
                Contraseña (mín. 8)
              </label>
              <input
                id="password"
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="alcaldia"
              className="block text-sm font-medium mb-1"
            >
              Alcaldía / Municipio
            </label>
            <AreaInput
              id="alcaldia"
              value={alcaldia}
              onChange={setAlcaldia}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label htmlFor="colonia" className="block text-sm font-medium mb-1">
              Colonia aproximada
            </label>
            <input
              id="colonia"
              required
              value={colonia}
              onChange={(e) => setColonia(e.target.value)}
              placeholder="Ej. Roma Norte"
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        {role === "JOBER" && (
          <div>
            <label htmlFor="bio" className="block text-sm font-medium mb-1">
              Breve presentación profesional
            </label>
            <textarea
              id="bio"
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Ej. 8 años en plomería residencial y mantenimiento general."
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
            />
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-400/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3.5 py-2.5 text-sm text-[var(--accent)]">
            {notice}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-[var(--accent)] py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors cursor-pointer"
        >
          {loading
            ? "Creando cuenta..."
            : role === "JOBER"
              ? "Registrarme como Jober"
              : "Registrarme como Cliente"}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-[var(--text-muted)]">
        ¿Ya tienes cuenta?{" "}
        <Link
          href="/login"
          className="font-semibold text-[var(--accent)] hover:underline"
        >
          Inicia sesión
        </Link>
      </p>
    </div>
  );
}

export default function RegistroPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
      <header className="border-b border-[var(--border)] bg-[var(--bg)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" aria-label="Inicio Jober">
            <JoberLogo height={28} />
          </Link>
          <Link
            href="/login"
            className="text-sm font-semibold text-[var(--accent)] hover:underline"
          >
            Iniciar sesión
          </Link>
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <Suspense
          fallback={
            <div className="text-sm text-[var(--text-muted)]">Cargando...</div>
          }
        >
          <RegistroForm />
        </Suspense>
      </main>
    </div>
  );
}
