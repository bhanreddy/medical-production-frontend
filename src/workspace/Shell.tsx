import { Interaction, transition } from './Interaction';
import { useGlassPreferences } from '@/components/glass/LiquidGlass';
import React, { useState, useEffect } from 'react';
import { View, ScrollView, Image, Pressable, Modal, Keyboard, Platform } from 'react-native';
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
  Settings,
  Upload,
  Grid2X2,
  PanelLeftClose,
  PanelLeftOpen,
  Store,
  LogOut,
  Bell,
  RefreshCw,
  Search,
  ChevronRight,
  X,
  Activity,
  IdCard,
  UserRound,
  type LucideIcon,
} from 'lucide-react-native';
import NetInfo from '@react-native-community/netinfo';
import { useAuthStore } from '@/stores/authStore';
import { useRealtimeEvents } from '@/hooks/useRealtimeEvents';
import { store } from '@/utils/storage';
import { queryClient } from '@/api/queryClient';
import { InventoryAlertService } from '@/services/inventoryAlertService';
import { FestivalPosterGate } from '@/components/ui/FestivalPosterGate';
import { useView, logout, clinicView } from './session';
import { useSpace, Col, T, Act, Line, Dialog, ThemeSwitch, Field, Reveal, grow, Problem } from './ui';
import { useGet, useKeys, notify } from './data';
import { management, selfService, ownerLink, staffLink, medicalLink } from './owner/navigation';
import { useResource } from './owner/api';
import { canUseMedical } from './owner/model';
import { Account } from './Account';
type Nav = [string, string, LucideIcon, number?];
const sections: [string, Nav[]][] = [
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
const adminNav: [string, Nav[]][] = [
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
  if (path.startsWith('/owner') && !owner) return <Redirect href="/403" />;
  if (!owner && !admin && role !== 'SUPER_ADMIN') return <EmployeeGate />;
  if (path.startsWith('/employee')) return <Redirect href="/403" />;
  return <Workspace admin={admin} owner={owner} />;
}

function EmployeeGate() {
  const path = usePathname(),
    role = useAuthStore((s) => s.user?.role);
  const profile = useResource('/employee/profile');
  const self = path.startsWith('/employee');
  const medical = canUseMedical(role, profile.data?.employee, profile.error);
  if (!self && profile.isPending)
    return (
      <SafeAreaView>
        <T>Checking workspace access…</T>
      </SafeAreaView>
    );
  if (!self && !medical) return <Redirect href="/employee" />;
  return (
    <Workspace
      admin={false}
      medical={medical && !!profile.data?.employee}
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
  employeeName,
}: {
  admin: boolean;
  owner?: boolean;
  medical?: boolean;
  employeeName?: string;
}) {
  const { c, dark, phone, small, wide, muted, subtle, width } = useSpace(),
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
  const compact = admin ? width <= 760 : !phone && (pref ? pref === 'true' : !wide),
    ok = (p: string) => !ownerOnly.includes(p) || ['SUPER_ADMIN', 'OWNER'].includes(user?.role || '');
  const managing = path.startsWith('/owner'),
    self = path.startsWith('/employee');
  const storeView = !admin && !managing && !self;
  const homePath = admin ? '/admin/dashboard' : managing ? '/owner' : self ? '/employee' : '/dashboard';
  const groups: [string, Nav[]][] = admin
      ? adminNav
      : managing
        ? management
        : self
          ? [...selfService, ...(medical ? medicalLink : [])]
          : [
              ...(owner || medical ? [['', [owner ? ownerLink : staffLink]] as [string, Nav[]]] : []),
              ...sections,
            ],
    items = groups
      .flatMap((g) => g[1])
      .concat(storeView ? shortcuts : [])
      .filter((i) => ok(i[1]));
  const active = items
    .filter((i) => i[1] === path || path.startsWith(i[1] + '/'))
    .sort((a, b) => b[1].length - a[1].length)[0];
  const profile = useGet('/clinics/me', undefined, storeView);
  const shop = managing
    ? 'Owner workspace'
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
  function jump(p: string) {
    open('');
    setQ('');
    router.navigate(p as never);
  }
  useEffect(() => {
    open('');
    setQ('');
  }, [path]);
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
  function link([name, url, Icon, key]: Nav, mini = false) {
    const selected = active?.[1] === url;
    return (
      <Interaction
        key={url}
        href={url}
        label={name}
        selected={selected}
        duration={140}
        onPress={() => {
          open('');
          setQ('');
        }}
        style={{
          borderLeftWidth: admin ? 0 : 3,
          borderLeftColor: selected ? c.primary : 'transparent',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: 9,
          minHeight: phone || admin ? 44 : 38,
          borderRadius: admin ? 12 : 7,
          justifyContent: mini ? 'center' : 'flex-start',
          backgroundColor: selected ? (admin ? c.primaryLight : c.border) : 'transparent',
        }}
        activeStyle={{ backgroundColor: selected ? c.border : subtle }}
      >
        <Icon size={18} color={selected ? c.primary : c.text.primary} strokeWidth={1.8} />
        {!mini && (
          <>
            <T
              lines={1}
              bold={selected}
              size={13}
              color={selected ? c.primary : c.text.primary}
              style={grow}
            >
              {name}
            </T>
            {!!key && !phone && (
              <T mono muted size={10}>
                F{key}
              </T>
            )}
          </>
        )}
      </Interaction>
    );
  }
  const side = (
    <Col
      style={{
        width: admin ? (compact ? 64 : 232) : compact ? 76 : 244,
        ...transition('width', reduceMotion ? 0 : 180),
        height: '100%',
        gap: 0,
        backgroundColor: c.surface,
        borderRightWidth: 1,
        borderColor: c.border,
      }}
    >
      <Line
        style={{
          padding: admin && compact ? 6 : 12,
          justifyContent: 'center',
          borderBottomWidth: 1,
          borderColor: c.border,
        }}
      >
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={shop + ' · Dashboard'}
          onPress={() => jump(homePath)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: compact ? undefined : 1 }}
        >
          {admin ? (
            <Col style={{ gap: 3, padding: compact ? 0 : 8, paddingVertical: 10 }}>
              <T bold size={compact ? 10 : 18}>
                Nexsyrus
              </T>
              {!compact && (
                <T muted size={10} style={{ letterSpacing: 1.3 }}>
                  SUPER ADMIN
                </T>
              )}
            </Col>
          ) : storeView && profile.data?.logo_url ? (
            <Image
              source={{ uri: profile.data.logo_url }}
              style={{ width: 32, height: 32, borderRadius: 8 }}
            />
          ) : (
            <Store size={22} color={c.primary} />
          )}
          {!admin && !compact && (
            <T bold style={grow} lines={1}>
              {shop}
            </T>
          )}
        </Pressable>
        {!admin && (
          <Act
            label={phone ? 'Close navigation' : compact ? 'Expand sidebar' : 'Collapse sidebar'}
            only
            compact
            kind="quiet"
            icon={phone ? X : compact ? PanelLeftOpen : PanelLeftClose}
            onPress={() => {
              if (phone) return open('');
              setPref(String(!compact));
              store.set('nexsyrus.sidebar.collapsed', String(!compact));
            }}
          />
        )}
      </Line>
      <ScrollView contentContainerStyle={{ paddingHorizontal: admin && compact ? 8 : 12 }}>
        {groups.map(([title, links]) => (
          <Col
            key={title || links[0][1]}
            style={{ gap: 2, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.border }}
          >
            {!!title && !compact && !admin && (
              <T muted bold size={10} style={{ marginLeft: 9, letterSpacing: 0.9, marginBottom: 4 }}>
                {title.toUpperCase()}
              </T>
            )}
            {compact && title && title !== 'Account' && !admin ? (
              <Act
                label={title + ' pages'}
                only
                icon={links[0][2]}
                kind={links.includes(active) ? 'soft' : 'quiet'}
                onPress={() => open(title)}
              />
            ) : (
              links.filter((i) => ok(i[1])).map((i) => link(i, compact))
            )}
          </Col>
        ))}
      </ScrollView>
      <Line
        style={{
          padding: admin && compact ? 8 : 14,
          justifyContent: admin && compact ? 'center' : 'space-between',
          borderTopWidth: 1,
          borderColor: c.border,
        }}
      >
        {!admin && !compact && (
          <T muted size={11}>
            {storeView ? 'Nexsyrus POS' : 'Nexsyrus'}
          </T>
        )}
        <Interaction
          label="Sign out"
          onPress={logout}
          style={{
            minHeight: phone ? 44 : 32,
            paddingHorizontal: 6,
            borderRadius: 6,
            justifyContent: 'center',
          }}
          activeStyle={{ backgroundColor: 'crimson' }}
          duration={140}
        >
          {(over) => (
            <Line style={{ gap: 7 }}>
              <LogOut size={16} color={over ? '#fff' : muted} />
              {!compact && (
                <T bold size={admin ? 13 : 10} color={over ? '#fff' : muted}>
                  {admin ? 'Sign Out' : 'Sign out'}
                </T>
              )}
            </Line>
          )}
        </Interaction>
      </Line>
    </Col>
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
  const dock: Nav[] = managing
    ? [
        ['Overview', '/owner', LayoutDashboard],
        ['Staff', '/owner/employees', Users],
        ['Payroll', '/owner/payroll', Wallet],
      ]
    : self
      ? selfService[0][1].slice(0, 3)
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
      {(admin || !phone) && side}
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
        {!admin && phone && !keyboard && (
          <Line
            style={{
              marginHorizontal: 12,
              marginBottom: 8,
              padding: 5,
              height: 68,
              gap: 2,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.surface,
            }}
          >
            {[...dock, ['More', '', Grid2X2] as Nav].map(([name, url, I]) => {
              const color = url && (storeView ? path.startsWith(url) : path === url) ? c.primary : muted;
              return (
                <Pressable
                  key={name}
                  accessibilityRole="button"
                  accessibilityLabel={name}
                  style={{
                    alignItems: 'center',
                    justifyContent: 'center',
                    flex: 1,
                    height: '100%',
                    gap: 4,
                    borderRadius: 8,
                    backgroundColor: color === c.primary ? c.primaryLight : undefined,
                  }}
                  onPress={() => (url ? jump(url) : open('menu'))}
                >
                  <I size={20} color={color} />
                  <T bold color={color} size={11}>
                    {name}
                  </T>
                </Pressable>
              );
            })}
          </Line>
        )}
      </Col>
      {dialog === 'menu' && (
        <Modal visible transparent animationType="fade" onRequestClose={() => open('')}>
          <SafeAreaView style={{ flex: 1, backgroundColor: '#0006' }}>
            <Pressable style={{ position: 'absolute', inset: 0 }} onPress={() => open('')} />
            <Reveal style={{ height: '100%', width: 244 }}>{side}</Reveal>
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
