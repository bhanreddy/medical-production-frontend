import { Page, Status, Panel, T, Line, grow, useSpace } from '@/workspace/ui';
import { useGet } from '@/workspace/data';
import { Building2, Activity, Receipt, Users, ChartColumn } from 'lucide-react-native';
import { Distribution } from '@/workspace/Distribution';
export default function Overview() {
  const { width, c, muted } = useSpace(),
    small = width < 1024;
  const q = useGet('/admin/stats'),
    data = q.data;
  return (
    <Page
      style={{ gap: 24 }}
      title="Platform Overview"
      subtitle="Live metrics across all multitenant instances."
    >
      <Status query={q}>
        <Line style={{ alignItems: 'stretch', gap: 16 }}>
          {[
            { name: 'Active clinics', value: data?.active_clinics, Icon: Building2, color: c.primary },
            { name: 'Trial clinics', value: data?.trial_clinics, Icon: Activity, color: c.warning },
            { name: 'Paid clinics', value: data?.paid_clinics, Icon: Receipt, color: c.success },
            { name: 'Total users', value: data?.total_users, Icon: Users, color: c.accent },
          ].map(({ name, value, Icon, color }, i) => (
            <Panel
              key={name}
              style={{
                gap: 6,
                padding: 20,
                flexGrow: 1,
                flexBasis: width < 768 ? '100%' : small ? '45%' : '22%',
              }}
            >
              <Line style={{ gap: 7 }}>
                <Icon size={16} color={color} />
                <T size={12} bold muted style={{ letterSpacing: 0.8 }}>
                  {name.toUpperCase()}
                </T>
              </Line>
              <Line>
                <T bold size={28}>
                  {value ?? 0}
                </T>
                {!i && <T muted>/ {data?.total_clinics ?? 0} total</T>}
              </Line>
            </Panel>
          ))}
        </Line>
        <Line style={{ flexDirection: small ? 'column' : 'row', alignItems: 'stretch' }}>
          <Panel style={{ ...(!small ? grow : {}), minHeight: 368 }}>
            <T bold size={17}>
              Plan Distribution
            </T>
            <Distribution
              items={(data?.plan_distribution || []).map(
                ({ plan, count }: { plan: string; count: number }) => [plan, count],
              )}
            />
          </Panel>
          <Panel
            style={{
              ...(!small ? grow : {}),
              minHeight: 320,
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <ChartColumn size={48} color={muted} />
            <T muted>New sign-ups over time</T>
            <T muted size={12}>
              Collecting aggregated data point metrics...
            </T>
          </Panel>
        </Line>
      </Status>
    </Page>
  );
}
