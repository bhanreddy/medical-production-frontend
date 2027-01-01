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
const datesMod = load('dates');
const model = load('owner/model', { '../dates': datesMod });
const { formatTime12, splitTime12, toTime24 } = datesMod;
const { staffLoginFields, staffLoginBody, additionalRoles, editAccessFields, editStaffBody, saveStaffChange } = load(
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

test('staff credentials never go to a server without workplace access support', async () => {
  const access = { workplaces: [] };
  const create = { invite_auth_user: false, password: 'test password' };
  const edit = { password: 'another password' };
  const send = assert.fail;
  await assert.rejects(saveStaffChange(undefined, create, send), /Nothing was saved/);
  await assert.rejects(saveStaffChange({}, edit, send), /Nothing was saved/);
  await assert.rejects(saveStaffChange(undefined, { invite_auth_user: true }, send), /Nothing was saved/);
  const legacy = async () => ({ user_id: 'placeholder' });
  await assert.rejects(saveStaffChange(access, create, legacy), /did not confirm/);
  await assert.rejects(saveStaffChange(access, edit, legacy), /did not confirm/);
  await assert.rejects(saveStaffChange(access, create, async () => ({ login_created: true })), /did not confirm/);
  await assert.rejects(saveStaffChange(access, edit, async () => ({
    user_id: 'placeholder', login_updated: true, login_setup_required: true,
  })), /did not confirm/);
  const created = { user_id: 'real', login_created: true };
  assert.equal(await saveStaffChange(access, create, async () => created), created);
  const updated = { user_id: 'real', login_updated: true };
  assert.equal(await saveStaffChange(access, edit, async () => updated), updated);
  assert.deepEqual(await saveStaffChange(undefined, { full_name: 'Profile' }, async (body) => body), { full_name: 'Profile' });
});

test('a placeholder account requires a first password even with an existing user ID', () => {
  const staff = {
    status: 'ACTIVE', primary_role: 'CASHIER', account_role: 'CASHIER',
    user_id: 'placeholder', login_email: 'cashier@example.invalid', login_setup_required: true,
  };
  const draft = { ...staff, edit_login: true };
  const fields = editAccessFields(staff, ['CASHIER'], draft);
  assert.equal(fields.find((f) => f.key === 'edit_login').label, 'Create login with password');
  assert.throws(() => payload(fields, draft), /New password.*Required/);
  const password = ' first password ';
  const body = payload(fields, { ...draft, password, confirm_password: password });
  assert.deepEqual(editStaffBody(staff, body), { password });
});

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

test('multi-employee shift checklist requires at least one ticked employee and preserves array values', () => {
  const fields = [
    field('employee_ids', 'Employees', 'employees', true),
    field('effective_from', 'Effective from', 'date', true),
  ];
  const initial = draftFor(fields);
  assert.deepEqual(initial, { employee_ids: [], effective_from: '' });
  assert.throws(() => payload(fields, { employee_ids: [], effective_from: '2026-12-21' }), /Employees.*Required/);
  assert.deepEqual(
    payload(fields, { employee_ids: ['emp-1', 'emp-2'], effective_from: '2026-12-21' }),
    { employee_ids: ['emp-1', 'emp-2'], effective_from: '2026-12-21' },
  );
});

test('shift assignments send one request per employee using the existing API contract', async () => {
  const { saveShiftAssignments } = load('owner/shiftAssignments');
  const requests = [];
  const shift = { shift_id: 'day', effective_from: '2026-12-21', branch_id: 'main' };
  const result = await saveShiftAssignments(
    { ...shift, employee_ids: ['a', 'b', 'a'] },
    async (request) => requests.push(request),
    assert.fail,
  );
  assert.deepEqual(result, { assigned_count: 2 });
  assert.deepEqual(requests, [{ ...shift, employee_id: 'a' }, { ...shift, employee_id: 'b' }]);
});

test('failed batch stops and a manual retry omits previously confirmed shift assignments', async () => {
  const { saveShiftAssignments } = load('owner/shiftAssignments');
  let draft = { shift_id: 'day', employee_ids: ['a', 'b', 'c'] };
  const sent = [];
  await assert.rejects(
    saveShiftAssignments(draft, async ({ employee_id }) => {
      sent.push(employee_id);
      if (employee_id === 'b') throw Error('offline');
    }, (patch) => { draft = { ...draft, ...patch }; }),
    /1 of 3 assignments confirmed/,
  );
  assert.deepEqual(sent, ['a', 'b']);
  assert.deepEqual(draft.employee_ids, ['b', 'c']);
  await saveShiftAssignments(draft, async ({ employee_id }) => sent.push(employee_id), assert.fail);
  assert.deepEqual(sent, ['a', 'b', 'b', 'c']);
});

test('multi-privilege clinical credential submissions send one request per privilege and retry only unconfirmed ones', async () => {
  const { saveClinicalCredentials } = load('owner/shiftAssignments');
  await assert.rejects(
    saveClinicalCredentials({ privileges: [], registration: 'REG-1' }, assert.fail, assert.fail),
    /Select at least one privilege/,
  );

  const sent = [];
  let draft = {
    employee_id: 'emp-1',
    registration: 'REG-1',
    expires_on: '2027-12-31',
    privileges: ['clinical.chart', 'hospital.doctor.operate', 'clinical.chart', 'clinical.order'],
  };
  await assert.rejects(
    saveClinicalCredentials(
      draft,
      async ({ privilege }) => {
        sent.push(privilege);
        if (privilege === 'hospital.doctor.operate') throw Error('timeout');
      },
      (patch) => {
        draft = { ...draft, ...patch };
      },
    ),
    /1 of 3 credentials confirmed/,
  );
  assert.deepEqual(sent, ['clinical.chart', 'hospital.doctor.operate']);
  assert.deepEqual(draft.privileges, ['hospital.doctor.operate', 'clinical.order']);

  const done = await saveClinicalCredentials(draft, async ({ privilege }) => sent.push(privilege), assert.fail);
  assert.deepEqual(done, { submitted_count: 2 });
  assert.deepEqual(sent, ['clinical.chart', 'hospital.doctor.operate', 'hospital.doctor.operate', 'clinical.order']);
});

test('doctor dashboard excludes unassigned worklist results even for multi-role users', () => {
  const { assignedVisits } = load('hospital/queueRows');
  const visits = [true, 1, false, 0, 'false', undefined].map((assigned) => ({ assigned }));
  assert.deepEqual(assignedVisits(visits), visits.slice(0, 2));
});

test('12-hour AM/PM time helpers classify and convert 24-hour times accurately', () => {
  assert.equal(formatTime12('00:00'), '12:00 AM');
  assert.equal(formatTime12('06:00'), '06:00 AM');
  assert.equal(formatTime12('12:00'), '12:00 PM');
  assert.equal(formatTime12('18:30'), '06:30 PM');
  assert.equal(formatTime12('23:59:00'), '11:59 PM');

  assert.deepEqual(splitTime12('00:15'), { text: '12:15', period: 'AM' });
  assert.deepEqual(splitTime12('06:00'), { text: '06:00', period: 'AM' });
  assert.deepEqual(splitTime12('12:00'), { text: '12:00', period: 'PM' });
  assert.deepEqual(splitTime12('18:00'), { text: '06:00', period: 'PM' });

  assert.equal(toTime24('06:00', 'AM'), '06:00');
  assert.equal(toTime24('06:00', 'PM'), '18:00');
  assert.equal(toTime24('12:00', 'AM'), '00:00');
  assert.equal(toTime24('12:00', 'PM'), '12:00');
  assert.equal(toTime24('6:05', 'PM'), '18:05');
  assert.equal(toTime24('18:30', 'AM'), '18:30');
  assert.equal(toTime24('00:15', 'PM'), '00:15');
  assert.equal(toTime24('24:00', 'AM'), null);
  assert.equal(toTime24('12:60', 'PM'), null);
});

test('multi-day doctor schedule requires at least one weekday and supports all 7 days', () => {
  const { multi } = model;
  const fields = [
    repeated(
      'schedules',
      'Session',
      [
        multi('days_of_week', 'Weekdays', days, [], { required: true }),
        field('start_time', 'Starts', 'time', true),
        field('end_time', 'Ends', 'time', true),
      ],
      true,
    ),
  ];
  assert.throws(
    () => payload(fields, { schedules: [{ days_of_week: [], start_time: '09:00', end_time: '17:00' }] }),
    /Weekdays.*Required/,
  );
  const valid = payload(fields, {
    schedules: [{ days_of_week: [...days], start_time: '09:00', end_time: '17:00' }],
  });
  assert.deepEqual(valid.schedules[0].days_of_week, days);
});

test('table layout helpers parse column specs and clamp viewport width cleanly', () => {
  const { tableMinWidth, tableWidth, parseColumnSpec } = load('tableLayout');
  assert.deepEqual(parseColumnSpec('consultation_fee_paise||1'), {
    key: 'consultation_fee_paise',
    title: undefined,
    weight: 1,
  });
  assert.deepEqual(parseColumnSpec('patient_code|Patient ID|1.2'), {
    key: 'patient_code',
    title: 'Patient ID',
    weight: 1.2,
  });
  assert.deepEqual(parseColumnSpec('name'), {
    key: 'name',
    title: undefined,
    weight: undefined,
  });
  const minW = tableMinWidth([0.7, 0.95, 1.2, 0.95, 0.65, 0.6, 0.85, 2.6]);
  assert.equal(tableWidth(1280, minW), 1280);
  assert.equal(tableWidth(760, minW), minW);
  assert.equal(tableWidth(0, minW), minW);
});

test('dashboard queue helpers retain active queue statuses and format wait minutes', () => {
  const { activeQueueRows, withWaitDisplay } = load('hospital/queueRows');
  const raw = [
    { id: '1', token_number: 'DO-001', status: 'WAITING', waiting_duration_seconds: 125 },
    { id: '2', token_number: 'DO-002', status: 'SKIPPED', waiting_duration_seconds: 480 },
    { id: '3', token_number: 'DO-003', status: 'CALLED', waiting_duration_seconds: 60 },
    { id: '4', token_number: 'DO-004', status: 'IN_CONSULTATION', waiting_duration_seconds: 300 },
    { id: '5', token_number: 'DO-005', status: 'COMPLETED', waiting_duration_seconds: 900 },
    { id: '6', token_number: 'DO-006', status: 'CANCELLED', waiting_duration_seconds: 50 },
    { id: '7', token_number: 'DO-007', status: 'TRANSFERRED', waiting_duration_seconds: 40 },
  ];
  assert.equal(withWaitDisplay(raw)[0].wait_display, '2m');
  const active = activeQueueRows(raw);
  assert.deepEqual(
    active.map((r) => [r.token_number, r.wait_display]),
    [
      ['DO-001', '2m'],
      ['DO-002', '8m'],
      ['DO-003', '1m'],
      ['DO-004', '5m'],
    ],
  );
});

test('summarizeDoctorQueue computes real queue counts and identifies next waiting patient', () => {
  const { summarizeDoctorQueue } = load('hospital/queueRows');
  const rows = [
    { id: '1', token_number: 'DO-001', status: 'COMPLETED', waiting_duration_seconds: 60 },
    { id: '2', token_number: 'DO-002', status: 'IN_CONSULTATION', waiting_duration_seconds: 120 },
    { id: '3', token_number: 'DO-003', status: 'CALLED', waiting_duration_seconds: 180 },
    { id: '4', token_number: 'DO-004', status: 'WAITING', waiting_duration_seconds: 240 },
    { id: '5', token_number: 'DO-005', status: 'SKIPPED', waiting_duration_seconds: 300 },
  ];
  const summary = summarizeDoctorQueue(rows);
  assert.equal(summary.waiting, 2);
  assert.equal(summary.called, 1);
  assert.equal(summary.inConsultation, 1);
  assert.equal(summary.completed, 1);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.nextWaiting.token_number, 'DO-004');
  assert.equal(summary.active.length, 4);
});
