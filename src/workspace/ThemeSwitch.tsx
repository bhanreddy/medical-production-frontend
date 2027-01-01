import React, { useLayoutEffect, useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Moon, Sun } from 'lucide-react-native';
import { useGlassPreferences } from '@/components/glass/LiquidGlass';
import { darkTheme, theme } from '@/theme';
import { useTheme } from '@/theme/useTheme';
import { Interaction } from './Interaction';

const duration = 260;
const easing = Easing.bezier(0.3, 0, 0.2, 1);

// Keep existing hover, press and transform transitions intact. The modal portal
// is outside #root on web, so the same rule covers both layers.
const themeColors = `
  @media (prefers-reduced-motion: no-preference) {
    body :where([style*="color"], [stroke], [fill]):not([style*="transition"]) {
      transition: background-color ${duration}ms, border-color ${duration}ms,
                  color ${duration}ms, fill ${duration}ms, stroke ${duration}ms;
      transition-timing-function: cubic-bezier(.3, 0, .2, 1);
    }
  }
`;

function webAutofillCss(isDark: boolean): string {
  const colors = (isDark ? darkTheme : theme).colors;
  const surface = colors.surface;
  const textColor = isDark ? '#EEF2FB' : colors.text.primary;
  return `
    :root {
      color-scheme: ${isDark ? 'dark' : 'light'};
    }
    input:-webkit-autofill,
    input:-webkit-autofill:hover,
    input:-webkit-autofill:focus,
    input:-webkit-autofill:active,
    textarea:-webkit-autofill,
    select:-webkit-autofill {
      -webkit-text-fill-color: ${textColor} !important;
      caret-color: ${textColor} !important;
      -webkit-box-shadow: 0 0 0 1000px ${surface} inset !important;
      box-shadow: 0 0 0 1000px ${surface} inset !important;
      transition: background-color 99999s ease-in-out 0s;
    }
  `;
}

export function ThemeFade() {
  const { isDark } = useTheme();
  const { reduceMotion } = useGlassPreferences();
  const previous = useRef(isDark);
  const [active, setActive] = useState(false);
  useLayoutEffect(() => {
    const changed = isDark !== previous.current;
    previous.current = isDark;
    if (reduceMotion || !changed) {
      setActive(false);
      return;
    }
    setActive(true);
    const timer = setTimeout(() => setActive(false), duration + 50);
    return () => clearTimeout(timer);
  }, [isDark, reduceMotion]);

  if (Platform.OS === 'web') {
    const css = webAutofillCss(isDark) + (active && !reduceMotion ? themeColors : '');
    return <style>{css}</style>;
  }
  if (!active || reduceMotion) return null;
  return <SurfaceFade key={String(isDark)} dark={isDark} />;
}

// Only the non-interactive overlay remounts. Scroll and form state stay intact.
function SurfaceFade({ dark }: { dark: boolean }) {
  const opacity = useSharedValue(0.6);
  useLayoutEffect(() => {
    opacity.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) });
  }, [opacity]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: (dark ? theme : darkTheme).colors.background }, fade]}
    />
  );
}

export function ThemeSwitch() {
  const { isDark: dark, toggleTheme } = useTheme();
  const { reduceMotion } = useGlassPreferences();
  const target = dark ? 1 : 0;
  const progress = useSharedValue(target);
  useLayoutEffect(() => {
    progress.value = reduceMotion ? target : withTiming(target, { duration, easing });
  }, [progress, target, reduceMotion]);
  const sun = useAnimatedStyle(() => ({
    opacity: 1 - progress.value,
    transform: [{ rotate: `${-65 * progress.value}deg` }, { scale: 1 - 0.45 * progress.value }],
  }));
  const moon = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ rotate: `${55 * (1 - progress.value)}deg` }, { scale: 0.55 + 0.45 * progress.value }],
  }));

  return (
    <Interaction
      label={'Switch to ' + (dark ? 'light' : 'dark') + ' mode'}
      onPress={toggleTheme}
      hitSlop={4}
      style={{
        width: 36,
        height: 36,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: dark ? '#283d60' : '#bae3ff',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: dark ? '#142946' : '#aaddff',
      }}
      activeStyle={{ backgroundColor: dark ? '#213f63' : '#c6edff' }}
    >
      <Animated.View style={[styles.icon, sun]}>
        <Sun size={19} color="#9a4200" />
      </Animated.View>
      <Animated.View style={[styles.icon, moon]}>
        <Moon size={19} color="#f6f7ff" />
      </Animated.View>
    </Interaction>
  );
}

const styles = StyleSheet.create({
  icon: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
});
