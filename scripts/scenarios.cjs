// Each scenario starts with a fresh page navigation. Only local fixture data is used.
const button = (name) => (page) => page.getByRole('button', { name }).first().click();
module.exports = [
  { path: '/customers', label: 'Loading', fixture: 'pending' },
  { path: '/customers', label: 'Empty', fixture: 'empty' },
  { path: '/customers', label: 'Error', fixture: 'error' },
  { path: '/customers', label: 'Add customer', open: button(/add customer/i) },
  { path: '/suppliers', label: 'Add supplier', open: button(/add supplier/i) },
  { path: '/expenses', label: 'Record expense', open: button(/record expense/i) },
  { path: '/inventory', label: 'Add batch', open: button(/add batch/i) },
  { path: '/purchases/new', label: 'Add item', open: button(/add item/i) },
  { path: '/dashboard', label: 'Notifications', open: button(/notifications/i) },
  { path: '/dashboard', label: 'Account ID', open: button(/open account id/i) },
  {
    path: '/login',
    label: 'Reset request',
    open: (page) =>
      page
        .getByText(/forgot password/i)
        .first()
        .click(),
  },
  {
    path: '/register',
    label: 'Your details',
    open: async (page) => {
      for (const [i, text] of ['Example Pharmacy', 'example-shop', '9000000000'].entries())
        await page.locator('input:visible').nth(i).fill(text);
      await button(/^continue$/i)(page);
    },
  },
];
