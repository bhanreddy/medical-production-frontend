import { useEffect, useState } from 'react';
import { useLocalSearchParams, Redirect, router } from 'expo-router';
import { useAuthStore } from '@/stores/authStore';
import { pendingOrder, verify } from '@/workspace/checkout';
import { View } from 'react-native';
import { AuthFrame } from '@/workspace/AuthFrame';
import { T, Act, Problem } from '@/workspace/ui';
import { home } from '@/workspace/session';
import { useJob } from '@/workspace/data';
export default function PaymentReturn() {
  const { merchantOrderId, merchant_order_id } = useLocalSearchParams<{
    merchantOrderId?: string;
    merchant_order_id?: string;
  }>();
  const auth = useAuthStore(),
    job = useJob(),
    [done, set] = useState(false);
  const order = merchantOrderId || merchant_order_id || pendingOrder('user') || pendingOrder('clinic');
  const check = () =>
    job.run(
      () => verify(order, pendingOrder('clinic') === order ? 'clinic' : 'user'),
      undefined,
      () => set(true),
    );
  useEffect(() => {
    if (auth.isAuthenticated && !auth.locked && !done) void check();
  }, [auth.isAuthenticated, auth.locked, order, done]);
  if (auth.isAuthenticated && auth.locked)
    return (
      <Redirect
        href={{
          pathname: '/pin',
          params: { paymentReturn: '/payment-return?merchantOrderId=' + encodeURIComponent(order) },
        }}
      />
    );
  if (done) return <Redirect href={home()} />;
  return (
    <AuthFrame title="Payment confirmation" subtitle="Confirming your subscription payment.">
      <View accessibilityLiveRegion="polite">
        {!auth.isAuthenticated ? (
          <>
            <T muted>Sign in to confirm your payment. Your pending order is saved for verification.</T>
            <Act
              kind="quiet"
              style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
              label="Sign in"
              onPress={() =>
                router.push({
                  pathname: '/login',
                  params: {
                    paymentReturn: '/payment-return?merchantOrderId=' + encodeURIComponent(order),
                  },
                })
              }
            />
          </>
        ) : job.error ? (
          <>
            <Problem error={job.error} />
            <Act label="Retry verification" busy={job.pending} onPress={check} />
            <Act kind="quiet" label="Return to dashboard" onPress={() => router.replace(home())} />
          </>
        ) : (
          <T>Checking your payment securely…</T>
        )}
      </View>
    </AuthFrame>
  );
}
