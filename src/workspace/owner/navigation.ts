import {
  Activity,
  Bell,
  BookUser,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  CalendarClock,
  Clock3,
  FileBarChart,
  Hospital,
  LayoutDashboard,
  Receipt,
  Settings,
  ShieldCheck,
  Store,
  Users,
  Wallet,
  Banknote,
  ClipboardList,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react-native';

export type Nav = [string, string, LucideIcon, number?];
export type Groups = [string, Nav[]][];
export const ownerLink: Nav = ['Owner workspace', '/owner', BriefcaseBusiness];
export const staffLink: Nav = ['My workspace', '/employee', BookUser];
export const posLink: Nav = ['Medical POS', '/dashboard', Store];
export const receptionLink: Nav = ['Hospital Reception', '/hospital', Hospital];

export const hospitalReceptionNav: Groups = [
  [
    '',
    [
      ['Reception dashboard', '/hospital', LayoutDashboard],
      ['Queue & tokens', '/hospital/queue', Clock3],
    ],
  ],
  [
    'Patients & visits',
    [
      ['Patients', '/hospital/patients', Users],
      ['Patient visits', '/hospital/visits', ClipboardList],
      ['Appointments', '/hospital/appointments', CalendarDays],
      ['Revisits', '/hospital/revisits', CalendarClock],
    ],
  ],
  [
    'Doctors & billing',
    [
      ['Doctor availability', '/hospital/doctors', Stethoscope],
      ['Billing & receipts', '/hospital/billing', Receipt],
      ['Daily collections', '/hospital/collections', Wallet],
    ],
  ],
  [
    'Reports',
    [['Hospital reports', '/hospital/reports', FileBarChart]],
  ],
];

export const management: Groups = [
  [
    '',
    [
      ['Overview', '/owner', LayoutDashboard],
      ['Notifications', '/owner/notifications', Bell],
    ],
  ],
  [
    'Organization',
    [
      ['Businesses & branches', '/owner/businesses', Building2],
      ['Hospitals', '/owner/hospitals', Hospital],
      ['Medical stores', '/owner/medical', Store],
      ['Employees', '/owner/employees', Users],
      ['Roles & permissions', '/owner/roles', ShieldCheck],
    ],
  ],
  [
    'Workforce',
    [
      ['Shifts', '/owner/shifts', CalendarClock],
      ['Attendance', '/owner/attendance', Clock3],
      ['Leave & holidays', '/owner/leaves', CalendarDays],
      ['Salary structures', '/owner/salaries', Banknote],
      ['Payroll', '/owner/payroll', Wallet],
      ['Payslips', '/owner/payslips', Receipt],
    ],
  ],
  [
    'Finance',
    [
      ['Financial summary', '/owner/finance', Wallet],
      ['Owner reports', '/owner/reports', FileBarChart],
    ],
  ],
  [
    'Account',
    [
      ['Activity log', '/owner/activity', Activity],
      ['Owner settings', '/owner/settings', Settings],
    ],
  ],
];
export const selfService: Groups = [
  [
    '',
    [
      ['My day', '/employee', LayoutDashboard],
      ['My attendance', '/employee/attendance', Clock3],
      ['My leave', '/employee/leaves', CalendarDays],
      ['My salary', '/employee/salary', Wallet],
      ['My payslips', '/employee/payslips', Receipt],
    ],
  ],
];
