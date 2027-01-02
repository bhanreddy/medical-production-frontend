// Synthetic responses only. Run via scripts/smoke.cjs --owner.
const assert = require('node:assert/strict');
const { expoRoutes } = require('./parity.cjs');
const business = {
  name: 'City Hospital',
  id: 'hospital',
  business_type: 'HOSPITAL',
  is_active: true,
  status: 'active',
  branches: [{ name: 'Main', id: 'branch', status: 'active', is_active: true }],
};
const employee = {
  id: 'staff',
  user_id: 'user-1',
  email: 'contact@example.invalid',
  login_email: 'staff@example.invalid',
  account_role: 'RECEPTIONIST',
  additional_roles: ['NURSE'],
  roles: ['RECEPTIONIST', 'NURSE'],
  employee_code: 'EMP-01',
  full_name: 'QA Reception',
  primary_role: 'RECEPTIONIST',
  status: 'ACTIVE',
  primary_business_type: 'HOSPITAL',
  assignments: [],
};
const record = {
  id: 'pay',
  employee_name: employee.full_name,
  period_name: 'December',
  net_payable_paise: 49999,
  pending_amount_paise: 49999,
  status: 'FINALIZED',
  payment_status: 'UNPAID',
};
const fixtures = {
  '/owner/businesses': [business],
  '/owner/businesses/active': {},
  '/owner/dashboard': {
    business_metrics: {
      total_hospitals: 1,
      total_medical_stores: 0,
      net_profit_paise: 10000,
      combined_revenue_paise: 12000,
      total_expenses_paise: 2000,
    },
    employee_metrics: {
      active_employees: 1,
      present_today: 1,
      hospital_employees: 1,
      medical_employees: 0,
    },
  },
  '/owner/medical/overview': { businesses: [], today_bills_count: 0 },
  '/owner/hospitals/hospital': { ...business, doctors: [], receptionists: [employee] },
  '/owner/hospitals/metrics': { configured_resources: { receptionists_count: 1 } },
  '/owner/employees': [employee],
  '/owner/shifts': [{ id: 'morning', name: 'Morning', start_time: '09:00', end_time: '12:00' }],
  '/hospital/appointments': [
    { id: 'appt', doctor_id: 'doc', status: 'BOOKED', appointment_date: '2027-07-14', slot_start_time: '08:45' },
  ],
  '/hospital/patients/search': [{ id: 'patient', full_name: 'QA Patient', patient_code: 'P1' }],
  '/hospital/doctors': [{ doctor_id: 'doc', name: 'QA Doctor' }],
  '/hospital/doctors/doc/slots': {
    slots: [{ start_time: '09:00', end_time: '09:15', available: true }],
  },
  '/owner/employees/staff': employee,
  '/owner/attendance/live': { counts: { present: 1 }, present: [employee] },
  '/owner/roles': {
    MEDICAL: { CASHIER: { permissions: ['medical.pos.operate'] } },
    HOSPITAL: {
      RECEPTIONIST: { permissions: ['self.profile.read'] },
      DOCTOR: { permissions: [] },
      NURSE: { permissions: [] },
    },
  },
  '/owner/payroll': [record],
  '/owner/payroll/pay': record,
  '/owner/finance/summary': { accrual_summary: {}, cash_summary: {}, business_comparison: [] },
  '/owner/settings': { organization: {}, settings: {}, owner_profile: { display_name: 'QA' } },
  '/owner/settings/subscriptions': { clinics: [business], subscriptions: [] },
  '/owner/reports/consolidated': {
    report_name: 'Consolidated QA report',
    columns: ['metric', 'value'],
    rows: [{ metric: 'Sales', value: 1200 }],
  },
  '/employee/profile': { employee, assigned_business: business },
  '/employee/attendance/status': { checked_in: false },
  '/employee/shift': null,
  '/employee/leaves/balances': [{ leave_type_name: 'Paid leave', leave_type_id: 'paid' }],
  '/employee/salary': {
    current_structure: null,
    payroll_records: [record],
    payments: [],
    salary_history: [],
  },
};
async function checkOwner({ page, visit, login, btn, count, last }) {
  const routes = Array.from(expoRoutes().keys());
  await login();
  await visit('/owner/roles');
  await btn('Create role').click();
  await page.getByLabel('Role name *', { exact: true }).fill('Cash counter');
  await page.getByRole('checkbox', { name: 'Medical POS operate' }).click();
  await btn('Save').click();
  await page.getByLabel('Role name *', { exact: true }).waitFor({ state: 'hidden' });
  assert.equal(last('/owner/roles').scope, 'MEDICAL');
  assert.deepEqual(last('/owner/roles').permissions, ['medical.pos.operate']);
  await btn('Hospital').click();
  await btn('Create role').click();
  assert.equal(await page.getByRole('checkbox', { name: 'Select all', exact: true }).count(), 0);
  await page.getByLabel('Role name *', { exact: true }).fill('Triage support');
  await page.getByRole('checkbox', { name: 'Hospital queue' }).click();
  await btn('Save').click();
  await page.getByLabel('Role name *', { exact: true }).waitFor({ state: 'hidden' });
  assert.deepEqual(last('/owner/roles').permissions, ['hospital.queue']);
  assert.equal(last('/owner/roles').scope, 'HOSPITAL');
  assert.equal(last('/owner/roles').name, 'Triage support');
  await btn('Owner').click();
  await page.getByText(/Owners manage the organization/).waitFor();
  assert.equal(await btn('Create role').count(), 0);
  await visit('/owner/shifts');
  await btn('Assign shift').click();
  await page.getByRole('checkbox', { name: /QA Reception/ }).click();
  await btn('Save').click();
  await page.getByRole('checkbox', { name: /QA Reception/ }).waitFor({ state: 'hidden' });
  const assignment = last('/owner/shifts/assignments');
  assert.equal(assignment.employee_id, 'staff');
  assert.equal(assignment.employee_ids, undefined);
  assert.equal(assignment.shift_id, 'morning');
  await visit('/owner/hospitals');
  await btn('Approvals').click();
  await page.getByText('No pending refunds', { exact: true }).waitFor();
  await page.getByText('No closings awaiting verification', { exact: true }).waitFor();
  await visit('/owner/employees');
  await btn('Add employee').click();
  await btn('Business *').click();
  await btn('City Hospital').click();
  await btn('Branch').click();
  await btn('Main').click();
  await btn('Primary role *').click();
  await btn('Receptionist').click();
  await btn('Additional roles').click();
  const checkbox = (name) => page.getByRole('checkbox', { name, exact: true });
  assert.equal(await checkbox('Receptionist').count(), 0);
  await checkbox('Doctor').click();
  await checkbox('Nurse').click();
  await btn('Done').click();
  await page.getByLabel('Registration number', { exact: true }).fill('QA-Registration');
  await page.getByLabel('Full name *', { exact: true }).fill('QA Front Desk');
  await page.getByLabel('Email *', { exact: true }).fill('desk@example.invalid');
  await btn('Save').click();
  await page.waitForTimeout(350);
  const added = last('/owner/employees');
  assert.equal(added.invite_auth_user, true);
  assert.equal(added.password, undefined);
  assert.equal(added.branch_id, 'branch');
  assert.equal(added.role, 'RECEPTIONIST');
  assert.deepEqual(added.additional_roles, ['DOCTOR', 'NURSE']);
  assert.equal(added.registration_number, 'QA-Registration');
  assert.equal(added.owner_access, undefined);
  await btn('View').click();
  await btn('Edit employee').click();
  await btn('Additional roles').click();
  assert.equal(await checkbox('Nurse').isChecked(), true);
  await checkbox('Nurse').click();
  await checkbox('Doctor').click();
  await btn('Done').click();
  await checkbox('Change login credentials').click();
  const loginEmail = page.getByLabel('Login email', { exact: true });
  assert.equal(await loginEmail.inputValue(), employee.login_email);
  await loginEmail.fill('updated@example.invalid');
  const nextPassword = page.getByLabel('New password', { exact: true });
  assert.equal(await nextPassword.inputValue(), '');
  await nextPassword.fill(' changed password ');
  await btn('Show new password').click();
  assert.equal(await nextPassword.getAttribute('type'), 'text');
  await btn('Hide new password').click();
  await page.getByLabel('Confirm new password *', { exact: true }).fill('wrong password');
  await btn('Save').click();
  await page.getByText('Passwords do not match.', { exact: true }).waitFor();
  assert.equal(count('/owner/employees/staff'), 0);
  await page.getByLabel('Confirm new password *', { exact: true }).fill(' changed password ');
  await btn('Save').click();
  await nextPassword.waitFor({ state: 'hidden' });
  const changed = last('/owner/employees/staff');
  assert.equal(changed.primary_role, 'RECEPTIONIST');
  assert.deepEqual(changed.additional_roles, ['DOCTOR']);
  assert.equal(changed.login_email, 'updated@example.invalid');
  assert.equal(changed.email, employee.email);
  assert.equal(changed.password, ' changed password ');
  assert.equal(changed.confirm_password, undefined);
  assert.equal(changed.owner_access, undefined);
  fixtures['/owner/employees/staff'] = { ...employee, login_setup_required: true };
  await visit('/owner/employees');
  await btn('View').click();
  await page.getByText(/Login incomplete/).waitFor();
  await btn('Edit employee').click();
  await checkbox('Create login with password').click();
  assert.equal(await page.getByLabel('Login email *', { exact: true }).inputValue(), employee.login_email);
  const firstPassword = page.getByLabel('New password *', { exact: true });
  await firstPassword.fill('first password');
  await page.getByLabel('Confirm new password *', { exact: true }).fill('first password');
  await btn('Save').click();
  await firstPassword.waitFor({ state: 'hidden' });
  assert.equal(count('/owner/employees/staff'), 2);
  const repaired = last('/owner/employees/staff');
  assert.equal(repaired.password, 'first password');
  assert.equal(repaired.confirm_password, undefined);
  assert.equal(repaired.user_id, undefined);
  assert.equal(repaired.owner_access, undefined);
  fixtures['/owner/employees/staff'] = employee;
  await visit('/owner/hospitals');
  await btn('Reception').click();
  await btn('Add receptionist').click();
  const loginMethod = btn('Login method *');
  await loginMethod.click();
  await btn('Create login with password').click();
  const pass = page.getByLabel('Password *', { exact: true });
  const confirm = page.getByLabel('Confirm password *', { exact: true });
  assert.equal(await pass.getAttribute('type'), 'password');
  assert.equal(await confirm.getAttribute('type'), 'password');
  await page.getByLabel('Full name *', { exact: true }).fill('QA Receptionist');
  await page.getByLabel('Login email *', { exact: true }).fill('reception@example.invalid');
  await pass.fill('sample password');
  await confirm.fill('wrong password');
  await btn('Show password').click();
  assert.equal(await pass.getAttribute('type'), 'text');
  assert.equal(await confirm.getAttribute('type'), 'password');
  await btn('Hide password').click();
  await btn('Show confirm password').click();
  assert.equal(await pass.getAttribute('type'), 'password');
  assert.equal(await confirm.getAttribute('type'), 'text');
  await btn('Hide confirm password').click();
  assert.equal(await confirm.getAttribute('type'), 'password');
  await btn('Save').click();
  await page.getByText('Passwords do not match.', { exact: true }).waitFor();
  assert.equal(count('/owner/employees'), 1);
  await checkbox('Grant Owner access').click();
  await loginMethod.click();
  await btn('No login').click();
  assert.equal(await pass.count(), 0);
  assert.equal(await checkbox('Grant Owner access').count(), 0);
  await loginMethod.click();
  await btn('Create login with password').click();
  assert.equal(await pass.inputValue(), '');
  assert.equal(await confirm.inputValue(), '');
  await pass.fill(' sample password ');
  await confirm.fill(' sample password ');
  await btn('Save').click();
  await pass.waitFor({ state: 'hidden' });
  const staffLogin = last('/owner/employees');
  assert.equal(staffLogin.email, 'reception@example.invalid');
  assert.equal(staffLogin.password, ' sample password ');
  assert.equal(staffLogin.invite_auth_user, false);
  assert.equal(staffLogin.confirm_password, undefined);
  assert.equal(staffLogin.role, 'RECEPTIONIST');
  assert.equal(staffLogin.owner_access, undefined);
  await btn('Doctors').click();
  await btn('Add doctor').click();
  await btn('Additional roles').click();
  await checkbox('Nurse').click();
  await btn('Done').click();
  await loginMethod.click();
  await btn('Create login with password').click();
  await page.getByLabel('Full name *', { exact: true }).fill('QA Doctor');
  await page.getByLabel('Login email *', { exact: true }).fill('doctor@example.invalid');
  await pass.fill('test password');
  await confirm.fill('test password');
  await checkbox('Grant Owner access').click();
  await page.getByLabel('Registration number *', { exact: true }).fill('QA123');
  await page.getByLabel('Consultation fee (₹) *', { exact: true }).fill('250');
  await btn('Save').click();
  await pass.waitFor({ state: 'hidden' });
  assert.equal(last('/owner/hospitals/hospital/doctors').password, 'test password');
  assert.equal(last('/owner/hospitals/hospital/doctors').owner_access, true);
  assert.deepEqual(last('/owner/hospitals/hospital/doctors').additional_roles, ['NURSE']);
  await btn('Add doctor').click();
  await loginMethod.click();
  await btn('Use my owner account').click();
  assert.equal(await pass.count(), 0);
  await page.getByLabel('Full name *', { exact: true }).fill('QA Owner');
  await page.getByLabel('Registration number *', { exact: true }).fill('QA234');
  await page.getByLabel('Consultation fee (₹) *', { exact: true }).fill('250');
  await btn('Save').click();
  await loginMethod.waitFor({ state: 'hidden' });
  const linkedOwner = last('/owner/hospitals/hospital/doctors');
  assert.equal(linkedOwner.user_id, 'qa');
  assert.equal(linkedOwner.owner_access, true);
  assert.equal(linkedOwner.invite_auth_user, false);
  assert.equal(linkedOwner.password, undefined);
  const switchMenu = async () => {
    if (page.viewportSize().width < 760) await btn('More').click();
    await btn('Choose workplace').click();
  };
  const streams = [];
  page.on('request', (req) => {
    if (req.url().includes('/hospital/queue/events')) streams.push(req.url());
  });
  await switchMenu();
  await btn('River Hospital · Main wing').click();
  await page.waitForURL('**/work');
  await page.getByText('Doctor dashboard', { exact: true }).first().waitFor();
  await page.getByText('Example Patient', { exact: true }).first().waitFor();
  assert.deepEqual(streams, []);
  await page.getByText('Consultations', { exact: true }).first().waitFor();
  await switchMenu();
  await btn('Owner workspace').click();
  await page.waitForURL('**/owner');
  for (const p of routes.filter((route) => route.startsWith('/owner'))) await visit(p);
  await visit('/owner/payroll');
  await btn('View').click();
  await btn('Record payment').click();
  await page.getByLabel('Amount (₹) *', { exact: true }).fill('500');
  await btn('Payment method *').click();
  await btn('UPI').click();
  await btn('Record payment').click();
  await page.getByText(/exceeds the outstanding/).waitFor();
  const path = '/owner/payroll/payments';
  assert.equal(count(path), 0);
  await page.getByLabel('Amount (₹) *', { exact: true }).fill('123.45');
  await btn('Record payment').click();
  await page.waitForTimeout(400);
  assert.equal(last(path).amount_paise, 12345);
  assert.ok(last(path).idempotency_key);
  await visit('/owner/reports');
  await btn('Run report').click();
  await page.getByText('Consolidated QA report', { exact: true }).waitFor();
  await login('RECEPTIONIST');
  const unexpected = [];
  page.on('request', (req) => {
    if (/\/api\/(owner|inventory|clinics|sales)\//.test(req.url())) unexpected.push(req.url());
  });
  await visit('/owner/payroll', '/403');
  await visit('/inventory', '/403');
  await visit('/hospital/appointments');
  await btn('Book appointment').click();
  await btn('Existing patient').click();
  await btn('QA Patient (P1)').click();
  await btn('QA Doctor').click();
  await btn('Set specific time (optional)').waitFor();
  assert.equal(await btn('Book appointment').isEnabled(), true);
  await btn('Set specific time (optional)').click();
  await btn('09:00 AM – 09:15 AM').click();
  assert.equal(await btn('Book appointment').isEnabled(), true);
  await page.getByLabel('Search patient', { exact: true }).fill('another');
  assert.equal(await btn('Book appointment').isDisabled(), true);
  await btn('Cancel').click();
  await btn('Reschedule').click();
  await btn('09:00 AM – 09:15 AM').click();
  assert.equal(await btn('Use schedule override').count(), 0);
  await page.getByLabel('Reason for rescheduling *', { exact: true }).fill('Patient request');
  // Simulate another receptionist taking the last slot while this form is open.
  fixtures['/hospital/doctors/doc/slots'].slots[0].available = false;
  await btn('Save reschedule').click();
  await page.getByText(/This slot is no longer available/).waitFor();
  assert.equal(count('/hospital/appointments/appt/reschedule'), 0);
  await btn('Cancel').click();
  for (const p of routes.filter((route) => route.startsWith('/employee'))) await visit(p);
  await visit('/employee');
  await btn('Check in').click();
  await btn('Check in').click();
  await page.waitForTimeout(300);
  assert.deepEqual(last('/employee/attendance/check-in'), {});
  assert.deepEqual(unexpected, []);
}
module.exports = { fixtures, checkOwner };
