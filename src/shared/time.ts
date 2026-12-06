/** Fuso do produto: America/Sao_Paulo, fixo em -03:00 (sem horário de verão desde 2019). */
export const OFFSET = '-03:00';
const OFFSET_MS = -3 * 60 * 60 * 1000;

/** "2026-12-05T21:00" (datetime-local, horário de Brasília) → Date. Devolve null se inválido. */
export function parseLocalDateTime(input: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(input.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '00'] = m;
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}${OFFSET}`);
  if (Number.isNaN(date.getTime())) return null;
  // Rejeita datas que "transbordam" (ex.: 2026-02-31).
  if (toLocalInput(date) !== `${y}-${mo}-${d}T${h}:${mi}`) return null;
  return date;
}

function shifted(date: Date): string {
  // ISO em UTC do instante deslocado para -03:00: "YYYY-MM-DDTHH:MM:SS.sssZ"
  return new Date(date.getTime() + OFFSET_MS).toISOString();
}

/** Date → "2026-12-05T21:00:00-03:00" (formato da API). */
export function toIsoWithOffset(date: Date): string {
  return `${shifted(date).slice(0, 19)}${OFFSET}`;
}

/** Date → "2026-12-05T21:00" (valor de input datetime-local). */
export function toLocalInput(date: Date): string {
  return shifted(date).slice(0, 16);
}

/** Date → "05/12/2026 21:00" (exibição). */
export function formatDateTime(date: Date): string {
  const s = shifted(date);
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}`;
}
