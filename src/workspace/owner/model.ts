import type { Row } from '../data';
import { isDay } from '../dates';

// The finance service includes expenses but has no hospital revenue feed yet.
export function revenueCoverage(businesses: Row[], selected?: Row, hospitalRevenueAvailable = false) {
  const scope = selected ? [selected] : businesses;
  if (hospitalRevenueAvailable || !scope.some((b) => b.business_type === 'HOSPITAL')) return 'full';
  return scope.some((b) => b.business_type === 'MEDICAL') ? 'partial' : 'unavailable';
}

export function canUseMedical(role: string | undefined, employee?: Row, error?: unknown) {
  if (!role || role === 'RECEPTIONIST') return false;
  // A legacy POS user can have no centralized staff record.
  if (error) return (error as { response?: { status: number } }).response?.status === 404;
  if (!employee) return false;
  return (
    employee.status === 'ACTIVE' &&
    (employee.primary_business_type === 'MEDICAL' ||
      employee.assignments?.some((a: Row) => a.is_active && a.business_type === 'MEDICAL') === true)
  );
}

export const rolesByType: Record<string, string[]> = {
  HOSPITAL: ['RECEPTIONIST', 'DOCTOR', 'OWNER'],
  MEDICAL: [
    'PHARMACIST',
    'STORE_MANAGER',
    'CASHIER',
    'ADMIN',
    'ORG_ADMIN',
    'HQ_PROCUREMENT',
    'REGIONAL_MANAGER',
    'DOCTOR',
    'STAFF',
    'VIEWER',
    'OWNER',
  ],
};
export const days = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
export const modes = ['CASH', 'UPI', 'BANK_TRANSFER'];
export const attendanceStates = [
  'PRESENT',
  'ABSENT',
  'HALF_DAY',
  'PAID_LEAVE',
  'UNPAID_LEAVE',
  'WEEKLY_OFF',
  'HOLIDAY',
  'CHECKED_IN',
];
export const nextStage: Record<string, string> = {
  DRAFT: 'calculate',
  CALCULATED: 'review',
  REVIEWED: 'approve',
  APPROVED: 'finalize',
};
export const permissionKeys = [
  'owner.dashboard.read',
  'owner.businesses.manage',
  'owner.branches.manage',
  'owner.employees.manage',
  'owner.roles.manage',
  'owner.attendance.manage',
  'owner.leaves.manage',
  'owner.payroll.manage',
  'owner.finance.read',
  'owner.finance.write',
  'owner.reports.export',
  'owner.settings.manage',
  'hospital.config.manage',
  'hospital.doctors.manage',
  'hospital.reception.operate',
  'hospital.doctor.operate',
  'medical.pos.operate',
  'medical.inventory.manage',
  'medical.procurement.manage',
  'medical.reports.read',
  'clinical.prescribe',
  'clinical.patient_records_unrestricted',
  'self.profile.read',
  'self.attendance.mark',
  'self.leaves.request',
  'self.salary.read',
  'self.payslip.download',
];
export const availablePermissions = (role: string) =>
  permissionKeys.filter((key) => role !== 'OWNER' || !key.startsWith('clinical.'));
export function paise(input: string, signed = false) {
  if (!/^-?\d+(\.\d{1,2})?$/.test(input) || (!signed && input.startsWith('-')))
    throw Error('Enter rupees with up to two decimal places.');
  const [whole, decimal = ''] = input.split('.');
  const value = Number(whole + decimal.padEnd(2, '0'));
  if (!Number.isSafeInteger(value)) throw Error('Amount is too large.');
  return value;
}
export function amount(value: unknown) {
  if (value == null || value === '') return '—';
  const n = Number(value);
  if (!Number.isSafeInteger(n)) return '—';
  return (
    (n < 0 ? '−' : '') +
    '₹' +
    Math.floor(Math.abs(n) / 100).toLocaleString('en-IN') +
    '.' +
    String(Math.abs(n) % 100).padStart(2, '0')
  );
}
export function human(key: string) {
  return key
    .replace(/_(paise|inr)$/, '')
    .replace(/[_.]/g, ' ')
    .toLowerCase()
    .replace(/^./, (x) => x.toUpperCase())
    .replace(/\b(upi|gstin|mrp|cogs|pan|pos|pdf|id)\b/gi, (x) => x.toUpperCase());
}

export function localDateTime(value: string) {
  const d = new Date(value);
  return Number.isFinite(+d)
    ? new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', ' ')
    : '';
}

export type Option = { value: string; label: string };
export type Kind =
  | 'text'
  | 'money'
  | 'adjustment'
  | 'number'
  | 'decimal'
  | 'date'
  | 'time'
  | 'datetime'
  | 'email'
  | 'toggle'
  | 'multi'
  | 'select'
  | 'employee'
  | 'lines'
  | 'group'
  | 'notes';
export type Spec = {
  key: string;
  label: string;
  kind: Kind;
  required?: boolean;
  options?: Option[];
  fields?: Spec[];
  when?: (draft: Row) => boolean;
  min?: number;
  max?: number;
  hint?: string;
  clear?: string[];
  nullable?: boolean;
  defaultValue?: unknown;
  params?: Row;
};
export const field = (
  key: string,
  label: string,
  kind: Kind = 'text',
  required = false,
  options: Partial<Spec> = {},
): Spec => ({ key, label, kind, required, ...options });
export const choices = (values: string[]) => values.map((value) => ({ value, label: human(value) }));
export const select = (
  key: string,
  label: string,
  items: string[] | Option[],
  required = false,
  options: Partial<Spec> = {},
) =>
  field(key, label, 'select', required, {
    options: typeof items[0] === 'string' ? choices(items as string[]) : (items as Option[]),
    ...options,
  });
export const toggle = (key: string, label: string, initial = false) =>
  field(key, label, 'toggle', false, { defaultValue: initial });
export const multi = (key: string, label: string, items: string[], initial: string[] = []) =>
  field(key, label, 'multi', false, { options: choices(items), defaultValue: initial });
export const positive = (key: string, label: string) => field(key, label, 'money', true, { min: 1 });
export const reason = field('reason', 'Reason', 'notes', true, { min: 3, max: 500 });
export const employee = field('employee_id', 'Employee', 'employee', true);
export const dates = [
  field('start_date', 'Start date', 'date', true),
  field('end_date', 'End date', 'date', true),
];
export const numbers = (key: string, label: string, min: number, max: number) =>
  field(key, label, 'number', false, { min, max });
export const group = (key: string, label: string, fields: Spec[]) =>
  field(key, label, 'group', false, { fields });
export const repeated = (key: string, label: string, fields: Spec[], required = false) =>
  field(key, label, 'lines', required, { fields });
export function draftFor(fields: Spec[], source: Row = {}): Row {
  const result: Row = {};
  for (const f of fields) {
    const v = source[f.key] ?? f.defaultValue;
    if (f.kind === 'lines')
      result[f.key] = (v ?? (f.required ? [{}] : [])).map((r: Row) => draftFor(f.fields!, r));
    else if (f.kind === 'group') result[f.key] = draftFor(f.fields!, v);
    else if (f.kind === 'toggle') result[f.key] = v === 1 || v === true;
    else if (f.kind === 'multi') result[f.key] = v ?? [];
    else if (v == null) result[f.key] = '';
    else if (f.kind === 'money' || f.kind === 'adjustment') result[f.key] = (Number(v) / 100).toFixed(2);
    else if (f.kind === 'datetime') result[f.key] = localDateTime(v);
    else if (f.kind === 'date') result[f.key] = String(v).slice(0, 10);
    else result[f.key] = String(v);
  }
  return result;
}

function convert(f: Spec, v: string) {
  if (f.kind === 'select' && !f.options?.some((option) => option.value === v))
    throw Error('Choose one of the available options.');
  if (f.kind === 'date' && !isDay(v)) throw Error('Choose a valid date.');
  if (f.kind === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw Error('Use 24-hour time, HH:mm.');
  if (f.kind === 'datetime') {
    const d = new Date(v.replace(' ', 'T') + ':00');
    if (!Number.isFinite(+d) || localDateTime(d.toISOString()) !== v)
      throw Error('Use YYYY-MM-DD HH:mm in device time.');
    return d.toISOString();
  }
  if (f.key === 'financial_year_start' && !isDay('2024-' + v))
    throw Error('Use a valid month and day, MM-DD.');
  if (f.key === 'timezone' || f.key === 'default_timezone') {
    try {
      new Intl.DateTimeFormat('en-IN', { timeZone: v });
    } catch {
      throw Error('Enter a valid time zone.');
    }
  }
  if (f.kind === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
    throw Error('Enter a valid email address.');
  if (['money', 'adjustment', 'number', 'decimal'].includes(f.kind)) {
    const n =
      f.kind === 'money' || f.kind === 'adjustment' ? paise(v, f.kind === 'adjustment') : Number(v);
    if (!Number.isFinite(n) || (f.kind === 'number' && !Number.isSafeInteger(n)))
      throw Error('Enter a valid number.');
    if (f.kind === 'adjustment' && !n) throw Error('Enter a non-zero adjustment.');
    if (n < (f.min ?? 0) && f.kind !== 'adjustment')
      throw Error(f.kind === 'money' ? 'Amount must be positive.' : 'Minimum is ' + (f.min ?? 0) + '.');
    if (f.max !== undefined && n > f.max) throw Error('Maximum is ' + f.max + '.');
    return n;
  }
  if (f.min && v.length < f.min) throw Error('Use at least ' + f.min + ' characters.');
  if (f.max && v.length > f.max) throw Error('Use up to ' + f.max + ' characters.');
  return v;
}
export function payload(fields: Spec[], draft: Row, original: Row = {}): Row {
  const out: Row = {};
  for (const f of fields) {
    if (f.when && !f.when(draft)) continue;
    const v = typeof draft[f.key] === 'string' ? draft[f.key].trim() : draft[f.key];
    try {
      if (v == null || v === '' || (Array.isArray(v) && v.length === 0 && f.required)) {
        if (f.required) throw Error('Required.');
        if (f.nullable && original[f.key] != null) out[f.key] = null;
        continue;
      }
      if (f.kind === 'datetime' && original[f.key] && localDateTime(original[f.key]) === v) {
        // An unrelated correction must preserve the original server timestamp to the millisecond.
        out[f.key] = new Date(original[f.key]).toISOString();
      } else if (f.kind === 'group') {
        const values = payload(f.fields!, v, original[f.key] || {});
        if (Object.keys(values).length) out[f.key] = { ...original[f.key], ...values };
      } else if (f.kind === 'lines') out[f.key] = v.map((r: Row) => payload(f.fields!, r));
      else if (f.kind === 'multi' || f.kind === 'toggle') out[f.key] = v;
      else out[f.key] = convert(f, v);
    } catch (e) {
      throw Error(f.label + ' — ' + (e as Error).message);
    }
  }
  for (const [start, end] of [
    ['start_date', 'end_date'],
    ['from_date', 'to_date'],
    ['effective_from', 'effective_to'],
    ['check_in_at', 'check_out_at'],
    ['requested_check_in_at', 'requested_check_out_at'],
  ]) {
    if (
      out[start] &&
      out[end] &&
      (out[start] > out[end] || (start.endsWith('_at') && out[start] === out[end]))
    )
      throw Error(human(end) + ' must follow ' + human(start).toLowerCase() + '.');
  }
  return out;
}
