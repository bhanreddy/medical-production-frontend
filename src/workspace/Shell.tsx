import { Interaction } from './Interaction';
import { useGlassPreferences } from '@/components/glass/LiquidGlass';
import React, { useState, useEffect } from 'react';
import { View, Pressable, Modal, Keyboard, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, Stack, usePathname, useGlobalSearchParams, router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Receipt,
  ClipboardList,
  ShoppingCart,
  PackageSearch,
  Users,
  Building2,
  Wallet,
  FileBarChart,
  LineChart,
  BookOpen,
  Award,
  AlertTriangle,
  CalendarClock,
  Clock3,
  Settings,
  Upload,
  Store,
  Bell,
  RefreshCw,
  Search,
  ChevronRight,
  Activity,
  IdCard,
  UserRound,
} from 'lucide-react-native';
import NetInfo from '@react-native-community/netinfo';
import { useAuthStore } from '@/stores/authStore';
import { useRealtimeEvents } from '@/hooks/useRealtimeEvents';
import { store } from '@/utils/storage';
import { queryClient } from '@/api/queryClient';
import { InventoryAlertService } from '@/services/inventoryAlertService';
import { FestivalPosterGate } from '@/components/ui/FestivalPosterGate';
import { useView, clinicView } from './session';
import { useSpace, Col, T, Act, Line, Dialog, ThemeSwitch, Field, grow, Problem } from './ui';
import { useGet, useKeys, notify } from './data';
import {
  management,
  selfService,
  ownerLink,
  staffLink,
  posLink,
  receptionLink,
  hospitalReceptionNav,
  type Nav,
  type Groups,
} from './owner/navigation';
import { Dock } from './Dock';
import { Sidebar, NavigationItem } from './Sidebar';
import { useResource } from './owner/api';
import { canUseMedical } from './owner/model';
import { Account } from './Account';
const sections: Groups = [
  [
    '',
    [
      ['Dashboard', '/dashboard', LayoutDashboard, 1],
      ['Billing', '/billing', Receipt, 2],
      ['Prescriptions', '/prescriptions', ClipboardList],
      ['Purchases', '/purchases', ShoppingCart, 3],
      ['Inventory', '/inventory', PackageSearch, 4],
    ],
  ],
  [
    'People',
    [
      ['Customers', '/customers', Users, 5],
      ['Suppliers', '/suppliers', Building2, 6],
    ],
  ],
  [
    'Finance',
    [
      ['Expenses', '/expenses', Wallet, 7],
      ['Reports', '/reports', FileBarChart, 8],
      ['Analytics', '/analytics', LineChart, 9],
    ],
  ],
  [
    'Commercial',
    [
      ['Price Books', '/price-books', BookOpen],
      ['Loyalty & Tiers', '/loyalty', Award],
    ],
  ],
  [
    'Operations',
    [
      ['Expiry & recalls', '/inventory/expiry-recall', CalendarClock],
      ['Reorder', '/inventory/reorder', PackageSearch],
      ['Inventory intelligence', '/inventory/command-center', LineChart],
    ],
  ],
  [
    'Account',
    [
      ['Settings', '/settings', Settings, 10],
      ['Import data', '/settings/import', Upload, 11],
    ],
  ],
];
const adminNav: Groups = [
  [
    'Super Admin',
    [
      ['Dashboard', '/admin/dashboard', LayoutDashboard],
      ['All Clinics', '/admin/clinics', Building2],
      ['All Users', '/admin/users', Users],
      ['System Health', '/admin/system', Activity],
    ],
  ],
];
const shortcuts: Nav[] = [
  ['New invoice', '/billing/new', Receipt, 12],
  ['New purchase', '/purchases/new', ShoppingCart],
  ['Shortbook', '/shortbook', ClipboardList],
  ['Expiry alerts', '/alerts', Bell],
  ['Clinic profile', '/settings/clinic', Store],
  ['Invoice settings', '/settings/invoice', Receipt],
  ['Staff & access', '/settings/users', Users],
  ['Billing & plans', '/settings/billing', Wallet],
];
const ownerOnly = ['/settings/users', '/settings/import', '/settings/billing'];
export default function Shell() {
  const auth = useAuthStore(),
    path = usePathname(),
    view = useView();
  const admin = path.startsWith('/admin'),
    role = auth.user?.role;
  useEffect(() => {
    if (admin && useView.getState().id) clinicView();
  }, [admin]);
  const params = useGlobalSearchParams();
  const order = params.merchantOrderId || params.merchant_order_id;
  if (
    (!auth.isAuthenticated || auth.locked) &&
    path === '/settings/billing' &&
    typeof order === 'string' &&
    order.trim()
  ) {
    return (
      <Redirect
        href={{
          pathname: auth.locked ? '/pin' : '/login',
          params: {
            paymentReturn: '/settings/billing?merchantOrderId=' + encodeURIComponent(order.trim()),
          },
        }}
      />
    );
  }
  if (!auth.isAuthenticated) return <Redirect href="/login" />;
  if (auth.locked) return <Redirect href="/pin" />;
  if (
    (admin && role !== 'SUPER_ADMIN') ||
    (ownerOnly.includes(path) && !['OWNER', 'SUPER_ADMIN'].includes(role || ''))
  )
    return <Redirect href="/403" />;
  if (!view.id && role === 'SUPER_ADMIN' && path === '/dashboard')
    return <Redirect href="/admin/dashboard" />;
  const owner = role === 'OWNER' || (role === 'SUPER_ADMIN' && !!view.id);
  const reception = path.startsWith('/hospital');
  if (path.startsWith('/owner') && !owner) return <Redirect href="/403" />;
  if (reception && !owner && role !== 'RECEPTIONIST') return <Redirect href="/403" />;
  if (!owner && !admin && role !== 'SUPER_ADMIN') return <EmployeeGate />;
  if (path.startsWith('/employee')) return <Redirect href="/403" />;
  return <Workspace admin={admin} owner={owner} />;
}

function EmployeeGate() {
  const path = usePathname(),
    role = useAuthStore((s) => s.user?.role);
  const profile = useResource('/employee/profile');
  const self = path.startsWith('/employee');
  const reception = path.startsWith('/hospital');
  const medical = canUseMedical(role, profile.data?.employee, profile.error);
  const canReception = role === 'RECEPTIONIST';
  if (!self && profile.isPending)
    return (
      <SafeAreaView>
        <T>Checking workspace access…</T>
      </SafeAreaView>
    );
  if (canReception && !self && !reception) return <Redirect href="/hospital" />;
  if (!canReception && !self && !medical) return <Redirect href="/employee" />;
  return (
    <Workspace
      admin={false}
      medical={medical && !!profile.data?.employee}
      canReception={canReception}
      employeeName={profile.data?.assigned_business?.name}
    />
  );
}
function Live() {
  useRealtimeEvents();
  return <FestivalPosterGate />;
}
function Workspace({
  admin,
  owner,
  medical,
  canReception,
  employeeName,
}: {
  admin: boolean;
  owner?: boolean;
  medical?: boolean;
  canReception?: boolean;
  employeeName?: string;
}) {
  const { c, dark, phone, small, wide, muted, subtle } = useSpace(),
    user = useAuthStore((s) => s.user),
    view = useView(),
    path = usePathname();
  const initials = (user?.name?.trim() || user?.email?.trim() || '')
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join('')
    .toLocaleUpperCase();
  const [dialog, open] = useState(''),
    [q, setQ] = useState(''),
    [index, setIndex] = useState(0),
    [keyboard, kb] = useState(false),
    [offline, offlineSet] = useState(false),
    [busy, setBusy] = useState(false);
  const [pref, setPref] = useState(() => store.getString('nexsyrus.sidebar.collapsed'));
  const { reduceMotion } = useGlassPreferences();
  const [skip, showSkip] = useState(false);
  // Keep tablet content at full width when expanding navigation over the rail.
  const compact = !wide || pref === 'true',
    ok = (p: string) => !ownerOnly.includes(p) || ['SUPER_ADMIN', 'OWNER'].includes(user?.role || '');
  const managing = path.startsWith('/owner'),
    reception = path.startsWith('/hospital'),
    self = path.startsWith('/employee');
  const storeView = !admin && !managing && !reception && !self;
  const homePath = admin ? '/admin/dashboard' : managing ? '/owner' : reception ? '/hospital' : self ? '/employee' : '/dashboard';
  const workspaceLinks: Nav[] = [];
  if (owner) {
    if (managing) workspaceLinks.push(posLink, receptionLink);
    else if (reception) workspaceLinks.push(ownerLink, posLink);
    else if (storeView) workspaceLinks.push(ownerLink, receptionLink);
  } else if (reception && canReception) {
    workspaceLinks.push(staffLink);
  } else if (self) {
    if (medical) workspaceLinks.push(posLink);
    if (canReception) workspaceLinks.push(receptionLink);
  } else if (storeView && medical) {
    workspaceLinks.push(staffLink);
  }
  const groups: Groups = admin
    ? adminNav
    : managing
      ? management
      : reception
        ? hospitalReceptionNav
        : self
          ? selfService
          : sections.map(([title, links]) => [title, links.filter((item) => ok(item[1]))]);
  const pages = groups.flatMap((g) => g[1]);
  const items = [
    ...workspaceLinks,
    ...pages,
    ...(storeView ? shortcuts.filter((item) => ok(item[1])) : []),
  ];
  // Shortcuts can own the breadcrumb while a parent page stays selected in the sidebar.
  const current = (list: Nav[]) =>
    list
      .filter((i) => i[1] === path || path.startsWith(i[1] + '/'))
      .sort((a, b) => b[1].length - a[1].length)[0];
  const active = current(items);
  const selectedPage = current(pages);
  const profile = useGet('/clinics/me', undefined, storeView);
  const shop = managing
    ? 'Owner workspace'
    : reception
      ? employeeName || 'Hospital Reception'
      : self
        ? employeeName || 'My workspace'
        : admin
          ? 'Nexsyrus'
          : profile.data?.name || view.name || 'Medical shop';
  const alerts = useQuery({
    queryKey: ['clinic-header-alerts'],
    queryFn: InventoryAlertService.getCounts,
    enabled: storeView,
    staleTime: 30000,
  });
  const counts = alerts.data,
    alertRows: [string, number, string][] = [
      ['Low stock', counts?.lowStock || 0, '/inventory?focus=low_stock'],
      ['Expiring soon', counts?.expiry || 0, '/inventory?focus=expiring'],
      ['Reorder queue', counts?.shortbook || 0, '/shortbook'],
    ];
  const total = alertRows.reduce((a, r) => a + r[1], 0);
  const matches = items
    .filter(([name, p]) =>
      q
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((x) =>
          (
            name +
            ' ' +
            p +
            (p === '/billing'
              ? ' sales invoices pos'
              : p === '/customers'
                ? ' patients'
                : p === '/inventory'
                  ? ' stock medicines batches'
                  : '')
          )
            .toLowerCase()
            .includes(x),
        ),
    )
    .slice(0, 8);
  function dismiss() {
    open('');
    setQ('');
  }
  function jump(p: string) {
    dismiss();
    router.navigate(p as never);
  }
  useEffect(() => {
    open('');
    setQ('');
  }, [path]);
  useEffect(() => {
    if (wide && !small && dialog === 'menu') open('');
  }, [wide, small, dialog]);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', () => kb(true)),
      b = Keyboard.addListener('keyboardDidHide', () => kb(false)),
      off = NetInfo.addEventListener((s) => offlineSet(s.isConnected === false));
    return () => {
      a.remove();
      b.remove();
      off();
    };
  }, []);
  useKeys((e) => {
    if (dialog === 'Search workspace pages') {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setIndex(
          (index + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % Math.max(1, matches.length),
        );
      } else if (e.key === 'Enter' && matches[index]) {
        e.preventDefault();
        jump(matches[index][1]);
      }
      return;
    }
    if (
      dialog ||
      admin ||
      document.querySelector('[aria-modal="true"]') ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)
    )
      return;
    if (!/^F\d+$/.test(e.key)) return;
    if (
      (path === '/purchases/new' && ['F4', 'F6', 'F12'].includes(e.key)) ||
      (path === '/inventory' && e.key === 'F6')
    )
      return;
    const dest = items.find((i) => 'F' + i[3] === e.key);
    if (dest) {
      e.preventDefault();
      jump(dest[1]);
    }
  });
  function link(item: Nav) {
    return (
      <NavigationItem key={item[1]} item={item} selected={active?.[1] === item[1]} onPress={dismiss} />
    );
  }
  const sidebar = (drawer: boolean) => (
    <Sidebar
      key={homePath}
      shop={shop}
      logo={storeView ? profile.data?.logo_url : undefined}
      subtitle={admin ? 'Super admin' : storeView ? 'Nexsyrus POS' : 'Nexsyrus'}
      userName={user?.name || user?.email}
      groups={groups}
      workspaceLinks={workspaceLinks}
      selected={selectedPage?.[1]}
      compact={!drawer && compact}
      drawer={drawer}
      homePath={homePath}
      openGroup={open}
      dismiss={dismiss}
      toggle={() => {
        if (!wide) return open('menu');
        setPref(String(!compact));
        store.set('nexsyrus.sidebar.collapsed', String(!compact));
      }}
    />
  );
  const searchButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Search workspace pages"
      onPress={() => {
        setIndex(0);
        open('Search workspace pages');
      }}
      style={({ pressed }) => ({
        width: small ? '100%' : wide ? 355 : 215,
        minHeight: 39,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.border,
        flexDirection: 'row',
        gap: 10,
        alignItems: 'center',
        paddingHorizontal: 14,
        backgroundColor: pressed ? subtle : c.surface,
      })}
    >
      <Search color={muted} size={17} />
      <T muted size={phone ? 15 : 13} lines={1} style={grow}>
        Search workspace pages
      </T>
    </Pressable>
  );
  const dock: Nav[] = admin
    ? adminNav[0][1].map(([name, url, icon], i) => [
        ['Home', 'Clinics', 'Users', 'Health'][i] || name,
        url,
        icon,
      ])
    : managing
      ? [
          ['Overview', '/owner', LayoutDashboard],
          ['Staff', '/owner/employees', Users],
          ['Payroll', '/owner/payroll', Wallet],
        ]
      : reception
        ? [
            ['Overview', '/hospital', LayoutDashboard],
            ['Queue', '/hospital/queue', Clock3],
            ['Patients', '/hospital/patients', Users],
            ...(canReception ? [['My day', '/employee', staffLink[2]] as Nav] : [['Owner', '/owner', ownerLink[2]] as Nav]),
          ]
        : self
          ? [
              ...selfService[0][1].slice(0, 3),
              ...(canReception ? [['Reception', '/hospital', receptionLink[2]] as Nav] : []),
            ]
          : [
            ['Home', '/dashboard', LayoutDashboard],
            ['Stock', '/inventory', PackageSearch],
            ['Sales', '/billing', Receipt],
            ...(owner
              ? [['Owner', '/owner', ownerLink[2]] as Nav]
              : medical
                ? [['My day', '/employee', staffLink[2]] as Nav]
                : []),
          ];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background, flexDirection: 'row' }}>
      {Platform.OS === 'web' && (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Skip to page content"
          onFocus={() => showSkip(true)}
          onBlur={() => showSkip(false)}
          onPress={() => {
            const main = document.getElementById('medpos-main');
            if (main) {
              main.tabIndex = -1;
              main.focus();
            }
          }}
          style={{
            position: 'absolute',
            zIndex: 999,
            top: skip ? 6 : -100,
            left: 10,
            padding: 12,
            backgroundColor: c.surface,
          }}
        >
          <T color={c.primary}>Skip to page content</T>
        </Pressable>
      )}
      {!small && sidebar(false)}
      <Col style={{ ...grow, gap: 0 }}>
        {!admin && (
          <Line
            style={{
              height: phone ? 54 : 64,
              gap: phone ? 5 : 12,
              flexWrap: 'nowrap',
              paddingHorizontal: phone ? 10 : 20,
              borderBottomWidth: small ? 0 : 1,
              borderColor: c.border,
              backgroundColor: c.surface,
            }}
          >
            {!small && (
              <T muted size={12}>
                Workspace
              </T>
            )}
            <ChevronRight size={13} color={muted} />
            <T bold size={13} style={grow} lines={1}>
              {path.endsWith('/medications')
                ? 'Medication history'
                : path === '/inventory/reorder'
                  ? 'Reorder & Shortbook'
                  : active?.[0] || 'Workspace'}
            </T>
            {!small && searchButton}
            <Act
              kind="outline"
              label="Refresh"
              compact
              only={!wide}
              icon={RefreshCw}
              busy={busy}
              onPress={async () => {
                setBusy(true);
                try {
                  await queryClient.invalidateQueries({ type: 'active' }, { throwOnError: true });
                  notify('Refreshed from server.');
                } catch {
                  notify('Refresh failed. Check your connection.', 'error');
                } finally {
                  setBusy(false);
                }
              }}
            />
            <ThemeSwitch />
            {!admin && !self && (
              <View>
                <Act
                  label="Open notifications"
                  compact
                  only
                  icon={Bell}
                  kind="quiet"
                  onPress={() => {
                    if (managing) return jump('/owner/notifications');
                    void alerts.refetch();
                    open('Notifications');
                  }}
                />
                {storeView && total > 0 && (
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      right: -2,
                      top: -3,
                      borderRadius: 12,
                      backgroundColor: c.danger,
                      paddingHorizontal: 5,
                    }}
                  >
                    <T color={c.text.inverse} size={10} bold>
                      {total > 99 ? '99+' : total}
                    </T>
                  </View>
                )}
              </View>
            )}
            <Interaction
              label="Open account ID"
              hitSlop={7}
              activeStyle={{
                backgroundColor: dark ? 'rgba(157, 183, 255, 0.24)' : 'rgba(36, 87, 230, 0.18)',
              }}
              onPress={() => open('Nexsyrus ID')}
              style={{
                borderRadius: 15,
                width: 30,
                height: 30,
                backgroundColor: dark ? 'rgba(157, 183, 255, 0.14)' : 'rgba(36, 87, 230, 0.1)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {initials ? (
                <T color={c.primary} bold size={11}>
                  {initials}
                </T>
              ) : (
                <UserRound size={16} color={c.primary} />
              )}
            </Interaction>
          </Line>
        )}
        {!admin && small && (
          <View
            style={{
              paddingHorizontal: 16,
              paddingBottom: 9,
              borderBottomWidth: 1,
              borderColor: c.border,
              backgroundColor: c.surface,
            }}
          >
            {searchButton}
          </View>
        )}
        {!!view.id && (
          <Line style={{ padding: 8, backgroundColor: c.warningLight }}>
            <T style={grow}>Viewing {view.name} as administrator</T>
            <Act
              label="Exit clinic view"
              compact
              kind="outline"
              onPress={() => router.replace('/admin/clinics')}
            />
          </Line>
        )}
        {offline && (
          <T style={{ padding: 10, backgroundColor: c.warningLight }}>
            Offline · Showing saved data. Reconnect to refresh.
          </T>
        )}
        <View nativeID="medpos-main" style={grow}>
          <Stack
            screenOptions={{
              headerShown: false,
              animation: 'none',
              contentStyle: { backgroundColor: c.background },
            }}
          />
        </View>
        {small && !keyboard && (
          <Dock
            items={dock}
            selected={storeView ? current(dock)?.[1] : path}
            menuOpen={dialog === 'menu'}
            onSelect={(url) => (url ? jump(url) : open('menu'))}
          />
        )}
      </Col>
      {dialog === 'menu' && (
        <Modal
          visible
          transparent
          animationType={reduceMotion ? 'none' : 'fade'}
          onRequestClose={dismiss}
        >
          <SafeAreaView style={{ flex: 1, backgroundColor: '#0006' }}>
            <Pressable accessible={false} style={{ position: 'absolute', inset: 0 }} onPress={dismiss} />
            {sidebar(true)}
          </SafeAreaView>
        </Modal>
      )}
      <Dialog
        title={dialog}
        drawer={dialog === 'Nexsyrus ID'}
        headerIcon={dialog === 'Nexsyrus ID' ? <IdCard size={21} color={c.primary} /> : undefined}
        headerAction={dialog === 'Nexsyrus ID' ? <ThemeSwitch /> : null}
        popover={dialog === 'Notifications'}
        open={!!dialog && dialog !== 'menu'}
        close={() => open('')}
      >
        {dialog === 'Search workspace pages' ? (
          <>
            <Field
              autoFocus
              label=""
              placeholder="Search workspace pages"
              value={q}
              onChange={(v) => {
                setQ(v);
                setIndex(0);
              }}
            />
            {!matches.length && <T muted>No matching pages</T>}
            {matches.map((item, i) => (
              <View
                key={item[1]}
                onPointerEnter={() => setIndex(i)}
                style={{ backgroundColor: index === i ? c.primaryLight : undefined }}
              >
                {link(item)}
              </View>
            ))}
          </>
        ) : dialog === 'Notifications' ? (
          <>
            <Problem error={alerts.error} retry={alerts.refetch} />
            {!alerts.error &&
              alertRows.map(([name, count, url], i) => {
                const Icon = [AlertTriangle, CalendarClock, ClipboardList][i];
                const description = count
                  ? [
                      count + (count === 1 ? ' medicine needs' : ' medicines need') + ' restocking',
                      count + (count === 1 ? ' batch needs' : ' batches need') + ' a review',
                      count + (count === 1 ? ' item is' : ' items are') + ' ready to reorder',
                    ][i]
                  : [
                      'Stock levels are healthy',
                      'No batches nearing expiry',
                      'Your reorder queue is clear',
                    ][i];
                return (
                  <Interaction
                    key={url}
                    label={name + ', ' + description}
                    onPress={() => jump(url)}
                    style={{ padding: 14, borderTopWidth: i ? 1 : 0, borderColor: c.border }}
                    activeStyle={{ backgroundColor: subtle }}
                  >
                    <Line style={{ flexWrap: 'nowrap' }}>
                      <View
                        style={{
                          padding: 8,
                          borderRadius: 10,
                          backgroundColor: [c.dangerLight, c.warningLight, c.primaryLight][i],
                        }}
                      >
                        <Icon size={18} color={[c.danger, c.warning, c.primary][i]} />
                      </View>
                      <Col style={{ ...grow, gap: 3 }}>
                        <T bold size={13}>
                          {name}
                        </T>
                        <T muted size={11}>
                          {description}
                        </T>
                      </Col>
                      {count > 0 && (
                        <View
                          style={{ paddingHorizontal: 6, borderRadius: 10, backgroundColor: c.primary }}
                        >
                          <T bold size={11} color={c.text.inverse}>
                            {count}
                          </T>
                        </View>
                      )}
                      <ChevronRight color={muted} size={14} />
                    </Line>
                  </Interaction>
                );
              })}
          </>
        ) : dialog === 'Nexsyrus ID' ? (
          <Account shop={shop} />
        ) : (
          groups.find((g) => g[0] === dialog)?.[1].map((i) => link(i))
        )}
      </Dialog>
      {storeView && <Live />}
    </SafeAreaView>
  );
}
