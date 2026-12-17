import { format, isValid, parseISO, endOfDay } from 'date-fns';

// Keep calendar days local. The built-in Date constructor reads YYYY-MM-DD at UTC midnight.
export const day = (d = new Date()) => format(d, 'yyyy-MM-dd');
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
