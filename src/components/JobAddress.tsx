export interface PrivateDetail {
  request_id: string;
  exact_address: string;
  unit: string | null;
  access_notes: string | null;
  exact_lat: number | null;
  exact_lng: number | null;
}

export const PRIVATE_DETAIL_COLUMNS =
  "request_id, exact_address, unit, access_notes, exact_lat, exact_lng";

/** Lo que recibe el Jober cuando el Cliente acepta su propuesta. */
export function JobAddress({ detail }: { detail: PrivateDetail }) {
  const destination =
    detail.exact_lat != null && detail.exact_lng != null
      ? `${detail.exact_lat},${detail.exact_lng}`
      : detail.exact_address;
  return (
    <div className="space-y-1 rounded-lg bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent)]">
      <p>
        Dirección liberada: <strong>{detail.exact_address}</strong>
        {detail.unit && <strong> · {detail.unit}</strong>}
      </p>
      {detail.access_notes && (
        <p className="break-words">Referencias: {detail.access_notes}</p>
      )}
      <a
        href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block py-1 font-semibold underline"
      >
        Cómo llegar
      </a>
    </div>
  );
}
