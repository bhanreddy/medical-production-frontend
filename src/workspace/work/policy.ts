export type Place = {
  branch_id: string;
  business_id: string;
  business_type: 'HOSPITAL' | 'MEDICAL';
  name: string;
  branch: string;
  roles: string[];
  permissions: string[];
  pending: string[];
  modules: string[];
  employee_id: string | null;
  pharmacy_branch_id?: string | null;
};
export type Access = { workplaces: Place[]; staff_workplaces?: Place[]; version: string };
export const desks: Record<string, [string, string[], string?]> = {
  clinical: [
    'Consultations',
    ['hospital.doctor.operate', 'clinical.order', 'clinical.prescribe'],
    'outpatient',
  ],
  nursing: ['Nursing station', ['clinical.nursing', 'clinical.administer'], 'outpatient'],
  assignments: ['Care teams', ['hospital.assign'], 'outpatient'],
  diagnostics: [
    'Diagnostic worklist',
    [
      'hospital.lab',
      'hospital.lab.collect',
      'hospital.imaging',
      'clinical.lab.sign',
      'clinical.imaging.sign',
    ],
    'outpatient',
  ],
  beds: ['Admissions & beds', ['hospital.admissions', 'hospital.assign', 'clinical.nursing'], 'inpatient'],
  ledger: ['Deposits & settlement', ['hospital.billing'], 'outpatient'],
  emergency: ['Emergency', ['clinical.acute'], 'acute'],
  icu: ['Intensive care', ['clinical.acute'], 'acute'],
  theatre: ['Operating theatre', ['clinical.acute'], 'acute'],
  support: [
    'Ward & facilities',
    ['hospital.tasks', 'hospital.team', 'hospital.transport', 'hospital.clean'],
    'inpatient',
  ],
  pharmacy: ['Dispensing queue', ['medical.dispense']],
  shop: [
    'Counter & stock tasks',
    [
      'medical.pos.operate',
      'medical.tasks',
      'medical.team',
      'medical.approve',
      'medical.stock.count',
      'medical.returns.request',
    ],
  ],
  overview: ['Store report', ['medical.reports.read']],
  team: ['Roster & attendance', ['medical.team', 'hospital.team']],
  credentials: ['Clinical approvals', ['clinical.credentials.review']],
};
const routes: Record<string, string[]> = {
  '/hospital': ['hospital.reception.operate'],
  '/hospital/appointments': ['hospital.reception.operate'],
  '/hospital/doctors': ['hospital.doctors.manage', 'hospital.queue', 'hospital.reception.operate'],
  '/hospital/patients': ['hospital.records', 'hospital.reception.operate'],
  '/hospital/visits': ['hospital.reception.operate'],
  '/hospital/revisits': ['hospital.reception.operate'],
  '/hospital/queue': ['hospital.queue'],
  '/hospital/collections': ['hospital.collections'],
  '/hospital/billing': ['hospital.billing'],
  '/hospital/reports': ['hospital.reports.read'],
  '/employee': ['self.profile.read'],
  '/employee/attendance': ['self.attendance.mark'],
  '/employee/leaves': ['self.leaves.request'],
  '/employee/salary': ['self.salary.read'],
  '/employee/payslips': ['self.payslip.download'],
  '/sales': ['medical.pos.operate'],
  '/pos': ['medical.pos.operate'],
  '/billing': ['medical.pos.operate'],
  '/billing/new': ['medical.pos.operate'],
  '/inventory': ['medical.inventory.read'],
  '/schedule-h1': ['medical.dispense','medical.reports.read'],
  '/inventory/moves':['medical.transfer'],
  '/inventory/cold':['medical.inventory.manage'],
  '/inventory/retention':['medical.approve'],
  '/inventory/handoffs':['medical.dispense'],
  '/inventory/catalogue':['medical.inventory.manage'],
  '/inventory/recovery':['medical.inventory.manage'],
  '/inventory/stocktakes': ['medical.stock.count','medical.inventory.manage'],
  '/cashier-shifts': ['medical.pos.operate'],
  '/inventory/add': ['medical.inventory.manage'],
  '/inventory/reorder': ['medical.inventory.manage'],
  '/inventory/command-center': ['medical.inventory.manage'],
  '/inventory/expiry-recall': ['medical.inventory.manage'],
  '/customers': ['medical.pos.operate'],
  '/patients': ['medical.pos.operate'],
  '/prescriptions': ['medical.dispense'],
  '/suppliers': ['medical.procurement.manage'],
  '/alerts': ['medical.inventory.read'],
  '/sale-success': ['medical.pos.operate'],
  '/shortbook': ['medical.tasks'],
  '/price-books': ['medical.inventory.manage'],
  '/purchases': ['medical.procurement.manage'],
};
export function permits(w: Place | undefined, path: string) {
  if (!w) return false;
  const medical = w.business_type === 'MEDICAL';
  if (path === '/dashboard') return medical;
  if (path === '/work') return true;
  if (path.startsWith('/employee')) return routes[path]?.some((k) => w.permissions.includes(k)) ?? false;
  if (path.startsWith('/work/')) {
    const name = path.slice(6);
    if (!Object.prototype.hasOwnProperty.call(desks, name)) return false;
    const desk = desks[name];
    if (desk[2] && medical) return false;
    if (['pharmacy', 'shop', 'overview'].includes(name) && !medical) return false;
    if (
      ['clinical', 'nursing', 'emergency', 'icu', 'theatre'].includes(name) &&
      !w.permissions.includes('clinical.chart')
    )
      return false;
    return (
      !!desk && (!desk[2] || w.modules.includes(desk[2])) && desk[1].some((k) => w.permissions.includes(k))
    );
  }
  if (path.startsWith('/hospital') !== (w.business_type === 'HOSPITAL')) return false;
  const keys =
    routes[path] ||
    (/^\/sales\/[^/]+$/.test(path)
      ? routes['/billing']
      : /^\/purchases\/[^/]+$/.test(path)
        ? routes['/purchases']
        : /^\/suppliers\/[^/]+$/.test(path)
          ? routes['/suppliers']
          : /^\/inventory\/[^/]+$/.test(path)
            ? routes['/inventory']
            : /^\/patients\/[^/]+$/.test(path)
              ? routes['/customers']
            : /^\/patients\//.test(path)
              ? ['medical.dispense']
              : []);
  return keys.some((k) => w.permissions.includes(k));
}

// Only the server-provided assignment determines the landing page. A URL never selects a branch.
export function staffHome(place: Place) {
  if (place.business_type === 'MEDICAL') return '/dashboard';
  return permits(place, '/hospital') ? '/hospital' : '/work';
}

export function accountHome(role: string | undefined, clinicView = false) {
  if (role === 'OWNER') return '/owner';
  if (role === 'SUPER_ADMIN') return clinicView ? '/dashboard' : '/admin/dashboard';
  return '/work';
}
