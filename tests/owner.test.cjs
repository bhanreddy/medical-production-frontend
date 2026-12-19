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
const model = load('owner/model', { '../dates': load('dates') });
const { staffLoginFields, staffLoginBody, additionalRoles, editAccessFields, editStaffBody } = load(
  'owner/staffLogin',
  { './model': model },
);
const {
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

  localDateTime,
} = model;

test('employee edits preserve the login and roles unless explicitly changed', () => {
  const staff = {
    status: 'ACTIVE',
    primary_role: 'MEDICAL_OPERATOR',
    additional_roles: ['MEDICAL_SUPERVISOR'],
    user_id: 'existing',
    login_email: 'original@example.invalid',
    account_role: 'STAFF',
  };
  const submit = (patch) => {
    const draft = { ...staff, ...patch };
    const specs = editAccessFields(staff, ['MEDICAL_OPERATOR', 'MEDICAL_SUPERVISOR'], draft);
    return editStaffBody(staff, payload(specs, draft, staff));
  };
  assert.deepEqual(submit({ edit_login: false, password: 'stale secret' }), {});
  assert.deepEqual(submit({ edit_login: true, password: '', confirm_password: '' }), {});
  assert.deepEqual(submit({ edit_login: true, login_email: ' new@example.invalid ' }), {
    login_email: 'new@example.invalid',
  });
  assert.deepEqual(submit({ additional_roles: [] }), {
    primary_role: 'MEDICAL_OPERATOR',
    additional_roles: [],
  });
  assert.deepEqual(
    submit({
      primary_role: 'MEDICAL_SUPERVISOR',
      additional_roles: ['MEDICAL_SUPERVISOR', 'MEDICAL_OPERATOR'],
    }),
    { primary_role: 'MEDICAL_SUPERVISOR', additional_roles: ['MEDICAL_OPERATOR'] },
  );
  const password = ' another password ';
  assert.throws(() => submit({ edit_login: true, password }), /Confirm new password/);
  assert.throws(() => submit({ edit_login: true, password, confirm_password: 'wrong' }), /do not match/);
  assert.deepEqual(submit({ edit_login: true, password, confirm_password: password }), { password });
});

test('existing staff can receive a first login and protected owner edits never send credentials', () => {
  const staff = { status: 'ACTIVE', primary_role: 'DOCTOR', additional_roles: [] };
  const draft = { ...staff, edit_login: true, login_email: 'new@example.invalid', owner_access: true };
  const fields = editAccessFields(staff, ['DOCTOR', 'NURSE'], draft);
  assert.throws(() => payload(fields, draft), /New password.*Required/);
  const body = editStaffBody(
    staff,
    payload(fields, { ...draft, password: 'new secret', confirm_password: 'new secret' }),
  );
  assert.deepEqual(body, { login_email: draft.login_email, password: 'new secret', owner_access: true });
  const owner = { ...staff, user_id: 'owner', owner_access: true, account_role: 'OWNER' };
  const specs = editAccessFields(owner, ['DOCTOR', 'NURSE'], draft, 'owner');
  const attempted = payload(specs, { ...draft, additional_roles: ['NURSE'], password: 'new secret' });
  assert.deepEqual(editStaffBody(owner, attempted), { primary_role: 'DOCTOR', additional_roles: ['NURSE'] });
});

test('staff logins require matching passwords and preserve the exact typed password', () => {
  const draft = { login_method: 'password', email: ' qa@example.invalid ', password: ' pass phrase ' };
  const submit = (changes) => {
    const row = { ...draft, ...changes };
    return staffLoginBody(payload(staffLoginFields(row), row));
  };
  assert.throws(() => submit({ email: '' }), /Login email.*Required/);
  assert.throws(() => submit({ email: 'invalid' }), /valid email/);
  assert.throws(() => submit({ password: 'short' }), /at least 8/);
  assert.throws(() => submit({ password: 'x'.repeat(129) }), /up to 128/);
  assert.throws(() => submit({ password: ' '.repeat(8), confirm_password: ' '.repeat(8) }), /spaces/);
  assert.throws(() => submit({}), /Confirm password.*Required/);
  assert.throws(() => submit({ confirm_password: 'pass phrase' }), /do not match/);
  assert.deepEqual(submit({ confirm_password: draft.password }), {
    email: 'qa@example.invalid',
    password: draft.password,
    invite_auth_user: false,
  });
});

test('staff roles share one account and owner access requires an explicit choice', () => {
  const field = additionalRoles(['MEDICAL_OPERATOR', 'MEDICAL_SUPERVISOR'], 'MEDICAL_OPERATOR');
  assert.deepEqual(
    field.options.map((o) => o.value),
    ['MEDICAL_SUPERVISOR'],
  );
  const draft = {
    login_method: 'owner',
    email: 'stale@example.invalid',
    password: 'hidden',
    additional_roles: ['MEDICAL_SUPERVISOR'],
  };
  const body = payload([field, ...staffLoginFields(draft)], draft);
  assert.deepEqual(staffLoginBody(body, 'owner-id'), {
    user_id: 'owner-id',
    invite_auth_user: false,
    owner_access: true,
    additional_roles: draft.additional_roles,
  });
  assert.deepEqual(staffLoginBody({ ...body, login_method: 'none', owner_access: true }), {
    invite_auth_user: false,
    additional_roles: draft.additional_roles,
  });
  const invite = { login_method: 'invite', owner_access: true };
  assert.throws(() => payload(staffLoginFields(invite, true), invite), /Email.*Required/);
});

test('only a new login can send a password, even with stale form values', () => {
  const stale = { password: 'stale secret', confirm_password: 'stale secret', user_id: 'old' };
  const submit = (row, doctor = false) =>
    staffLoginBody(payload(staffLoginFields(row, doctor), { ...stale, ...row }));
  const defaults = draftFor(staffLoginFields({}));
  assert.equal(defaults.login_method, 'invite');
  assert.throws(() => submit(defaults), /Email.*Required/);
  assert.deepEqual(submit(defaults, true), { invite_auth_user: false });
  assert.deepEqual(submit({ login_method: 'none' }), { invite_auth_user: false });
  assert.deepEqual(submit({ login_method: 'invite', email: 'new@example.invalid' }), {
    email: 'new@example.invalid',
    invite_auth_user: true,
  });
  assert.throws(() => submit({ login_method: 'link', user_id: '' }), /Existing user ID/);
  assert.deepEqual(submit({ login_method: 'link' }), { invite_auth_user: false, user_id: 'old' });
  assert.deepEqual(staffLoginBody({ ...stale, employee_id: 'doctor' }), { employee_id: 'doctor' });
});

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

test('workspaces deny missing access and check permissions and module switches', () => {
  const { permits } = load('work/policy');
  const w = {
    business_type: 'MEDICAL',
    permissions: ['medical.pos.operate', 'clinical.nursing'],
    modules: [],
  };
  assert.equal(permits(undefined, '/billing/new'), false);
  assert.equal(permits(w, '/billing/new'), true);
  assert.equal(permits(w, '/owner/employees'), false);
  assert.equal(permits(w, '/work/constructor'), false);
  assert.equal(permits(w, '/work/__proto__'), false);
  assert.equal(permits(w, '/inventory/add'), false);
  assert.equal(permits(w, '/work/nursing'), false);
  assert.equal(permits({ ...w, modules: ['outpatient'] }, '/work/nursing'), false);
  const nurse = {
    business_type: 'HOSPITAL',
    permissions: ['clinical.chart', 'clinical.nursing'],
    modules: ['outpatient'],
  };
  assert.equal(permits(nurse, '/work/nursing'), true);
  assert.equal(permits(nurse, '/work/clinical'), false);
  assert.equal(permits(nurse, '/work/icu'), false);
  assert.equal(permits(w, '/hospital/visits'), false);
});
test('payroll lifecycle exposes only valid owner actions', () => {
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
  for (const input of ['-1', 'NaN', '1.005', '1e3', '9999999999999999.99']) assert.throws(() => paise(input));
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
  assert.throws(() => payload(fields, { check_in_at: '2026-12-10 23:30', check_out_at: '2026-12-10 07:30' }));
  assert.throws(() => payload(fields, { check_in_at: '2026-02-31 09:00', check_out_at: '2026-03-04 10:00' }));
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

test('login uses account role, then the assigned workplace and effective permissions', () => {
  const { accountHome, staffHome, permits } = load('work/policy');
  assert.equal(accountHome('OWNER'), '/owner');
  assert.equal(accountHome('OWNER', true), '/owner');
  assert.equal(accountHome('SUPER_ADMIN'), '/admin/dashboard');
  assert.equal(accountHome('STAFF'), '/work');
  const hospital = {
    business_type: 'HOSPITAL',
    permissions: ['hospital.reception.operate', 'medical.pos.operate'],
    modules: [],
  };
  const store = { ...hospital, business_type: 'MEDICAL' };
  assert.equal(staffHome(hospital), '/hospital');
  assert.equal(staffHome(store), '/dashboard');
  assert.equal(staffHome({ ...hospital, permissions: ['hospital.queue'] }), '/work');
  for (const path of ['/dashboard', '/billing', '/work/shop', '/owner'])
    assert.equal(permits(hospital, path), false);
  for (const path of [
    '/hospital',
    '/hospital/patients',
    '/owner/roles',
    '/settings/users',
    '/admin/dashboard',
  ])
    assert.equal(permits(store, path), false);
  assert.equal(permits(store, '/billing/new'), true);
  assert.equal(permits(hospital, '/hospital/patients'), true);
  assert.equal(permits(undefined, '/work'), false);
});

test('cashier financial details do not unlock a patient medication chart', () => {
  const { permits } = load('work/policy');
  const place = { business_type: 'MEDICAL', permissions: ['medical.pos.operate','medical.collections'] };
  assert.equal(permits(place, '/patients/qa-customer'), true);
  assert.equal(permits(place, '/patients/qa-customer/medications'), false);
});
