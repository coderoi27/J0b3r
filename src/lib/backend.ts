"use client";

import { createClient } from "@aws-amplifygen3/backend-client-js";

type AmplifyClient = ReturnType<typeof createClient>;

let cachedClient: AmplifyClient | null = null;

export function getBackendClient(): AmplifyClient {
  if (cachedClient) return cachedClient;
  const url = process.env.AMPLIFY_BACKEND_URL || "";
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY || "";

  if (!url || !key) {
    throw new Error(
      "El backend de Amplify Gen 3 no está configurado en este entorno (AMPLIFY_BACKEND_URL / AMPLIFY_BACKEND_PUBLISHABLE_KEY).",
    );
  }

  cachedClient = createClient(url, key, {
    auth: {
      locale: "es",
      sessionStore: "cookie",
    },
  });
  return cachedClient;
}

export function generateArrivalPin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export const STATUS_LABELS: Record<
  string,
  { label: string; bg: string; color: string }
> = {
  OPEN: { label: "Abierta", bg: "#e6f1f7", color: "#2b6a8e" },
  QUOTED: { label: "Con propuestas", bg: "#fcf4db", color: "#b88412" },
  ACCEPTED: { label: "Aceptada", bg: "#e3f0ec", color: "#287565" },
  IN_PROGRESS: { label: "En curso", bg: "#e6f1f7", color: "#2b6a8e" },
  PENDING_PAYMENT: { label: "Pago pendiente", bg: "#fdf2e1", color: "#b4690e" },
  COMPLETED: { label: "Completada", bg: "#e4f4ec", color: "#1f7a55" },
  CANCELLED: { label: "Cancelada", bg: "#fceaea", color: "#b43b3b" },
  DISPUTED: { label: "En disputa", bg: "#fceaea", color: "#b43b3b" },
};

export const SEVERITY_LABELS: Record<string, string> = {
  LOW: "Baja",
  MEDIUM: "Media",
  HIGH: "Alta",
  URGENT: "Urgente",
};
