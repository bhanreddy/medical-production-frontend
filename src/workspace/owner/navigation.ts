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
  type LucideIcon,
} from 'lucide-react-native';

export type Nav = [string, string, LucideIcon, number?];
type Groups = [string, Nav[]][];
export const ownerLink: Nav = ['Owner workspace', '/owner', BriefcaseBusiness];
export const staffLink: Nav = ['My workspace', '/employee', BookUser];
const pos: Nav = ['Medical POS', '/dashboard', Store];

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
      pos,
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
export const medicalLink: Groups = [['Store', [pos]]];
