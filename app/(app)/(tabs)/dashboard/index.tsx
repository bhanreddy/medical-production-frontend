import React, { useState } from 'react';
import { View, Image } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Package,
  Wallet,
  ShieldCheck,
  ArrowRight,
  Users,
  ReceiptText,
  ArrowDownLeft,
  ArrowUpRight as Pay,
  CalendarDays,
  PlusCircle,
  ChevronRight,
} from 'lucide-react-native';
import { day, date, usePages, read, type Row } from '@/workspace/data';
import {
  Page,
  Panel,
  Col,
  Line,
  T,
  Act,
  Status,
  Problem,
  go,
  useSpace,
  Calendar,
  grow,
  ScrollReveal,
} from '@/workspace/ui';
import { Interaction } from '@/workspace/Interaction';
import { useWork } from '@/workspace/work/context';
import { WorkHome } from '@/workspace/work/Work';
import { Chart } from '@/workspace/Metrics';
const money = (value: unknown) => '₹' + Math.round(Number(value) || 0).toLocaleString('en-IN');
const actions = [
  ['Create invoice', '/billing/new', ReceiptText],
  ['Manage stock', '/inventory', Package],
  ['Customers', '/customers', Users],
  ['View reports', '/reports', Wallet],
] as const;
export default function Dashboard() {
  return useWork().active ? <WorkHome /> : <ClinicDashboard />;
}

function ClinicDashboard() {
  const { small, phone, width, c, muted, subtle, wide, dark } = useSpace(),
    [area, toggle] = useState(true),
    [selected, set] = useState(day());
  const query = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => read('/reports/dashboard'),
    refetchInterval: 60000,
  });
  const d = query.data || {},
    today = selected === day(),
    history = usePages(
      '/sales',
      {
        from: new Date(selected + 'T00:00:00').toISOString(),
        to: new Date(selected + 'T23:59:59.999').toISOString(),
      },
      !today,
    );
  const bills = today ? Number(d.today_bills || 0) : history.data?.filter((r) => !r.is_return).length || 0;
  const revenue = today
    ? d.today_revenue
    : history.data?.reduce(
        (n, r) => n + (r.is_return ? -1 : 1) * Math.abs(Number(r.final_amount ?? r.net_amount ?? 0)),
        0,
      );
  const attention = [
    ['Low stock', d.alerts?.low_stock ?? d.low_stock_count, '/inventory?focus=low_stock'],
    ['Expiring soon', d.alerts?.expiring ?? d.expiry_count_30d, '/inventory?focus=expiring'],
    ['Reorder queue', d.alerts?.shortbook ?? d.shortbook_count, '/shortbook'],
  ] as const;

  const compact = width <= 560;
  const alertTotal = attention.reduce((n, [, count]) => n + Number(count || 0), 0);
  const rows: Row[] = d.recent_sales?.slice(0, 5) || [];
  const fontSize = compact
    ? Math.max(40, width * 0.11)
    : Math.min(wide ? 76 : 64, Math.max(42, width * (wide ? 0.053 : 0.06)));
  const heroAmount = Number(revenue || 0).toLocaleString('en-IN');
  return (
    <Page style={{ gap: compact ? 14 : 18 }}>
      <Status query={query}>
        {alertTotal > 0 && (
          <Line style={{ padding: 12, borderRadius: 8, backgroundColor: c.warningLight }}>
            <T style={grow} size={12}>
              {alertTotal} inventory {alertTotal === 1 ? 'item needs' : 'items need'} your attention.
            </T>
            <Act compact label="Review stock" kind="quiet" onPress={() => go('/inventory?focus=low_stock')} />
          </Line>
        )}
        <ScrollReveal>
          <Panel
            style={{
              backgroundColor: '#2457E6',
              borderWidth: 0,
              paddingHorizontal: width <= 350 ? 18 : small ? 24 : 32,
              paddingTop: small ? 20 : 24,
              paddingBottom: small ? 20 : 28,
              borderRadius: 18,
              gap: 7,
            }}
          >
            {['left', 'right'].map((side) => (
              <View
                key={side}
                style={{
                  position: 'absolute',
                  top: '50%',
                  marginTop: -9,
                  left: side === 'left' ? -10 : undefined,
                  right: side === 'right' ? -10 : undefined,
                  backgroundColor: c.background,
                  borderRadius: 9,
                  width: 18,
                  height: 18,
                }}
              />
            ))}
            <Line style={{ justifyContent: 'space-between' }}>
              <T color="white" size={compact ? 9 : 10} bold>
                {today ? 'Today’s revenue' : 'Daily revenue'}
              </T>
              <Calendar
                disabled={false}
                label="Revenue date"
                max={day()}
                value={selected}
                onChange={set}
                trigger={
                  <Line
                    style={{
                      backgroundColor: 'white',
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      gap: 6,
                      borderRadius: 20,
                    }}
                  >
                    {width > 350 && <CalendarDays size={13} color="#2457E6" />}
                    <T size={compact ? 9 : 10} color="#2457E6" bold>
                      {date(selected)}
                    </T>
                  </Line>
                }
              />
            </Line>
            <View
              style={{ flexDirection: small ? 'column' : 'row', gap: small ? 16 : 28, alignItems: 'stretch' }}
            >
              <T
                size={fontSize}
                color="#fff"
                style={{
                  fontFamily: 'PlusJakartaSans_600SemiBold',
                  letterSpacing: -fontSize * 0.065,
                  lineHeight: Math.ceil(fontSize * 1.15),
                  flex: small ? undefined : 1,
                }}
              >
                {revenue == null ? '—' : '₹' + heroAmount}
              </T>
              <Line
                style={{
                  flex: small ? undefined : 1,
                  marginTop: small ? 0 : 13,
                  borderColor: '#ffffff44',
                  paddingBottom: 3,
                  borderTopWidth: small ? 1 : 0,
                  paddingTop: small ? 15 : 0,
                  borderLeftWidth: small ? 0 : 1,
                  paddingLeft: small ? 0 : 28,
                  gap: small ? 10 : 14,
                  alignItems: 'flex-end',
                }}
              >
                {['Invoices created', 'Average bill'].map((label, i) => (
                  <Col key={label} style={{ gap: 4, flexGrow: 1, flexBasis: small ? 0 : '43%' }}>
                    <T size={compact ? 9 : 11} color="white">
                      {label}
                    </T>
                    <T size={compact ? 21 : 25} color="white" bold>
                      {i ? money(bills ? Number(revenue) / bills : 0) : bills}
                      {!compact && !i && (
                        <T color="white" size={11}>
                          {' '}
                          bills
                        </T>
                      )}
                    </T>
                  </Col>
                ))}
                {width <= 350 && <View style={{ width: '100%', height: 0 }} />}
                <Interaction
                  label="New sale"
                  href="/billing/new"
                  activeStyle={{ backgroundColor: '#eef3ff' }}
                  style={{
                    borderRadius: 24,
                    paddingHorizontal: compact ? 9 : 14,
                    minHeight: compact ? 40 : 38,
                    justifyContent: 'center',
                    backgroundColor: '#fff',
                  }}
                >
                  <Line style={{ gap: 5 }}>
                    <PlusCircle size={15} color="#2457E6" />
                    <T bold color="#2457E6" size={compact ? 10 : 11}>
                      New sale
                    </T>
                    {!small && <ArrowUpRight size={14} color="#2457e6" />}
                  </Line>
                </Interaction>
              </Line>
            </View>
            {!today && history.isError && (
              <Act label="Retry" kind="outline" onPress={() => history.refetch()} />
            )}
          </Panel>
        </ScrollReveal>
        <View style={{ flexDirection: compact ? 'column' : 'row', gap: compact ? 14 : 18 }}>
          <ScrollReveal style={compact ? undefined : { flex: 1.05 }}>
            <Panel style={{ padding: compact ? 18 : 21, gap: 6, flexGrow: 1 }}>
              <Line>
                <T bold size={15} style={grow}>
                  Weekly report
                </T>
                <Line style={{ gap: 0, borderRadius: 9, borderWidth: 1, borderColor: c.border }}>
                  {['Area', 'Line'].map((label, i) => (
                    <Interaction
                      key={label}
                      label={label}
                      selected={area === !i}
                      onPress={() => toggle(!i)}
                      style={{
                        paddingHorizontal: 12,
                        minHeight: phone ? 40 : 32,
                        justifyContent: 'center',
                        borderRadius: 8,
                        backgroundColor: area === !i ? c.surface : subtle,
                      }}
                      activeStyle={{ backgroundColor: c.primaryLight }}
                    >
                      <T bold={area === !i} muted={area !== !i} size={11}>
                        {label}
                      </T>
                    </Interaction>
                  ))}
                </Line>
              </Line>
              <T bold size={28}>
                {money(d.week_revenue)}{' '}
                <T muted size={12}>
                  this week
                </T>
              </T>
              <Chart points={d.daily_chart || d.weekly_chart || []} area={area} />
            </Panel>
          </ScrollReveal>
          <ScrollReveal style={compact ? undefined : { flex: 1 }}>
            <Line style={{ alignItems: 'stretch', flexWrap: 'nowrap', gap: compact ? 10 : 12 }}>
              {['To collect', 'To pay'].map((label, i) => {
                const Icon = i ? Pay : ArrowDownLeft,
                  value = money(i ? d.outstanding_payable : d.outstanding_receivable);
                return (
                  <Interaction
                    key={label}
                    label={label + ' ' + value}
                    href={i ? '/suppliers' : '/customers'}
                    testID={'metric-' + i}
                    style={{
                      ...grow,
                      backgroundColor: c.surface,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: c.border,
                      paddingVertical: small ? 15 : 18,
                      paddingHorizontal: small ? 12 : 16,
                      justifyContent: 'center',
                    }}
                    activeStyle={{ borderColor: '#aabef8' }}
                    duration={160}
                  >
                    <Line style={{ flexWrap: 'nowrap' }}>
                      {wide && (
                        <View
                          style={{
                            borderRadius: 15,
                            width: 30,
                            height: 30,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: i ? c.warningLight : c.primaryLight,
                          }}
                        >
                          <Icon size={18} color={i ? c.warning : c.primary} />
                        </View>
                      )}
                      <Col style={{ gap: 3, ...grow }}>
                        <T size={11} muted>
                          {label}
                        </T>
                        <T
                          bold
                          size={small ? 22 : Math.min(29, width * 0.023)}
                          style={{ letterSpacing: -0.9 }}
                        >
                          {value}
                        </T>
                      </Col>
                    </Line>
                  </Interaction>
                );
              })}
            </Line>
            <T bold size={12} muted style={{ marginTop: compact ? 14 : 17, marginBottom: 8 }}>
              Quick actions
            </T>
            <Col style={{ gap: 8, flexGrow: 1 }}>
              {[0, 2].map((start) => (
                <Line key={start} style={{ gap: 8, flexWrap: 'nowrap', alignItems: 'stretch', flexGrow: 1 }}>
                  {actions.slice(start, start + 2).map(([label, url, Icon], i) => (
                    <Interaction
                      key={url}
                      testID={'quick-' + (start + i)}
                      href={url}
                      label={label}
                      fill="action"
                      fillColor="#2457e6"
                      style={{
                        ...grow,
                        borderWidth: 1,
                        borderColor: c.border,
                        backgroundColor: subtle,
                        borderRadius: 28,
                        minHeight: 44,
                        paddingHorizontal: compact ? 9 : 12,
                        justifyContent: 'center',
                      }}
                      activeStyle={{ borderColor: '#2457e6' }}
                    >
                      {(active) => (
                        <Line style={{ gap: compact ? 5 : 8, flexWrap: 'nowrap' }}>
                          <Icon
                            size={16}
                            color={active ? 'white' : i && start ? c.warning : i ? c.primary : c.accent}
                          />
                          <T
                            bold
                            size={compact ? 10 : 11}
                            style={grow}
                            color={active ? '#fff' : c.text.primary}
                          >
                            {label}
                          </T>
                          <ArrowUpRight size={14} color={active ? '#fff' : muted} />
                        </Line>
                      )}
                    </Interaction>
                  ))}
                </Line>
              ))}
            </Col>
          </ScrollReveal>
        </View>
        <View style={{ flexDirection: small ? 'column' : 'row', gap: compact ? 14 : 18 }}>
          <ScrollReveal style={small ? undefined : { flex: 1.05 }}>
            <Panel style={{ flexGrow: 1, padding: compact ? 17 : 22, gap: 10 }}>
              <Line style={{ gap: 0 }}>
                {rows.slice(0, 3).map((r, i) => (
                  <View
                    key={i}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 14,
                      backgroundColor: i === 2 ? c.primary : c.primaryLight,
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginLeft: i ? -7 : 0,
                    }}
                  >
                    <T size={10} bold color={i === 2 ? 'white' : c.primary}>
                      {String(r.customers?.name || 'W')[0]}
                    </T>
                  </View>
                ))}
              </Line>
              <Line>
                <T size={15} bold style={grow}>
                  Recent sales
                </T>
                <Interaction label="All invoices" href="/billing" activeStyle={{ opacity: 0.72 }}>
                  <Line>
                    <T bold color={c.primary} size={11}>
                      All invoices
                    </T>
                    <ArrowRight size={14} color={c.primary} />
                  </Line>
                </Interaction>
              </Line>
              <Line>
                <T muted size={10} bold style={grow}>
                  INVOICE & CUSTOMER
                </T>
                {wide && (
                  <T muted size={10} bold style={{ width: 106 }}>
                    PAYMENT
                  </T>
                )}
                <T muted size={10} bold style={{ width: 85, textAlign: 'right' }}>
                  AMOUNT
                </T>
              </Line>
              <Col style={{ gap: 0 }}>
                {rows.length ? (
                  rows.map((r, i) => (
                    <Interaction
                      key={r.id || i}
                      label={
                        r.invoice_number +
                        ' ' +
                        (r.customers?.name || 'Walk-in customer') +
                        ' ' +
                        money(r.net_amount)
                      }
                      href="/billing"
                      style={{ paddingVertical: 12, borderTopWidth: 1, borderColor: c.border }}
                      activeStyle={{ backgroundColor: subtle }}
                    >
                      <Line style={{ flexWrap: 'nowrap' }}>
                        <ReceiptText color={c.primary} size={17} />
                        <Col style={{ ...grow, gap: 2 }}>
                          <T bold size={13}>
                            {r.invoice_number}
                          </T>
                          <T muted size={11}>
                            {r.customers?.name || r.customer_name || 'Walk-in customer'}
                          </T>
                        </Col>
                        {wide && (
                          <T muted size={11} style={{ width: 106 }}>
                            {r.payment_mode || 'Sale'}
                          </T>
                        )}
                        <Line style={{ width: 85, gap: 4, justifyContent: 'flex-end' }}>
                          <T bold size={13}>
                            {money(r.net_amount)}
                          </T>
                          <ChevronRight size={14} color={muted} />
                        </Line>
                      </Line>
                    </Interaction>
                  ))
                ) : (
                  <Col style={{ alignItems: 'center', padding: 20 }}>
                    <ReceiptText size={26} color={muted} />
                    <T bold>No sales yet</T>
                    <T muted>Your latest sales will appear here.</T>
                    <Act label="Create your first invoice" kind="quiet" onPress={() => go('/billing/new')} />
                  </Col>
                )}
              </Col>
            </Panel>
          </ScrollReveal>
          <ScrollReveal style={small ? undefined : grow}>
            <Col style={{ gap: 12 }}>
              <Panel style={{ padding: compact ? 17 : 20 }}>
                <Line>
                  <T size={15} bold style={grow}>
                    Stock alerts
                  </T>
                  <ShieldCheck size={21} color={c.primary} />
                </Line>
                <Line style={{ flexWrap: 'nowrap', alignItems: 'stretch', gap: 12 }}>
                  <Interaction
                    label="Open inventory overview"
                    href="/inventory"
                    style={{
                      flex: 1.1,
                      backgroundColor: c.primaryLight,
                      borderRadius: 12,
                      overflow: 'hidden',
                      borderWidth: 1,
                      borderColor: c.border,
                    }}
                    activeStyle={{ borderColor: '#9eb5f4' }}
                  >
                    <View style={{ padding: 10, flexGrow: 1, justifyContent: 'center' }}>
                      <Image
                        source={require('../../../../assets/images/login-medical-products-realistic.png')}
                        style={{ width: '100%', height: 150 }}
                        resizeMode="contain"
                      />
                    </View>
                    <Line style={{ backgroundColor: '#2457e6', padding: 10, gap: 3 }}>
                      <T size={10} bold color="white" style={grow}>
                        Inventory overview
                      </T>
                      <ArrowUpRight color="white" size={14} />
                    </Line>
                  </Interaction>
                  <Col style={{ ...grow, gap: 8 }}>
                    {attention.map(([label, count, path], i) => (
                      <Interaction
                        key={label}
                        label={label + ' ' + Number(count || 0)}
                        href={path}
                        style={{
                          borderWidth: 1,
                          borderColor: c.border,
                          flexGrow: 1,
                          borderRadius: 10,
                          padding: 10,
                          justifyContent: 'center',
                          backgroundColor: c.surface,
                        }}
                        activeStyle={{ borderColor: '#b2c4f5', backgroundColor: subtle }}
                      >
                        <Line style={{ gap: 6, flexWrap: 'nowrap' }}>
                          <T bold size={11} style={grow}>
                            {label}
                          </T>
                          <T
                            size={11}
                            bold
                            color={[c.warning, c.danger, c.accent][i]}
                            style={{
                              padding: 5,
                              minWidth: 24,
                              borderRadius: 7,
                              textAlign: 'center',
                              backgroundColor: [c.warningLight, c.dangerLight, c.accentLight][i],
                            }}
                          >
                            {count || 0}
                          </T>
                        </Line>
                      </Interaction>
                    ))}
                  </Col>
                </Line>
                <T size={10} muted>
                  {alertTotal ? 'Review stock and expiry dates.' : 'Stock is up to date.'}
                </T>
              </Panel>
              <Line style={{ gap: 8, flexWrap: 'nowrap' }}>
                {[
                  ['Purchases', '/purchases'],
                  ['Record', '/billing'],
                  ['Reports', '/reports'],
                ].map(([label, path]) => (
                  <Interaction
                    key={path}
                    testID={'stock-link-' + label}
                    label={label === 'Record' ? 'Record: sales and invoices' : label}
                    href={path}
                    fill="action"
                    style={{
                      ...grow,
                      minHeight: 44,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: c.border,
                      backgroundColor: c.surface,
                      justifyContent: 'center',
                    }}
                    activeStyle={{ borderColor: c.primary }}
                  >
                    {(active) => (
                      <Line style={{ gap: 4, justifyContent: 'center' }}>
                        <T bold color={active ? c.text.inverse : c.primary} size={11}>
                          {label}
                        </T>
                        <ArrowUpRight size={13} color={active ? c.text.inverse : c.primary} />
                      </Line>
                    )}
                  </Interaction>
                ))}
              </Line>
            </Col>
          </ScrollReveal>
        </View>
        <ScrollReveal style={{ alignItems: 'center', paddingVertical: 24, gap: 12 }}>
          <T
            bold
            color={dark ? '#b0b0b0' : '#626262'}
            size={Math.max(20, Math.min(44, width * 0.035))}
            style={{ textAlign: 'center', letterSpacing: -1 }}
          >
            converting manual work into digital
          </T>
          <T size={13} muted>
            built with love Nexsyrus
          </T>
        </ScrollReveal>
      </Status>
    </Page>
  );
}
