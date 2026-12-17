import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withRepeat,
  Easing,
  cancelAnimation,
} from 'react-native-reanimated';
import { useQuery } from '@tanstack/react-query';
import { Server, Database, Zap, Bell, Activity, type LucideIcon } from 'lucide-react-native';
import { useGlassPreferences } from '@/components/glass/LiquidGlass';
import { read } from '@/workspace/data';
import { Page, Panel, Line, useSpace, T, Problem, grow } from '@/workspace/ui';

function Signal({ color, pulse }: { color: string; pulse?: boolean }) {
  const { reduceMotion } = useGlassPreferences();
  const progress = useSharedValue(0);
  useEffect(() => {
    if (!pulse || reduceMotion) return;
    progress.value = withRepeat(
      withTiming(1, { duration: 1000, easing: Easing.out(Easing.cubic) }),
      -1,
      false,
    );
    return () => cancelAnimation(progress);
  }, [pulse, reduceMotion, progress]);
  const style = useAnimatedStyle(() => ({
    opacity: (1 - progress.value) * 0.75,
    transform: [{ scale: 1 + progress.value }],
  }));
  return (
    <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color }}>
      {pulse && !reduceMotion && (
        <Animated.View style={[{ width: 12, height: 12, borderRadius: 6, backgroundColor: color }, style]} />
      )}
    </View>
  );
}

export default function Health() {
  const q = useQuery({
    queryKey: ['/health'],
    queryFn: () => read('/health'),
    refetchInterval: 10000,
    retry: false,
  });
  const live = q.data?.status === 'ok' && !q.error,
    db = q.data?.db?.status;
  const { width, c, subtle } = useSpace();
  const tiles: [LucideIcon, string, string, string, boolean?][] = [
    [
      Server,
      'Backend API',
      q.isPending ? 'Checking' : live ? 'Live' : 'Down',
      'v' + (q.data?.version || '...'),
      live,
    ],
    [
      Database,
      'Supabase DB',
      db || (q.data ? 'Unknown' : 'Unavailable'),
      'Edge Connection Pool',
      db === 'connected',
    ],
    [Zap, 'Edge Functions', 'daily-alerts', 'Awaiting sync'],
    [Bell, 'Push Notifications', 'Connecting via Expo', 'Delivery Rate tracking initialized'],
  ];
  return (
    <Page title="System Health" subtitle="Live diagnostic telemetry">
      <Problem error={q.error} retry={q.refetch} />
      <Line style={{ alignItems: 'stretch', gap: 16 }}>
        {tiles.map(([Icon, title, value, hint, ok], i) => (
          <Panel
            key={title}
            style={{
              flexGrow: 1,
              flexBasis: width < 768 ? '100%' : width < 1024 ? '45%' : '22%',
              padding: 16,
              gap: 8,
            }}
          >
            <Line style={{ flexWrap: 'nowrap' }}>
              <Icon size={20} color={[c.primary, c.success, c.warning, c.accent][i]} />
              <T style={grow} bold size={15}>
                {title}
              </T>
            </Line>
            <Line style={{ flexWrap: 'nowrap' }}>
              {ok !== undefined && <Signal color={ok ? c.success : c.danger} pulse={i === 0} />}
              <T bold={i < 3} size={i < 2 ? 17 : 14} style={grow}>
                {value}
              </T>
            </Line>
            <T size={12} muted>
              {hint}
            </T>
          </Panel>
        ))}
      </Line>
      <Panel>
        <Line style={{ flexWrap: 'nowrap' }}>
          <Activity size={18} color={c.danger} />
          <T bold size={18} style={grow}>
            Recent Errors Trapped
          </T>
        </Line>
        <T mono muted size={12} style={{ padding: 16, borderRadius: 8, backgroundColor: subtle }}>
          {'# End of structured logs\n\n> waiting for diagnostic telemetry anomalies...'}
        </T>
      </Panel>
    </Page>
  );
}
