/** Carnival sessions. A session is stored as its start year (2026 → "2026/27"). */

/** Ash Wednesday of `year` as a UTC date (Easter via the anonymous Gregorian algorithm, minus 46 days). */
export function ashWednesday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = March, 4 = April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day - 46));
}

/**
 * The session a local calendar date belongs to.
 * A session runs from the day after Ash Wednesday of year Y up to and including
 * Ash Wednesday of Y+1, so summer training already counts towards the coming session.
 */
export function sessionOf(date: Date): number {
  const y = date.getFullYear();
  const aw = ashWednesday(y);
  const key = (yy: number, mm: number, dd: number) => yy * 10000 + mm * 100 + dd;
  const today = key(y, date.getMonth(), date.getDate());
  const ash = key(aw.getUTCFullYear(), aw.getUTCMonth(), aw.getUTCDate());
  return today <= ash ? y - 1 : y;
}

export function sessionLabel(start: number): string {
  return `${start}/${String((start + 1) % 100).padStart(2, '0')}`;
}

export function sessionSlug(start: number): string {
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export type RenewalStatus = 'neu' | 'letzte' | 'erneuern';

export function renewalStatus(startSession: number, current: number, cycle = 2): RenewalStatus {
  const diff = current - startSession;
  if (diff >= cycle) return 'erneuern';
  if (diff === cycle - 1) return 'letzte';
  return 'neu';
}

export const RENEWAL_LABEL: Record<RenewalStatus, string> = {
  neu: 'Neu',
  letzte: 'Letzte Session',
  erneuern: 'Erneuern',
};
