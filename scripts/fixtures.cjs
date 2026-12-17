const med = {
  barcode: '9876543210',
  name: 'QA medicine',
  id: '11111111-1111-4111-8111-111111111111',
  is_active: true,
  gst_rate: 12,
  total_stock: 10,
  medicine_batches: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      batch_number: 'A1',
      quantity_remaining: 10,
      expiry_date: '2030-01-01',
      mrp: 100,
      purchase_price: 70,
    },
  ],
};
const user = {
  full_name: 'Test Owner',
  is_active: true,
  id: 'qa',
  email: 'qa@example.test',
  name: 'Test Owner',
  clinic_id: 'test',
  role: 'OWNER',
};
const clinic = { name: 'Test Pharmacy', id: 'test', upi_vpa: 'sample@upi' };
const responses = {
  '/auth/me': { user },
  '/inventory/medicines/search': { results: [med] },
  '/inventory/medicines': { data: [med] },
  '/clinics/me': { data: clinic },
  '/reports/dashboard': {
    data: {
      today_revenue: 42860,
      today_bills: 16,
      week_revenue: 235427,
      daily_chart: [26000, 39000, 12000, 30000, 17000, 21000, 42860].map((revenue, i) => ({
        revenue,
        date: '2026-12-' + (10 + i),
        bills: 17,
      })),
      outstanding_receivable: 11200,
      outstanding_payable: 8900,
      recent_sales: [
        { id: 't1', invoice_number: 'PH-101', net_amount: 340, customers: { name: 'Customer' } },
      ],
    },
  },
  '/inventory/attention-counts': { data: { low_stock: 1, shortbook: 1 } },
  '/inventory/expiry-risk': { data: { items: [] } },
  '/prescriptions': { prescriptions: [] },
  '/admin/stats': {
    total_clinics: 1,
    active_clinics: 1,
    trial_clinics: 1,
    paid_clinics: 0,
    total_users: 1,
    plan_distribution: [{ plan: 'trial', count: 1 }],
  },
  '/admin/clinics/test/profile': { data: clinic },
  '/admin/clinics': { data: [clinic] },
  '/health': { status: 'ok' },
  '/subscriptions/current': { data: { subscription: null, plan: null } },
  '/patients/test/medication-history': {
    data: { patientName: 'Patient', allergies: [], activeMedications: [] },
  },
};
Object.assign(responses, {
  '/suppliers': { data: [{ id: 'vendor', name: 'QA Supplier', is_active: true }] },
  '/customers': { data: [{ id: 'customer', name: 'QA Customer', phone: '9000000000' }] },
  '/customers/customer': {
    data: { id: 'customer', name: 'QA Customer', outstanding_balance: 40, credit_limit: 120 },
  },
  '/prescriptions/test': {
    data: {
      id: 'test',
      prescription_number: 'RX1',
      status: 'NEEDS_REVIEW',
      items: [{ id: 'line1', raw_text: 'Medicine A', prescribed_quantity: 2 }],
    },
  },
  '/prescriptions': {
    success: true,
    total: 1,
    prescriptions: [{ id: 'test', prescription_number: 'RX1', status: 'NEEDS_REVIEW' }],
  },
  '/subscriptions/plans': {
    data: [
      {
        id: 'plan',
        name: 'trial',
        display_name: 'Trial',
        price_monthly: 0,
        limits: { max_users: 1, max_daily_bills: 10 },
      },
    ],
  },
  '/sales': { data: [], pagination: { total: 0, totalPages: 1 } },
  '/sales/receipt': {
    data: {
      id: 'receipt',
      invoice_number: 'QA100',
      created_at: '2026-06-01T05:15:00Z',
      paid_amount: 100,
      net_amount: 100,
      sale_items: [
        {
          quantity: 1,
          unit_price: 100,
          total: 100,
          medicines: { name: med.name },
          medicine_batches: med.medicine_batches[0],
        },
      ],
    },
  },
  '/subscriptions/verify-payment': { data: { subscription_id: 'qaSub' } },
  '/analytics/customer-insights': { data: { customer_segments: { regular: 5, lost: 1 } } },
  '/analytics/payment-behaviour': { data: { payment_mode_split: { cash: 10 }, outstanding_aging: {} } },
  '/analytics/revenue-trend': { data: [{ date: '01 May', revenue: 100 }] },
  '/analytics/medicine-performance': { data: [{ name: med.name, revenue: 100 }] },
  '/bulk/customers': { success: 1, failed: 0 },
});
// The web directory hook consumes the same pagination contract as the API.
for (const path of [
  '/customers',
  '/suppliers',
  '/expenses',
  '/purchases',
  '/sales',
  '/inventory/medicines',
]) {
  const result = (responses[path] ??= { data: [] });
  result.pagination = { page: 1, limit: 25, total: result.data.length, totalPages: 1 };
}
responses['/expenses/summary'] = { data: { summary: [], grand_total: 0 } };
responses['/reports/product-wise'] = { data: [] };
responses['/reports/profit-loss'] = { data: { net_revenue: 0, gross_revenue: 0 } };
responses['/admin/users'] = { data: [user] };
responses['/analytics/inventory-health'] = {
  data: { total_inventory_value: 700, expiry_risk_value: 0, turnover_ratio: '1.2x', days_of_supply: 10 },
};
responses['/analytics/purchase-intelligence'] = { data: { supplier_concentration: [], purchase_trend: [] } };
responses['/inventory/valuation'] = {
  data: {
    totalCostValuePaise: 70000,
    totalMrpValuePaise: 100000,
    totalUnitsOnHand: 10,
    healthScore: { score: 80, rating: 'GOOD' },
    potentialGrossMarginPct: 30,
    potentialGrossMarginPaise: 30000,
  },
};
responses['/inventory/classifications'] = {
  data: [
    { medicineId: med.id, movementClass: 'NORMAL', abcClass: 'C', daysOfCover: 10, avgDailySales30d: 1 },
  ],
};
responses['/subscriptions/plans'].data.push({
  id: 'pro',
  name: 'pro',
  display_name: 'Professional',
  price_monthly: 500,
  limits: { max_users: 4, max_daily_bills: 500 },
});
const session = {
  access_token: 'fixture',
  refresh_token: 'fake',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { ...user, user_metadata: { full_name: 'Test Owner' } },
};
responses['/auth/v1/token'] = session;
module.exports = { responses, user, med, session };
if (require.main === module) {
  require('node:http')
    .createServer((req, res) => {
      const route = new URL(req.url, 'http://localhost').pathname.replace(/^\/api\//, '/');
      console.log(req.method, route);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(responses[route] || { data: [], pagination: { total: 0, totalPages: 1 } }));
    })
    .listen(8196, '127.0.0.1');
}
