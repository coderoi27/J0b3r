export interface EntryTerms {
  version: string;
  title: string;
  body: string;
}

export interface EntryAuthorization {
  id: string;
  request_id: string;
  terms_version: string;
  terms_body: string;
  granted_at: string;
  activated_at: string | null;
  ended_at: string | null;
  revoked_at: string | null;
}

// Sin `*`: la API no entrega el domicilio guardado como prueba.
export const ENTRY_COLUMNS =
  "id, request_id, terms_version, terms_body, granted_at, activated_at, ended_at, revoked_at";

export interface JobReport {
  request_id: string;
  work_done: string;
  recommendations: string;
  created_at: string;
}

export const REPORT_COLUMNS =
  "request_id, work_done, recommendations, created_at";

/** Con filas en orden cronológico, conserva la última de cada solicitud. */
export const byRequest = <T extends { request_id: string }>(
  rows: unknown,
): Record<string, T> =>
  Object.fromEntries(((rows ?? []) as T[]).map((r) => [r.request_id, r]));
