import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useSpace, Page, Line, Panel, Act, T, Status, Problem, Dialog, Badge, grow } from '@/workspace/ui';
import { api, useGet, useJob, date, type Row } from '@/workspace/data';
import { checkout, verify, pendingOrder } from '@/workspace/checkout';
export default function Subscription() {
  const { c, width } = useSpace(),
    plans = useGet<Row[]>('/subscriptions/plans'),
    current = useGet('/subscriptions/current'),
    job = useJob(),
    [cancel, ask] = useState(false);
  const { merchantOrderId, merchant_order_id } = useLocalSearchParams<{
    merchantOrderId?: string;
    merchant_order_id?: string;
  }>();
  const sub = current.data?.subscription,
    plan = current.data?.plan;
  const order = merchantOrderId || merchant_order_id;
  const retry = () => job.run(() => verify(order || pendingOrder('clinic'), 'clinic'), 'Payment verified');
  useEffect(() => {
    if (order || pendingOrder('clinic')) void retry();
    const listener = AppState.addEventListener('change', (s) => {
      if (s === 'active' && pendingOrder('clinic')) void retry();
    });
    return () => listener.remove();
  }, [order]);
  return (
    <Page title="Billing & plans" subtitle="Manage your subscription and billing details.">
      <Problem error={!cancel && job.error} retry={pendingOrder('clinic') ? retry : undefined} />
      <Status query={current}>
        <Panel>
          <T muted>Current Status</T>
          <Line>
            <T bold size={19} style={grow}>
              {sub?.status || 'No Action'} • {plan?.display_name || 'Free Trial'}
            </T>
          </Line>
          {sub?.status === 'trial' ? (
            <T>Trial expires on {date(sub.trial_end)}</T>
          ) : sub?.current_period_end ? (
            <T>Renews on {date(sub.current_period_end)}</T>
          ) : null}
          {sub?.status === 'active' && (
            <Act label="Cancel subscription" kind="danger" onPress={() => ask(true)} />
          )}
        </Panel>
      </Status>

      <Status query={plans}>
        <Line style={{ alignItems: 'stretch' }}>
          {plans.data
            ?.filter((p) => !['custom', 'trial'].includes(p.name))
            .map((p) => (
              <Panel
                key={p.id}
                style={{
                  flexBasis: width < 768 ? '100%' : '32%',
                  padding: 22,
                  gap: 14,
                  borderColor: plan?.name === p.name ? c.primary : c.border,
                }}
              >
                {plan?.name === p.name && <Badge>Active</Badge>}
                <T bold size={20} style={{ textAlign: 'center' }}>
                  {p.display_name}
                </T>
                <Line style={{ justifyContent: 'center', gap: 3, marginBottom: 14 }}>
                  <T bold size={34}>
                    ₹{p.price_monthly}
                  </T>
                  <T muted>/mo</T>
                </Line>
                {[
                  'Up to ' + p.limits?.max_users + ' Users',
                  (p.limits?.max_daily_bills === 9999 ? 'Unlimited' : p.limits?.max_daily_bills) +
                    ' Daily Bills',
                  'WhatsApp Receipts',
                ].map((label) => (
                  <Line key={label} style={{ flexWrap: 'nowrap' }}>
                    <Check color={c.success} size={16} />
                    <T style={grow}>{label}</T>
                  </Line>
                ))}
                <Act
                  label={plan?.name === p.name ? 'Current plan' : 'Upgrade to ' + p.display_name}
                  disabled={plan?.name === p.name || job.pending || !current.data}
                  onPress={() => job.run(() => checkout(p.name))}
                />
              </Panel>
            ))}
        </Line>
      </Status>
      <Dialog title="Cancel subscription?" open={cancel} close={() => ask(false)}>
        <T>You will keep access until the end of the current period.</T>
        <Problem error={job.error} />
        <Act
          label="Confirm cancellation"
          kind="danger"
          busy={job.pending}
          onPress={() =>
            job.run(
              () => api.post('/subscriptions/cancel', { subscription_id: sub.id }),
              'Subscription cancelled',
              () => ask(false),
            )
          }
        />
      </Dialog>
    </Page>
  );
}
