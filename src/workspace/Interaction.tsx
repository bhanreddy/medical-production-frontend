import React, { useState, type ReactNode } from 'react';
import { Platform, Pressable, View, StyleSheet, type ViewStyle } from 'react-native';
import { Link, type Href } from 'expo-router';
import { useGlassPreferences } from '@/components/glass/LiquidGlass';
import { useTheme } from '@/theme/useTheme';

export const finePointer = () =>
  Platform.OS === 'web'
    ? typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches
    : true;
export function transition(properties: string, duration: number, timing = 'ease', delay = 0): ViewStyle {
  if (Platform.OS !== 'web' || (duration === 0 && !delay)) return {};
  return {
    transitionProperty: properties,
    transitionDuration: duration + 'ms',
    transitionTimingFunction: timing,
    transitionDelay: delay + 'ms',
  } as ViewStyle;
}
type InteractionProps = {
  ref?: React.Ref<View>;
  label: string;
  testID?: string;
  href?: string;
  onPress?: () => void;
  disabled?: boolean;
  selected?: boolean;
  expanded?: boolean;
  current?: 'location' | 'page';
  hitSlop?: number;
  style?: ViewStyle;
  activeStyle?: ViewStyle;
  duration?: number;
  fill?: 'action' | 'login';
  fillColor?: string;
  children: ReactNode | ((active: boolean) => ReactNode);
};
// Links retain native browser semantics, including open-in-new-tab. Only pointer
// hover and keyboard focus persist the highlight. Touch always ends on release.
export function Interaction({
  ref,
  label,
  href,
  testID,
  onPress,
  disabled,
  selected,
  expanded,
  current,
  hitSlop,
  style,
  activeStyle,
  duration = 150,
  fill,
  fillColor,
  children,
}: InteractionProps) {
  const [over, hover] = useState(false),
    [focus, showFocus] = useState(false),
    [down, press] = useState(false);
  const {
      theme: { colors: c },
    } = useTheme(),
    { reduceMotion } = useGlassPreferences();
  const active = (!disabled && (over || down || focus)) || (fill === 'login' && !!disabled);
  const ms = reduceMotion ? 0 : fill === 'action' ? 280 : fill === 'login' ? 220 : duration;
  const color = fillColor || c.primary;
  const [contrast, contrastChange] = useState(false);
  React.useEffect(() => {
    if (!fill || !ms || Platform.OS !== 'web') {
      contrastChange(active);
      return;
    }
    const timeout = setTimeout(() => contrastChange(active), fill === 'login' ? 90 : 115);
    return () => clearTimeout(timeout);
  }, [active, fill, ms]);
  const card = (
    <Pressable
      ref={ref}
      testID={testID}
      accessibilityRole={href ? 'link' : 'button'}
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected, expanded }}
      aria-expanded={expanded}
      aria-current={Platform.OS === 'web' ? current : undefined}
      disabled={disabled}
      hitSlop={hitSlop}
      onPress={onPress}
      onHoverIn={() => hover(finePointer())}
      onHoverOut={() => hover(false)}
      onFocus={(e) =>
        showFocus(
          Platform.OS !== 'web' ||
            (e.currentTarget as unknown as HTMLElement).matches?.(':focus-visible') === true,
        )
      }
      onBlur={() => {
        showFocus(false);
        press(false);
      }}
      onPressIn={() => press(true)}
      onPressOut={() => press(false)}
      style={StyleSheet.flatten([
        { minWidth: 0, ...transition('background-color, border-color, color, opacity', ms) },
        style,
        fill ? { overflow: 'hidden' } : null,
        active ? activeStyle : null,
        focus && Platform.OS === 'web'
          ? ({
              outlineStyle: 'solid',
              outlineColor: c.primary,
              outlineWidth: 2,
              outlineOffset: 3,
            } as ViewStyle)
          : null,
      ])}
    >
      {fill && (
        <View
          pointerEvents="none"
          testID={testID ? testID + '-fill' : undefined}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            width: active ? '100%' : '0%',
            backgroundColor: color,
            ...transition('width', ms, fill === 'action' ? 'ease-in-out' : 'ease-out'),
          }}
        />
      )}
      {typeof children === 'function'
        ? children(fill && ms && Platform.OS === 'web' ? contrast : active)
        : children}
    </Pressable>
  );
  return href && !disabled ? (
    <Link asChild href={href as Href}>
      {card}
    </Link>
  ) : (
    card
  );
}

export function HoverRow({
  style,
  children,
  onPress,
  label,
  expanded,
}: {
  style: ViewStyle;
  children: ReactNode;
  onPress?: () => void;
  label?: string;
  expanded?: boolean;
}) {
  const {
      theme: { colors: c },
    } = useTheme(),
    { reduceMotion } = useGlassPreferences();
  const [active, set] = useState(false);
  if (onPress)
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded }}
        onPress={onPress}
        onHoverIn={() => set(finePointer())}
        onHoverOut={() => set(false)}
        style={({ pressed }) => [
          style,
          transition('background-color', reduceMotion ? 0 : 150),
          (active || pressed) && { backgroundColor: c.primaryLight },
        ]}
      >
        {children}
      </Pressable>
    );
  return (
    <View
      onPointerEnter={() => set(finePointer())}
      onPointerLeave={() => set(false)}
      style={[
        style,
        transition('background-color', reduceMotion ? 0 : 150),
        active && { backgroundColor: c.primaryLight },
      ]}
    >
      {children}
    </View>
  );
}
