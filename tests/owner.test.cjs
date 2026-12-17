const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(filename, dependencies = {}) {
  const src = fs.readFileSync(path.resolve(__dirname, '../src/workspace/', filename + '.ts'), 'utf8');
  const exports = {};
  const code = ts.transpileModule(src, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText;
  new Function('exports', 'require', code)(exports, (name) => dependencies[name] || require(name));
  return exports;
}
const {
  canUseMedical,
  availablePermissions,
  revenueCoverage,
  amount,
  paise,
  draftFor,
  payload,
  field,
  select,
  repeated,
  group,
  days,
  nextStage,
  rolesByType,
  localDateTime,
} = load('owner/model', { '../dates': load('dates') });

test('revenue availability follows the chosen business and the hospital integration status', () => {
  const hospital = { business_type: 'HOSPITAL' },
    medical = { business_type: 'MEDICAL' };
  const both = [hospital, medical];
  assert.equal(revenueCoverage(both), 'partial');
  assert.equal(revenueCoverage([hospital]), 'unavailable');
  assert.equal(revenueCoverage(both, hospital), 'unavailable');
  assert.equal(revenueCoverage(both, medical), 'full');
  assert.equal(revenueCoverage(both, hospital, true), 'full');
});

test('central staff access follows active medical assignments, with legacy POS fallback', () => {
  const hospital = { status: 'ACTIVE', primary_business_type: 'HOSPITAL', assignments: [] };
  const dual = { ...hospital, assignments: [{ business_type: 'MEDICAL', is_active: true }] };
  assert.equal(canUseMedical('RECEPTIONIST', dual), false);
  assert.equal(canUseMedical('DOCTOR', hospital), false);
  assert.equal(canUseMedical('DOCTOR', dual), true);
  assert.equal(canUseMedical('CASHIER', { ...dual, status: 'RESIGNED' }), false);
  assert.equal(canUseMedical('PHARMACIST', undefined, { response: { status: 404 } }), true);
  assert.equal(canUseMedical('PHARMACIST', undefined, { response: { status: 403 } }), false);
  assert.equal(canUseMedical('DOCTOR', undefined, new Error('Offline')), false);
});
test('permissions and lifecycle expose only valid owner actions', () => {
  assert.deepEqual(rolesByType.HOSPITAL, ['RECEPTIONIST', 'DOCTOR', 'OWNER']);
  assert.equal(
    availablePermissions('OWNER').some((p) => p.startsWith('clinical.')),
    false,
  );
  assert.ok(availablePermissions('DOCTOR').includes('clinical.prescribe'));
  assert.deepEqual(nextStage, {
    DRAFT: 'calculate',
    CALCULATED: 'review',
    REVIEWED: 'approve',
    APPROVED: 'finalize',
  });
});
test('integer paise round trips and no precision loss on a partial payment', () => {
  assert.equal(paise('123.45'), 12345);
  assert.equal(paise('0.29'), 29);
  assert.equal(paise('-0.09', true), -9);
  assert.equal(amount(4250010 - 12345), '₹42,376.65');
  assert.equal(amount(null), '—');
  for (const input of ['-1', 'NaN', '1.005', '1e3', '9999999999999999.99'])
    assert.throws(() => paise(input));
});
test('hidden and unrelated fields never reach a write, including permissions and org IDs', () => {
  const fields = [
    field('name', 'Name', 'text', true),
    field('role', 'Role', 'text', false, { when: () => false }),
    field('email', 'Email', 'email', false, { nullable: true }),
  ];
  const row = {
    organization_id: 'another',
    role: 'OWNER',
    name: ' Anita ',
    email: 'anita@example.test',
    custom_permissions: ['clinical.prescribe'],
  };
  assert.deepEqual(payload(fields, { ...row, email: '' }, row), { name: 'Anita', email: null });
  assert.throws(() => payload(fields, { name: ' ' }), /Required/);
});
test('salary form preserves policy defaults and converts nested allowances once', () => {
  const fields = [
    field('basic_amount_paise', 'Base', 'money', true),
    repeated('allowances', 'Allowance', [field('amount_paise', 'Amount', 'money', true)]),
    group('deduction_policy', 'Policy', [field('late_grace_count', 'Grace', 'number')]),
  ];
  const original = {
    basic_amount_paise: 1234500,
    allowances: [{ amount_paise: 1 }],
    deduction_policy: { late_grace_count: 3, deduct_unpaid_leave: true },
  };
  const draft = draftFor(fields, original);
  assert.equal(draft.allowances[0].amount_paise, '0.01');
  assert.deepEqual(payload(fields, draft, original), original);
});
test('attendance uses real local instants and permits overnight spans only in chronological order', () => {
  const fields = ['check_in_at', 'check_out_at'].map((k) => field(k, k, 'datetime', true));
  const row = payload(fields, { check_in_at: '2026-12-10 23:30', check_out_at: '2026-12-11 07:30' });
  assert.equal(Date.parse(row.check_out_at) - Date.parse(row.check_in_at), 8 * 3600000);
  assert.equal(localDateTime(row.check_in_at), '2026-12-10 23:30');
  assert.throws(() =>
    payload(fields, { check_in_at: '2026-12-10 23:30', check_out_at: '2026-12-10 07:30' }),
  );
  assert.throws(() =>
    payload(fields, { check_in_at: '2026-02-31 09:00', check_out_at: '2026-03-04 10:00' }),
  );
});
test('clinical schedule replacement needs at least one valid session', () => {
  const fields = [
    repeated(
      'schedules',
      'Session',
      [select('day_of_week', 'Day', days, true), field('start_time', 'Time', 'time', true)],
      true,
    ),
  ];
  assert.throws(() => payload(fields, { schedules: [] }));
  assert.throws(() => payload(fields, { schedules: [{ day_of_week: 'SUNDAY', start_time: '24:02' }] }));
  const row = { schedules: [{ day_of_week: 'WEDNESDAY', start_time: '08:15' }] };
  assert.deepEqual(payload(fields, row), row);
});

test('editing a break retains server precision for unmodified check-in and checkout', () => {
  const fields = ['check_in_at', 'check_out_at'].map((k) => field(k, k, 'datetime'));
  const saved = { check_in_at: '2026-12-10T20:30:29.347Z', check_out_at: '2026-12-11T04:50:17.128Z' };
  assert.deepEqual(payload(fields, draftFor(fields, saved), saved), saved);
});
