import { format, isValid, parseISO, endOfDay } from 'date-fns';

// Keep calendar days local. The built-in Date constructor reads YYYY-MM-DD at UTC midnight.
export const day = (d = new Date()) => format(d, 'yyyy-MM-dd');
export type Meridiem = 'AM' | 'PM';

export function formatTime12(value: unknown): string {
  if (typeof value !== 'string') return '';
  const m = value.trim().match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/);
  if (!m) return String(value);
  const hour24 = Number(m[1]);
  const minute = m[2];
  const period: Meridiem = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${String(hour12).padStart(2, '0')}:${minute} ${period}`;
}

export function splitTime12(hhmm24: string): { text: string; period: Meridiem } {
  const m = hhmm24.trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!m) return { text: hhmm24, period: 'AM' };
  const hour24 = Number(m[1]);
  const minute = m[2];
  const period: Meridiem = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return { text: `${String(hour12).padStart(2, '0')}:${minute}`, period };
}

export function toTime24(input: string, period: Meridiem): string | null {
  const m = input.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  if (!m) return null;
  const h = Number(m[1]);
  const mm = m[2];
  if (h > 23) return null;
  if (h === 0 || h >= 13) {
    return `${String(h).padStart(2, '0')}:${mm}`;
  }
  const hour24 = period === 'AM' ? (h === 12 ? 0 : h) : h === 12 ? 12 : h + 12;
  return `${String(hour24).padStart(2, '0')}:${mm}`;
}

export function isDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && isValid(parseISO(value));
}
export function date(value?: string) {
  if (!value) return '—';
  const parsed = typeof value === 'string' ? parseISO(value) : new Date(value);
  return isValid(parsed) ? format(parsed, 'dd MMM yyyy') : '—';
}

export function timestamp(value: string, end = false) {
  if (!isDay(value)) return;
  const local = parseISO(value);
  return (end ? endOfDay(local) : local).toISOString();
}

// Only Reports follows the reference app's UTC day and month boundaries.
export function reportPeriod(now = new Date()) {
  const to = now.toISOString().slice(0, 10);
  return { from: to.slice(0, 7) + '-01', to };
}
export function reportBounds(from: string, to: string) {
  if (!isDay(from) || !isDay(to) || from > to) throw Error('Choose a valid report period.');
  return { from: from + 'T00:00:00.000Z', to: to + 'T23:59:59.999Z' };
}
