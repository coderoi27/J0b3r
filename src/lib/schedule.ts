// Todas las citas se escriben y se leen en hora del centro de México, sin importar el dispositivo.
const TIME_ZONE = "America/Mexico_City";
// La zona no cambia de horario desde 2022.
const OFFSET = "-06:00";

export const MAX_DAYS_AHEAD = 90;

export const DURATIONS = [30, 60, 90, 120, 180, 240, 360, 480, 1440, 2880, 4320];

export interface ScheduleChange {
  id: string;
  request_id: string;
  proposed_by: string;
  starts_at: string;
}

export const SCHEDULE_CHANGE_COLUMNS = "id, request_id, proposed_by, starts_at";

export function durationLabel(minutes: number): string {
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? "1 día" : `${days} días`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 ? `${hours} h` : "", rest > 0 ? `${rest} min` : ""]
    .filter(Boolean)
    .join(" ");
}

/** "mié, 30 dic, 5:00 p.m." */
export function slotLabel(iso: string): string {
  return new Date(iso).toLocaleString("es-MX", {
    timeZone: TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export const minutesBetween = (start: string, end: string) =>
  Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000);

/** Valor de <input type="datetime-local"> a instante. */
export const fromInput = (value: string) =>
  new Date(`${value}:00${OFFSET}`).toISOString();

/** Instante a valor de <input type="datetime-local">. */
export const toInput = (iso: string | number) =>
  new Date(new Date(iso).getTime() - 6 * 3600_000).toISOString().slice(0, 16);

export const inputLimits = (now = Date.now()) => ({
  min: toInput(now + 60_000),
  max: toInput(now + MAX_DAYS_AHEAD * 86_400_000 - 60_000),
});
