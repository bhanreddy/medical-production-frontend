import { ThemeFade } from './ThemeSwitch';
import { Interaction, HoverRow, transition, finePointer } from './Interaction';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import React, { useState, useEffect, type ReactNode } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
  Modal,
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
  type TextInputProps,
  type ViewStyle,
  type TextStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  FadeInDown,
  FadeInRight,
  FadeIn,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  withRepeat,
  cancelAnimation,
} from 'react-native-reanimated';
import {
  CalendarDays,
  Eye,
  EyeOff,
  ArrowLeft,
  ArrowRight,
  X,
  RefreshCw,
  AlertCircle,
  Inbox,
  type LucideIcon,
} from 'lucide-react-native';
import { useTheme } from '@/theme/useTheme';
import { useGlassPreferences } from '@/components/glass/LiquidGlass';
import { router } from 'expo-router';
import { format, parseISO, addMonths, startOfMonth, getDaysInMonth, addDays } from 'date-fns';
import { day, formatTime12, isDay, splitTime12, toTime24, type Meridiem } from './dates';
import { msg, type Row } from './data';
import { tableMinWidth, tableWidth } from './tableLayout';
export const go = (path: string) => router.push(path as never);
export const back = (fallback = '/dashboard') =>
  router.canGoBack() ? router.back() : router.replace(fallback as never);
export const grow = { flex: 1, minWidth: 0 };
export function useSpace() {
  const { theme, isDark, toggleTheme } = useTheme(),
    { width, height, fontScale } = useWindowDimensions();
  const c = theme.colors;
  return {
    c,
    theme,
    dark: isDark,
    toggleTheme,
    width,
    height,
    phone: width <= 480,
    small: width / Math.max(fontScale, 1) < 760,
    wide: width >= 1101,
    subtle: isDark ? '#2A2A2A' : '#F3F6FC',
    ink: c.text.primary,
    muted: c.text.secondary,
  };
}
type Box = { children?: ReactNode; style?: ViewStyle };
export function T({
  children,
  size = 14,
  bold = false,
  muted = false,
  color,
  mono = false,
  style,
  lines,
  testID,
}: {
  children: ReactNode;
  size?: number;
  bold?: boolean;
  muted?: boolean;
  mono?: boolean;
  color?: string;
  style?: TextStyle;
  lines?: number;
  testID?: string;
}) {
  const { theme } = useTheme(),
    c = theme.colors;
  return (
    <Text
      testID={testID}
      numberOfLines={lines}
      style={[
        {
          color: color || (muted ? c.text.secondary : c.text.primary),
          fontFamily: mono
            ? 'JetBrainsMono_500Medium'
            : bold
              ? theme.typography.family.bold
              : theme.typography.family.medium,
          fontSize: size,
          lineHeight: Math.round(size * 1.45),
          letterSpacing: bold && size > 18 ? -0.55 : 0,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
export function Line({ children, style }: Box) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 }, style]}>
      {children}
    </View>
  );
}
export function Col({ children, style }: Box) {
  return <View style={[{ gap: 12, minWidth: 0 }, style]}>{children}</View>;
}
export function Panel({ children, style }: Box) {
  const { c, small } = useSpace();
  return (
    <Col
      style={{
        padding: small ? 14 : 20,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 16,
        ...style,
      }}
    >
      {children}
    </Col>
  );
}
export function Heading({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  const { c } = useSpace();
  return (
    <Line
      style={{
        justifyContent: 'space-between',
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderColor: c.border,
      }}
    >
      <Col style={{ gap: 3, minWidth: 160, flexGrow: 1, flexShrink: 1 }}>
        <T bold size={24}>
          {title}
        </T>
        {!!subtitle && (
          <T size={13} muted>
            {subtitle}
          </T>
        )}
      </Col>
      {children}
    </Line>
  );
}
export function Reveal({ children, style, side = false }: Box & { side?: boolean }) {
  const { reduceMotion } = useGlassPreferences();
  return (
    <Animated.View
      entering={reduceMotion ? undefined : (side ? FadeInRight : FadeInDown).duration(280)}
      style={style}
    >
      {children}
    </Animated.View>
  );
}
export function ScrollReveal({ children, style }: Box) {
  const { reduceMotion } = useGlassPreferences();
  const ref = React.useRef<View>(null);
  const [visible, show] = useState(
    reduceMotion || Platform.OS !== 'web' || typeof IntersectionObserver === 'undefined',
  );
  useEffect(() => {
    if (visible) return;
    if (reduceMotion || !ref.current) {
      show(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        show(true);
        observer.disconnect();
      }
    });
    observer.observe(ref.current as unknown as Element);
    return () => observer.disconnect();
  }, [visible, reduceMotion]);
  if (Platform.OS !== 'web')
    return (
      <Animated.View
        style={style}
        entering={
          reduceMotion ? undefined : FadeInDown.duration(450).easing(Easing.bezier(0.2, 0.65, 0.3, 1))
        }
      >
        {children}
      </Animated.View>
    );
  return (
    <View
      ref={ref}
      style={[
        style,
        { opacity: visible ? 1 : 0, transform: [{ translateY: visible ? 0 : 18 }] },
        transition('opacity, transform', reduceMotion ? 0 : 450, 'cubic-bezier(.2,.65,.3,1)'),
      ]}
    >
      {children}
    </View>
  );
}
function Skeleton() {
  const { c } = useSpace(),
    { reduceMotion } = useGlassPreferences(),
    opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = reduceMotion
      ? 1
      : withRepeat(withTiming(0.48, { duration: 750, easing: Easing.inOut(Easing.ease) }), -1, true);
    return () => cancelAnimation(opacity);
  }, [reduceMotion]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[{ height: 46, backgroundColor: c.border, borderRadius: 10 }, pulse]} />;
}
export function Page({
  title,
  subtitle,
  actions,
  children,
  style,
  scrollRef,
  onScroll,
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  scrollRef?: React.RefObject<ScrollView | null>;
  onScroll?: (e: { nativeEvent: { contentOffset: { y: number } } }) => void;
} & Box) {
  const { phone, c } = useSpace();
  return (
    <ScrollView
      ref={scrollRef}
      onScroll={onScroll}
      scrollEventThrottle={120}
      style={{ flex: 1, backgroundColor: c.background }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: phone ? 12 : 20, paddingBottom: 36, flexGrow: 1 }}
    >
      <Col style={{ gap: 16, ...style }}>
        {title && (
          <Heading title={title} subtitle={subtitle}>
            {actions}
          </Heading>
        )}
        {children}
      </Col>
    </ScrollView>
  );
}
export function Act({
  label,
  icon: Icon,
  onPress,
  kind = 'solid',
  disabled,
  busy,
  style,
  compact = false,
  only = false,
  testID,
}: {
  label: string;
  icon?: LucideIcon;
  onPress: () => void;
  kind?: 'solid' | 'outline' | 'quiet' | 'danger' | 'soft';
  disabled?: boolean;
  busy?: boolean;
  style?: ViewStyle;
  compact?: boolean;
  only?: boolean;
  testID?: string;
}) {
  const { c, phone } = useSpace(),
    [over, hover] = useState(false),
    [focused, focus] = useState(false);
  const filled = kind === 'solid' || kind === 'danger',
    fg = filled ? c.text.inverse : kind === 'outline' && !over ? c.text.primary : c.primary;
  const { reduceMotion } = useGlassPreferences();
  return (
    <Pressable
      onFocus={() => focus(true)}
      onBlur={() => focus(false)}
      onHoverIn={() => hover(finePointer())}
      onHoverOut={() => hover(false)}
      disabled={busy || disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: disabled || busy }}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 7,
          minHeight: compact && !phone ? 33 : 44,
          paddingHorizontal: only ? 8 : compact ? 11 : 16,
          borderWidth: 1,
          borderColor: focused ? c.primary : kind === 'outline' ? c.border : 'transparent',
          borderRadius: 10,
          backgroundColor: filled
            ? kind === 'danger'
              ? c.danger
              : c.primary
            : over || pressed || kind === 'soft'
              ? c.primaryLight
              : kind === 'outline'
                ? c.surface
                : 'transparent',
          ...transition('background-color, border-color, color, opacity, transform', reduceMotion ? 0 : 140),
          opacity: disabled || busy ? 0.55 : pressed ? 0.75 : over && filled ? 0.88 : 1,
        },
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={fg} /> : Icon ? <Icon size={17} color={fg} /> : null}
      {!only && (
        <T size={compact ? 12 : 13} color={fg} bold>
          {label}
        </T>
      )}
    </Pressable>
  );
}
export { ThemeSwitch } from './ThemeSwitch';
export function Calendar({
  trigger,
  max,
  label,
  value,
  onChange,
  disabled,
}: {
  trigger?: ReactNode;
  max?: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
}) {
  const { c } = useSpace();
  const [month, open] = useState<Date | null>(null);
  const select = (value: string) => {
    onChange(value);
    open(null);
  };
  return (
    <>
      {trigger ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={() => open(startOfMonth(isDay(value) ? parseISO(value) : new Date()))}
        >
          {trigger}
        </Pressable>
      ) : (
        <Act
          icon={CalendarDays}
          label={'Choose ' + label}
          only
          kind="quiet"
          disabled={disabled}
          onPress={() => open(startOfMonth(isDay(value) ? parseISO(value) : new Date()))}
          style={{ position: 'absolute', right: 1, top: 0, width: 44 }}
        />
      )}
      {month && (
        <Dialog title={label} close={() => open(null)}>
          <Line style={{ justifyContent: 'space-between' }}>
            <Act
              label="Previous month"
              icon={ArrowLeft}
              only
              kind="outline"
              onPress={() => open(addMonths(month, -1))}
            />
            <T bold>{format(month, 'MMMM yyyy')}</T>
            <Act
              label="Next month"
              icon={ArrowRight}
              only
              kind="outline"
              onPress={() => open(addMonths(month, 1))}
            />
          </Line>
          <Line style={{ gap: 0 }}>
            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((w) => (
              <T key={w} size={12} muted style={{ width: '14.28%', textAlign: 'center', paddingBottom: 8 }}>
                {w}
              </T>
            ))}
            {Array.from({ length: month.getDay() }, (_, i) => (
              <View key={i} style={{ width: '14.28%' }} />
            ))}
            {Array.from({ length: getDaysInMonth(month) }, (_, i) => {
              const date = addDays(month, i),
                id = day(date),
                selected = id === value;
              return (
                <Pressable
                  key={id}
                  disabled={!!max && id > max}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={format(date, 'd MMMM yyyy')}
                  onPress={() => select(id)}
                  style={({ pressed }) => ({
                    width: '14.28%',
                    opacity: max && id > max ? 0.35 : 1,
                    height: 44,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 10,
                    backgroundColor: selected ? c.primary : pressed ? c.primaryLight : 'transparent',
                  })}
                >
                  <T
                    bold={id === day()}
                    color={selected ? c.text.inverse : id === day() ? c.primary : c.text.primary}
                  >
                    {i + 1}
                  </T>
                </Pressable>
              );
            })}
          </Line>
          <Line>
            <Act label="Today" onPress={() => select(day())} />
            {!trigger && <Act kind="outline" label="Clear date" onPress={() => select('')} />}
          </Line>
        </Dialog>
      )}
    </>
  );
}
export function Field({
  label,
  value,
  onChange,
  style,
  number,
  revealPassword,
  placeholder,
  ...props
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  number?: boolean;
  revealPassword?: boolean;
  style?: ViewStyle;
} & Omit<TextInputProps, 'onChange' | 'style'>) {
  const { c, theme, small } = useSpace(),
    [focus, set] = useState(false),
    [visible, show] = useState(false);
  const VisibilityIcon = visible ? EyeOff : Eye;
  const withCalendar = placeholder === 'YYYY-MM-DD';
  return (
    <Col style={{ gap: 5, ...style }}>
      {!!label && (
        <T bold size={12}>
          {label}
        </T>
      )}
      <View>
        <TextInput
          value={value}
          accessibilityLabel={label || placeholder}
          onChangeText={onChange}
          autoCapitalize="none"
          placeholder={placeholder}
          placeholderTextColor={c.text.secondary}
          keyboardType={number ? 'decimal-pad' : 'default'}
          onFocus={() => set(true)}
          onBlur={() => set(false)}
          {...props}
          secureTextEntry={revealPassword ? !visible : props.secureTextEntry}
          style={[
            {
              minHeight: props.multiline ? 90 : 44,
              fontSize: small ? 16 : 14,
              fontFamily: theme.typography.family.medium,
              color: c.text.primary,
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: focus ? c.primary : c.border,
              borderRadius: 10,
              paddingLeft: 12,
              paddingRight: withCalendar || revealPassword ? 46 : 12,
              paddingVertical: 9,
            },
            Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as any) : null,
          ]}
        />
        {revealPassword && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={(visible ? 'Hide ' : 'Show ') + label.replace(/ \*$/, '').toLowerCase()}
            onPress={() => show((v) => !v)}
            style={{
              position: 'absolute',
              right: 0,
              top: 0,
              bottom: 0,
              width: 44,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <VisibilityIcon size={19} color={visible ? c.primary : c.text.secondary} />
          </Pressable>
        )}
        {withCalendar && (
          <Calendar label={label} value={value} onChange={onChange} disabled={props.editable === false} />
        )}
      </View>
    </Col>
  );
}
export function TimeInput({
  label,
  value,
  onChange,
  style,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  style?: ViewStyle;
}) {
  const { c, theme, small } = useSpace();
  const [focus, setFocus] = useState(false);
  const initial = splitTime12(value || '');
  const [text, setText] = useState(initial.text);
  const [period, setPeriod] = useState<Meridiem>(initial.period);

  useEffect(() => {
    if (!value) {
      if (!focus) setText('');
      return;
    }
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim())) {
      const next = splitTime12(value.trim());
      setPeriod(next.period);
      if (!focus) setText(next.text);
    } else if (!focus) {
      setText(value);
    }
  }, [value, focus]);

  function handleTextChange(raw: string) {
    setText(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      onChange('');
      return;
    }
    const parsed24 = toTime24(trimmed, period);
    if (parsed24) {
      setPeriod(splitTime12(parsed24).period);
      onChange(parsed24);
    } else {
      onChange(trimmed);
    }
  }

  function handleBlur() {
    setFocus(false);
    const parsed24 = toTime24(text, period);
    if (parsed24) {
      const next = splitTime12(parsed24);
      setText(next.text);
      setPeriod(next.period);
      if (parsed24 !== value) onChange(parsed24);
    }
  }

  function handlePeriod(nextPeriod: Meridiem) {
    setPeriod(nextPeriod);
    const current24 = toTime24(text, period);
    if (current24) {
      const base12 = splitTime12(current24).text;
      const converted24 = toTime24(base12, nextPeriod);
      if (converted24) {
        setText(base12);
        onChange(converted24);
      }
    }
  }

  const resolved24 = /^([01]\d|2[0-3]):[0-5]\d$/.test((value || '').trim())
    ? value.trim()
    : toTime24(text, period);

  return (
    <Col style={{ gap: 5, ...style }}>
      {!!label && (
        <T bold size={12}>
          {label}
        </T>
      )}
      <Line style={{ flexWrap: 'nowrap', gap: 6, alignItems: 'center' }}>
        <View style={grow}>
          <TextInput
            value={text}
            accessibilityLabel={label}
            onChangeText={handleTextChange}
            onFocus={() => setFocus(true)}
            onBlur={handleBlur}
            autoCapitalize="none"
            placeholder="09:00"
            placeholderTextColor={c.text.secondary}
            keyboardType="numbers-and-punctuation"
            style={{
              minHeight: 44,
              fontSize: small ? 16 : 14,
              fontFamily: theme.typography.family.medium,
              color: c.text.primary,
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: focus ? c.primary : c.border,
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 9,
            }}
          />
        </View>
        {(['AM', 'PM'] as const).map((p) => {
          const active = period === p;
          return (
            <Pressable
              key={p}
              accessibilityRole="button"
              accessibilityLabel={`${label.replace(/ \*$/, '')} ${p}`}
              accessibilityState={{ selected: active }}
              onPress={() => handlePeriod(p)}
              style={({ pressed }) => ({
                minHeight: 44,
                minWidth: 48,
                paddingHorizontal: 12,
                borderRadius: 10,
                borderWidth: 1,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: active ? c.primary : pressed ? c.primaryLight : c.surface,
                borderColor: active ? c.primary : c.border,
              })}
            >
              <T bold size={13} color={active ? c.text.inverse : c.text.primary}>
                {p}
              </T>
            </Pressable>
          );
        })}
      </Line>
      {resolved24 ? (
        <T size={11} muted>
          {formatTime12(resolved24)} · {resolved24} (24h)
        </T>
      ) : text.trim().length > 0 ? (
        <T size={11} color={c.danger}>
          Enter time as hh:mm (e.g. 09:00) and select AM or PM
        </T>
      ) : null}
    </Col>
  );
}
export function Choice({
  value,
  items,
  onChange,
  label,
}: {
  value: string;
  items: string[];
  onChange: (v: string) => void;
  label: string;
}) {
  const [open, show] = useState(false);
  const name = (v: string) => (v === 'ALL' ? 'All ' + label : v.replaceAll('_', ' '));
  return (
    <View style={{ flexGrow: 1, minWidth: 110 }}>
      <Act kind="outline" label={name(value)} onPress={() => show(true)} />
      <Dialog title={label} open={open} close={() => show(false)}>
        {items.map((item) => (
          <Act
            key={item}
            label={name(item)}
            kind={item === value ? 'soft' : 'quiet'}
            onPress={() => {
              onChange(item);
              show(false);
            }}
          />
        ))}
      </Dialog>
    </View>
  );
}
export function Tabs({
  items,
  value,
  onChange,
}: {
  items: readonly string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Line style={{ gap: 6 }}>
      {items.map((x) => (
        <Act compact key={x} kind={x === value ? 'solid' : 'outline'} label={x} onPress={() => onChange(x)} />
      ))}
    </Line>
  );
}
export function Badge({
  children,
  tone = 'primary',
}: {
  children: ReactNode;
  tone?: 'primary' | 'success' | 'danger' | 'warning' | 'accent';
}) {
  const { c } = useSpace();
  return (
    <View
      style={{
        borderRadius: 7,
        backgroundColor: c[(tone + 'Light') as 'primaryLight'],
        alignSelf: 'flex-start',
        paddingVertical: 4,
        paddingHorizontal: 9,
      }}
    >
      <T size={11} bold color={c[tone]}>
        {children}
      </T>
    </View>
  );
}
export function Problem({ error, retry }: { error: unknown; retry?: () => void }) {
  const { c } = useSpace();
  return !error ? null : (
    <Line style={{ padding: 12, borderRadius: 10, backgroundColor: c.dangerLight }}>
      <AlertCircle size={18} color={c.danger} />
      <T size={13} color={c.danger} style={{ flex: 1 }}>
        {typeof error === 'string' ? error : msg(error)}
      </T>
      {retry && <Act label="Retry" icon={RefreshCw} kind="outline" compact onPress={retry} />}
    </Line>
  );
}
export function Status({
  query,
  children,
}: {
  query: { isPending: boolean; error: unknown; refetch: () => unknown };
  children?: ReactNode;
}) {
  const { c } = useSpace();
  return query.error ? (
    <Problem error={query.error} retry={() => query.refetch()} />
  ) : query.isPending ? (
    <Col>
      {[1, 2, 3].map((i) => (
        <Skeleton key={i} />
      ))}
    </Col>
  ) : (
    <>{children}</>
  );
}
export function Empty({ text }: { text: string }) {
  const { muted } = useSpace();
  return (
    <Col style={{ alignItems: 'center', padding: 28 }}>
      <Inbox color={muted} size={28} />
      <T muted>{text}</T>
    </Col>
  );
}
export function Dialog({
  title,
  children,
  close,
  open = true,
  drawer = false,
  bleed = false,
  popover = false,
  backdropColor = '#0F172A66',
  maxWidth = 620,
  footer,
  headerAction,
  headerIcon,
}: {
  title: string;
  close: () => void;
  open?: boolean;
  drawer?: boolean;
  bleed?: boolean;
  popover?: boolean;
  backdropColor?: string;
  maxWidth?: number;
  footer?: ReactNode;
  headerAction?: ReactNode;
  headerIcon?: ReactNode;
  children: ReactNode;
}) {
  const { c, dark, small, subtle, width, height } = useSpace(),
    { reduceMotion } = useGlassPreferences(),
    insets = useSafeAreaInsets();
  // RN Web dispatches Escape to the topmost Modal via onRequestClose.
  // A second keydown handler here would also dismiss its parent editor.
  if (!open) return null;
  const drawerWidth = Math.min(570, width - Math.min(54, Math.max(12, width * 0.07)));
  const overlayColor = popover
    ? 'transparent'
    : drawer
      ? dark
        ? 'rgba(10, 10, 10, 0.4)'
        : 'rgba(15, 23, 42, 0.4)'
      : backdropColor;
  const Container = drawer ? View : SafeAreaView;
  return (
    <Modal visible transparent animationType="none" onRequestClose={close}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(140)} style={{ flex: 1 }}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={[
              { flex: 1, backgroundColor: overlayColor },
              drawer && Platform.OS === 'web' ? ({ backdropFilter: 'blur(3px)' } as ViewStyle) : null,
            ]}
          >
            <Container
              style={{
                flex: 1,
                justifyContent: drawer || popover ? 'flex-start' : 'center',
                alignItems: drawer || popover ? 'flex-end' : 'center',
                padding: drawer ? 0 : popover ? 12 : small ? 10 : 18,
                ...(popover ? { paddingTop: small ? 114 : 70 } : {}),
              }}
            >
              <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Dismiss" onPress={close} />
              <Animated.View
                entering={
                  reduceMotion
                    ? undefined
                    : drawer
                      ? FadeInRight.duration(180)
                      : FadeInDown.duration(180).withInitialValues({
                          opacity: 0,
                          transform: [{ translateY: 8 }],
                        })
                }
                style={{
                  width: drawer ? drawerWidth : '100%',
                  maxWidth: drawer ? drawerWidth : popover ? 360 : maxWidth,
                  maxHeight: drawer ? '100%' : Math.max(320, height - (small ? 20 : 36)),
                  height: drawer ? '100%' : undefined,
                  backgroundColor: drawer ? c.background : c.surface,
                  borderRadius: drawer ? 0 : popover ? 12 : 16,
                  ...(drawer
                    ? {
                        borderTopLeftRadius: 18,
                        borderBottomLeftRadius: 18,
                        borderLeftWidth: 1,
                        borderColor: c.border,
                        ...(Platform.OS === 'android'
                          ? { elevation: 6 }
                          : Platform.OS === 'ios'
                            ? {
                                shadowColor: '#0F172A',
                                shadowOffset: { width: -8, height: 0 },
                                shadowOpacity: 0.2,
                                shadowRadius: 22,
                              }
                            : ({ boxShadow: '-12px 0 44px rgba(15, 23, 42, 0.2)' } as ViewStyle)),
                      }
                    : popover
                      ? { boxShadow: '0 10px 36px #1823381f', borderColor: c.border, borderWidth: 1 }
                      : {}),
                  overflow: 'hidden',
                }}
              >
                {drawer ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      minHeight: 68 + insets.top,
                      paddingTop: Math.max(10, insets.top),
                      paddingBottom: 10,
                      paddingHorizontal: 18,
                      borderBottomWidth: 1,
                      borderColor: c.border,
                      backgroundColor: c.surface,
                    }}
                  >
                    <View
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}
                    >
                      {headerIcon}
                      <T size={16} bold lines={1}>
                        {title}
                      </T>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      {headerAction}
                      <Interaction
                        label="Close"
                        hitSlop={4}
                        onPress={close}
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 9,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        activeStyle={{ backgroundColor: subtle }}
                      >
                        {(active) => <X size={21} color={active ? c.text.primary : c.text.secondary} />}
                      </Interaction>
                    </View>
                  </View>
                ) : (
                  <Line
                    style={{
                      paddingHorizontal: 20,
                      paddingVertical: 12,
                      borderBottomWidth: 1,
                      borderColor: c.border,
                    }}
                  >
                    <T size={18} bold style={grow}>
                      {title}
                    </T>
                    {headerAction}
                    <Act only compact kind="quiet" icon={X} label="Close" onPress={close} />
                  </Line>
                )}
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  style={drawer ? { flex: 1, backgroundColor: c.background } : { flexShrink: 1 }}
                  contentContainerStyle={{
                    padding: popover || (drawer && bleed) ? 0 : 20,
                    gap: popover || (drawer && bleed) ? 0 : 14,
                    ...(drawer ? { flexGrow: 1, paddingBottom: Math.max(bleed ? 14 : 20, insets.bottom) } : {}),
                  }}
                >
                  {children}
                </ScrollView>
                {footer && (
                  <Line
                    style={{
                      justifyContent: 'flex-end',
                      borderTopWidth: 1,
                      borderColor: c.border,
                      padding: 14,
                      ...(drawer ? { backgroundColor: c.surface, paddingBottom: Math.max(14, insets.bottom) } : {}),
                    }}
                  >
                    <Act label="Cancel" kind="quiet" onPress={close} />
                    {footer}
                  </Line>
                )}
                {headerAction && Platform.OS !== 'web' && <ThemeFade />}
              </Animated.View>
            </Container>
          </KeyboardAvoidingView>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}
export type Column<T> = [string, (row: T, index: number) => ReactNode, number?];
export { tableWidth };
export function Table<T extends Row>({
  data,
  columns,
  empty = 'No records found',
  expansion,
  id,
}: {
  data: T[];
  columns: Column<T>[];
  empty?: ReactNode;
  id?: (row: T) => string;
  expansion?: {
    label: (row: T) => string;
    toggle: (row: T) => void;
    open: (row: T) => boolean;
    content: (row: T) => ReactNode;
  };
}) {
  const { c, subtle } = useSpace(),
    [page, set] = useState(0),
    [viewportWidth, setViewportWidth] = useState(0),
    max = Math.ceil(data.length / 30),
    p = Math.max(0, Math.min(page, max - 1));
  useEffect(() => set(0), [data.length]);
  // Keep headings and values aligned. Pan the table as a unit on narrow screens.
  const minWidth = tableMinWidth(columns.map(([, , weight]) => weight));
  const innerWidth = tableWidth(viewportWidth, minWidth);
  const scroller = React.useRef<ScrollView>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ x: 0, animated: false });
  }, [p]);

  return (
    <Col
      style={{
        gap: 0,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 14,
        overflow: 'hidden',
        backgroundColor: c.surface,
      }}
    >
      <ScrollView
        ref={scroller}
        horizontal
        nestedScrollEnabled
        onLayout={(e) => {
          const next = Math.floor(e.nativeEvent.layout.width);
          if (next > 0 && next !== viewportWidth) setViewportWidth(next);
        }}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <Col
          style={
            viewportWidth > 0
              ? { width: innerWidth, minWidth, gap: 0 }
              : { flexGrow: 1, minWidth, gap: 0, flexBasis: 0 }
          }
        >
          <Line
            style={{
              paddingHorizontal: 14,
              paddingVertical: 10,
              backgroundColor: subtle,
              flexWrap: 'nowrap',
            }}
          >
            {columns.map(([name, , w]) => (
              <View key={name} style={{ flex: w || 1, minWidth: 0 }}>
                <T size={11} bold muted>
                  {name.toUpperCase()}
                </T>
              </View>
            ))}
          </Line>

          {data.slice(p * 30, p * 30 + 30).map((r, i) => (
            <React.Fragment key={id ? id(r) : String(r.id ?? r._local_id ?? i)}>
              <HoverRow
                label={expansion?.label(r)}
                expanded={expansion?.open(r)}
                onPress={expansion ? () => expansion.toggle(r) : undefined}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                  borderTopWidth: 1,
                  borderColor: c.border,
                }}
              >
                {columns.map(([name, render, w], j) => {
                  const value = render(r, i + p * 30);
                  return (
                    <View key={name} style={{ flex: w || 1, minWidth: 0 }}>
                      <View style={{ minWidth: 0, flexShrink: 1, maxWidth: '100%' }}>
                        {React.isValidElement(value) ? (
                          value
                        ) : (
                          <T bold={!j} size={13} style={{ fontVariant: ['tabular-nums'] }}>
                            {value == null || value === '' ? '—' : String(value)}
                          </T>
                        )}
                      </View>
                    </View>
                  );
                })}
              </HoverRow>
              {expansion?.open(r) && (
                <View style={{ padding: 14, backgroundColor: subtle }}>{expansion.content(r)}</View>
              )}
            </React.Fragment>
          ))}
        </Col>
      </ScrollView>
      {!data.length &&
        (typeof empty !== 'string' ? (
          empty
        ) : (
          <T muted size={13} style={{ textAlign: 'center', paddingVertical: 28, paddingHorizontal: 16 }}>
            {empty}
          </T>
        ))}
      {max > 1 && <Pager page={p + 1} pages={max} setPage={(next) => set(next - 1)} />}
    </Col>
  );
}
export function Pager({
  page,
  pages,
  setPage,
}: {
  page: number;
  pages: number;
  setPage: (v: number) => void;
}) {
  return (
    <Line style={{ justifyContent: 'space-between', padding: 8 }}>
      <Act
        label="Previous"
        compact
        kind="outline"
        icon={ArrowLeft}
        disabled={page <= 1}
        onPress={() => setPage(page - 1)}
      />
      <T size={12}>
        Page {page} of {Math.max(1, pages)}
      </T>
      <Act
        label="Next"
        compact
        kind="outline"
        icon={ArrowRight}
        disabled={page >= pages}
        onPress={() => setPage(page + 1)}
      />
    </Line>
  );
}
export type Spec = [string, string, string?, string[]?];
export function Fields({
  spec,
  values,
  set,
  columns = 1,
}: {
  columns?: number;
  spec: Spec[];
  values: Row;
  set: (v: Row) => void;
}) {
  return (
    <>
      {columns > 1 ? (
        <Line style={{ alignItems: 'flex-end' }}>
          {spec.map((field) => (
            <Col
              key={field[0]}
              style={{ flexGrow: 1, flexBasis: columns === 2 ? '46%' : '29%', minWidth: 110 }}
            >
              <Fields spec={[field]} values={values} set={set} />
            </Col>
          ))}
        </Line>
      ) : (
        spec.map(([key, name, type, options]) => {
          const change = (v: string) => set({ ...values, [key]: v }),
            value = String(values[key] ?? '');
          return options ? (
            <Col key={key}>
              <T bold size={12}>
                {name}
              </T>
              <Tabs items={options} value={value} onChange={change} />
            </Col>
          ) : (
            <Field
              key={key}
              label={name}
              value={value}
              onChange={change}
              number={type === 'number'}
              multiline={type === 'area'}
              secureTextEntry={type === 'password'}
              placeholder={type === 'date' ? 'YYYY-MM-DD' : undefined}
            />
          );
        })
      )}
    </>
  );
}
