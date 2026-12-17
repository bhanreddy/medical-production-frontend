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
  '/owner/employees/staff': employee,
  '/owner/attendance/live': { counts: { present: 1 }, present: [employee] },
  '/owner/roles': { HOSPITAL: { RECEPTIONIST: { permissions: ['self.profile.read'] } } },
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
  await visit('/inventory', '/employee');
  for (const p of routes.filter((route) => route.startsWith('/employee'))) await visit(p);
  await visit('/employee');
  await btn('Check in').click();
  await btn('Check in').click();
  await page.waitForTimeout(300);
  assert.deepEqual(last('/employee/attendance/check-in'), {});
  assert.deepEqual(unexpected, []);
}
module.exports = { fixtures, checkOwner };
