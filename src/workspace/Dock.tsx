import React, { useLayoutEffect } from 'react';
import { I18nManager, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Grid2X2 } from 'lucide-react-native';
import { useGlassPreferences } from '@/components/glass/LiquidGlass';
import { T, useSpace } from './ui';
import type { Nav } from './owner/navigation';

type DockProps = {
  items: Nav[];
  selected: string | undefined;
  menuOpen: boolean;
  onSelect: (url: string) => void;
};

export function Dock({ items, selected, menuOpen, onSelect }: DockProps) {
  const { c, muted } = useSpace();
  const tabs: Nav[] = [...items, ['More', '', Grid2X2]];
  const active = menuOpen ? items.length : items.findIndex(([, url]) => url === selected);

  return (
    <View style={[styles.dock, { borderColor: c.border, backgroundColor: c.surface }]}>
      <View style={styles.row}>
        {active >= 0 && <Highlight index={active} count={tabs.length} color={c.primaryLight} />}
        {tabs.map(([name, url, Icon], index) => {
          const focused = index === active;
          const color = focused ? c.primary : muted;
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={name}
              accessibilityState={{ selected: focused }}
              aria-current={Platform.OS === 'web' && focused && url ? 'page' : undefined}
              aria-expanded={url ? undefined : menuOpen}
              style={({ pressed }) => [styles.tab, pressed && { opacity: 0.7 }]}
              onPress={() => onSelect(url)}
            >
              <Icon size={20} color={color} />
              <T bold color={color} size={11}>
                {name}
              </T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Highlight({ index, count, color }: { index: number; count: number; color: string }) {
  const { reduceMotion } = useGlassPreferences();
  // Move by whole tab widths so rotation and role-specific layouts need no measurement.
  const position = useSharedValue(index);
  useLayoutEffect(() => {
    position.value = reduceMotion
      ? index
      : withTiming(index, { duration: 250, easing: Easing.bezier(0.22, 0.8, 0.25, 1) });
  }, [index, position, reduceMotion]);
  const direction = I18nManager.isRTL ? -1 : 1;
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: `${direction * position.value * 100}%` as const }],
  }));
  return (
    <Animated.View
      testID="dock-highlight"
      pointerEvents="none"
      style={[styles.track, { width: `${100 / count}%` }, slide]}
    >
      <View style={[styles.highlight, { backgroundColor: color }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dock: {
    marginHorizontal: 12,
    marginBottom: 8,
    padding: 5,
    height: 68,
    borderRadius: 16,
    borderWidth: 1,
  },
  row: { flex: 1, flexDirection: 'row' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 8 },
  track: { position: 'absolute', start: 0, top: 0, bottom: 0 },
  highlight: { flex: 1, marginHorizontal: 1, borderRadius: 8 },
});
