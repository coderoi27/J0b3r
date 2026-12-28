"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { JoberLogo } from "@/components/JoberLogo";
import { getBackendClient } from "@/lib/backend";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const backend = getBackendClient();
      const { data, error: signInError } = await backend.auth.signIn.email({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError(
          signInError.code === "INVALID_EMAIL_OR_PASSWORD"
            ? "Correo o contraseña incorrectos."
            : signInError.message || "No se pudo iniciar sesión.",
        );
        return;
      }

      const userId = data?.user?.id;
      if (!userId) {
        setError("No se obtuvo la sesión del usuario.");
        return;
      }

      const { data: profile, error: profileError } = await backend
        .from("user_profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      if (profileError) {
        setError(profileError.message);
        return;
      }

      const role = profile?.role;
      if (!role) {
        // La cuenta existe, pero su registro quedó a medias.
        router.push("/registro?completar=1");
      } else if (role === "JOBER") {
        router.push("/jober");
      } else if (role === "ADMIN") {
        router.push("/admin");
      } else {
        router.push("/solicitante");
      }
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
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
      <header className="border-b border-[var(--border)] bg-[var(--bg)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" aria-label="Inicio Jober">
            <JoberLogo height={28} />
          </Link>
          <Link
            href="/registro"
            className="text-sm font-semibold text-[var(--accent)] hover:underline"
          >
            Crear cuenta
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight">Iniciar sesión</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Entra como Solicitante, Jober o Administrador.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium mb-1.5"
              >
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
                className="block text-sm font-medium mb-1.5"
              >
                Contraseña
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>

            {error && (
              <div className="rounded-lg border border-red-400/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[var(--accent)] py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? "Entrando..." : "Entrar"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-[var(--text-muted)]">
            ¿Aún no tienes cuenta?{" "}
            <Link
              href="/registro"
              className="font-semibold text-[var(--accent)] hover:underline"
            >
              Regístrate gratis
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
