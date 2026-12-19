import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text as NativeText, View, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Path } from 'react-native-svg';
import { Plus, UserRound } from 'lucide-react-native';
import { useAuthStore } from '@/stores/authStore';
import { useGlassPreferences } from '@/components/glass/LiquidGlass';
import { finePointer } from './Interaction';
import { T, useSpace } from './ui';

const STRAP_BRAND = 'NEXSYRUS';
const STRAP_LETTERS = Array.from(STRAP_BRAND);
const STRAP_ANCHOR_OFFSET = 35;
const TAP_DISTANCE = 6;
const MAX_PULL_DISTANCE = 180;
const CARD_MIN_HEIGHT = 336;

const AnimatedPath = Animated.createAnimatedComponent(Path);

function clamp(value: number, min: number, max: number) {
  'worklet';
  return Math.max(min, Math.min(max, value));
}

function strapGeometry(
  side: -1 | 1,
  anchorX: number,
  anchorY: number,
  strapLength: number,
  dragX: number,
  dragY: number,
) {
  'worklet';
  const ax = anchorX + side * STRAP_ANCHOR_OFFSET;
  const ay = anchorY;
  const ex = anchorX + dragX;
  const ey = strapLength + dragY;
  const cx = anchorX + side * STRAP_ANCHOR_OFFSET * 0.62 + dragX * 0.22;
  const cy = ay + (ey - ay) * 0.56;
  return { ax, ay, cx, cy, ex, ey };
}

function StrapLetter({
  letter,
  index,
  side,
  anchorX,
  anchorY,
  strapLength,
  fontSize,
  x,
  y,
}: {
  letter: string;
  index: number;
  side: -1 | 1;
  anchorX: number;
  anchorY: number;
  strapLength: number;
  fontSize: number;
  x: SharedValue<number>;
  y: SharedValue<number>;
}) {
  const t = 0.16 + (0.58 * index) / Math.max(1, STRAP_LETTERS.length - 1);
  const style = useAnimatedStyle(() => {
    const { ax, ay, cx, cy, ex, ey } = strapGeometry(side, anchorX, anchorY, strapLength, x.value, y.value);
    const u = 1 - t;
    const px = u * u * ax + 2 * u * t * cx + t * t * ex;
    const py = u * u * ay + 2 * u * t * cy + t * t * ey;
    const tx = 2 * u * (cx - ax) + 2 * t * (ex - cx);
    const ty = 2 * u * (cy - ay) + 2 * t * (ey - cy);
    const rot = Math.atan2(ty, tx) - Math.PI / 2;
    return {
      transform: [{ translateX: px }, { translateY: py }, { rotateZ: `${rot}rad` }],
    };
  }, [side, anchorX, anchorY, strapLength, t]);

  return (
    <Animated.Text
      style={[
        {
          position: 'absolute',
          left: -8,
          top: -8,
          width: 16,
          height: 16,
          lineHeight: 16,
          textAlign: 'center',
          color: '#e5e7ef',
          fontSize,
          fontWeight: '700',
          includeFontPadding: false,
        },
        style,
      ]}
    >
      {letter}
    </Animated.Text>
  );
}

function LanyardStrap({
  side,
  anchorX,
  anchorY,
  strapLength,
  x,
  y,
}: {
  side: -1 | 1;
  anchorX: number;
  anchorY: number;
  strapLength: number;
  x: SharedValue<number>;
  y: SharedValue<number>;
}) {
  const pathProps = useAnimatedProps(() => {
    const { ax, ay, cx, cy, ex, ey } = strapGeometry(side, anchorX, anchorY, strapLength, x.value, y.value);
    return { d: `M ${ax} ${ay} Q ${cx} ${cy} ${ex} ${ey}` };
  }, [side, anchorX, anchorY, strapLength]);

  return (
    <>
      <AnimatedPath
        animatedProps={pathProps}
        stroke="#454954"
        strokeWidth={20}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <AnimatedPath
        animatedProps={pathProps}
        stroke="#23252e"
        strokeWidth={17}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </>
  );
}

function MetalClip() {
  return (
    <View
      pointerEvents="none"
      style={{
        width: 24,
        height: 25,
        alignSelf: 'center',
        marginTop: -2,
        marginBottom: -9,
        zIndex: 2,
        borderWidth: 3,
        borderColor: '#8b99aa',
        borderRadius: 8,
        overflow: 'hidden',
        ...(Platform.OS === 'android'
          ? { elevation: 2 }
          : {
              shadowColor: '#0F172A',
              shadowOffset: { width: 0, height: 3 },
              shadowOpacity: 0.22,
              shadowRadius: 4,
            }),
      }}
    >
      <LinearGradient
        colors={['#a0adba', '#e9eef4', '#8f9cad']}
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0.42 }}
        end={{ x: 1, y: 0.58 }}
        style={{ flex: 1 }}
      />
    </View>
  );
}

function StaticStraps() {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'relative',
        width: 88,
        height: 82,
        alignSelf: 'center',
      }}
    >
      {([-24, 24] as const).map((angle) => (
        <View
          key={angle}
          style={{
            position: 'absolute',
            top: -5,
            bottom: 0,
            left: 34,
            width: 20,
            borderLeftWidth: 1,
            borderRightWidth: 1,
            borderColor: '#454954',
            backgroundColor: '#23252e',
            alignItems: 'center',
            justifyContent: 'center',
            transformOrigin: '50% 100%',
            transform: [{ rotateZ: `${angle}deg` }],
          }}
        >
          {STRAP_LETTERS.map((letter, index) => (
            <NativeText
              key={`${angle}-${index}`}
              style={{
                color: '#e5e7ef',
                fontSize: 8,
                lineHeight: 8.5,
                fontWeight: '700',
                includeFontPadding: false,
              }}
            >
              {letter}
            </NativeText>
          ))}
        </View>
      ))}
    </View>
  );
}

function DetailRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  const { theme } = useSpace();
  return (
    <View style={{ gap: 1 }}>
      <T muted size={11} style={{ lineHeight: 15 }}>
        {label}
      </T>
      <T
        mono={mono}
        size={mono ? 11 : 13}
        style={{
          lineHeight: mono ? 16 : 18,
          ...(mono ? {} : { fontFamily: theme.typography.family.semiBold }),
        }}
      >
        {value}
      </T>
    </View>
  );
}

export function Account({ shop, role }: { shop: string; role?: string }) {
  const { c, dark, theme, width, height } = useSpace();
  const { reduceMotion } = useGlassPreferences();
  const user = useAuthStore((s) => s.user);
  const still = reduceMotion || height <= 460;

  const [details, setDetails] = useState(false);
  const [faceHeights, setFaceHeights] = useState({ front: CARD_MIN_HEIGHT, back: CARD_MIN_HEIGHT });
  const cardHeight = Math.max(CARD_MIN_HEIGHT, faceHeights.front, faceHeights.back);

  const dragged = useRef(false);
  const clearDragTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const x = useSharedValue(still ? 0 : -12);
  const y = useSharedValue(still ? 0 : -14);
  const tiltX = useSharedValue(0);
  const tiltY = useSharedValue(0);
  const flip = useSharedValue(0);

  useEffect(() => {
    if (still) {
      x.value = 0;
      y.value = 0;
      tiltX.value = 0;
      tiltY.value = 0;
      return;
    }
    x.value = -12;
    y.value = -14;
    x.value = withSpring(0, { damping: 8, stiffness: 120, mass: 0.85 });
    y.value = withSpring(0, { damping: 10, stiffness: 150, mass: 0.85 });
  }, [still]);

  useEffect(
    () => () => {
      if (clearDragTimer.current) clearTimeout(clearDragTimer.current);
    },
    [],
  );

  const drawerWidth = Math.min(570, width - Math.min(54, Math.max(12, width * 0.07)));
  const cardWidth = Math.min(316, drawerWidth - 32);
  const strapLength = clamp(height * 0.17, 76, 136);
  const anchorX = drawerWidth / 2;
  const anchorY = 3;

  useEffect(() => {
    setFaceHeights({ front: CARD_MIN_HEIGHT, back: CARD_MIN_HEIGHT });
  }, [cardWidth]);
  const letterFontSize = clamp(strapLength / 12, 7, 10);
  const portraitMinHeight = Math.round(clamp(height * 0.22, 148, 206));
  const portraitInitialSize = Math.round(clamp(width * 0.15, 64, 100));

  const rawName = user?.name?.trim() || '';
  const rawEmail = user?.email?.trim() || '';
  const displayName = rawName || rawEmail;
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join('')
    .toLocaleUpperCase();
  const roleLabel = role || user?.role
    ?.toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

  const markDragged = (value: boolean) => {
    if (clearDragTimer.current) {
      clearTimeout(clearDragTimer.current);
      clearDragTimer.current = null;
    }
    if (value) {
      dragged.current = true;
    } else {
      clearDragTimer.current = setTimeout(() => {
        dragged.current = false;
      }, 60);
    }
  };

  const resetTilt = () => {
    if (still) return;
    const config = { duration: 145, easing: Easing.out(Easing.ease) };
    tiltX.value = withTiming(0, config);
    tiltY.value = withTiming(0, config);
  };

  const setTilt = (rx: number, ry: number) => {
    const config = { duration: 145, easing: Easing.out(Easing.ease) };
    tiltX.value = withTiming(rx, config);
    tiltY.value = withTiming(ry, config);
  };

  const maxPullX = Math.max(36, drawerWidth / 2 - cardWidth * 0.36);
  const availablePull = Math.max(0, height - 68 - strapLength - cardHeight - 28);
  const maxPullY = Math.min(MAX_PULL_DISTANCE, Math.max(64, availablePull));
  const minPullY = -(strapLength - 17);

  const drag = Gesture.Pan()
    .enabled(!still)
    .minDistance(TAP_DISTANCE)
    .onStart(() => {
      runOnJS(markDragged)(true);
      tiltX.value = withTiming(0, { duration: 90 });
      tiltY.value = withTiming(0, { duration: 90 });
    })
    .onUpdate((e) => {
      x.value = clamp(e.translationX, -maxPullX, maxPullX);
      y.value = clamp(e.translationY, minPullY, maxPullY);
    })
    .onEnd((e) => {
      x.value = withSpring(0, { damping: 7, stiffness: 140, mass: 0.85, velocity: e.velocityX * 0.4 });
      y.value = withSpring(0, { damping: 10, stiffness: 175, mass: 0.85, velocity: e.velocityY * 0.35 });
    })
    .onFinalize(() => {
      runOnJS(markDragged)(false);
    });

  const lanyardStyle = useAnimatedStyle(() => {
    const dx = x.value * 0.78;
    const dy = (strapLength + y.value - anchorY) * 0.44;
    const angle = clamp(Math.atan2(dy, dx) - Math.PI / 2, -0.45, 0.45);
    return {
      transform: [
        { translateX: x.value },
        { translateY: strapLength + y.value },
        { rotateZ: `${angle}rad` },
      ],
    };
  }, [strapLength, anchorY]);

  const frontStyle = useAnimatedStyle(() => {
    const normalized = Math.abs(flip.value % 360);
    return {
      opacity: normalized < 90 || normalized > 270 ? 1 : 0,
      transform: [
        { perspective: 1100 },
        { rotateX: `${tiltX.value}deg` },
        { rotateY: `${flip.value + tiltY.value}deg` },
      ],
    };
  });

  const backStyle = useAnimatedStyle(() => {
    const normalized = Math.abs(flip.value % 360);
    return {
      opacity: normalized >= 90 && normalized <= 270 ? 1 : 0,
      transform: [
        { perspective: 1100 },
        { rotateX: `${tiltX.value}deg` },
        { rotateY: `${180 + flip.value + tiltY.value}deg` },
      ],
    };
  });

  const toggleFlip = () => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    const next = !details;
    setDetails(next);
    flip.value = withTiming(next ? -180 : 0, {
      easing: Easing.inOut(Easing.ease),
      duration: still ? 0 : 380,
    });
  };

  const cardShadow: ViewStyle =
    Platform.OS === 'android'
      ? { elevation: 4 }
      : Platform.OS === 'ios'
        ? {
            shadowColor: dark ? '#000000' : '#0F172A',
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: dark ? 0.42 : 0.22,
            shadowRadius: 18,
          }
        : ({
            boxShadow: dark ? '0 10px 20px rgba(10, 10, 10, 0.4)' : '0 10px 20px rgba(15, 23, 42, 0.24)',
          } as ViewStyle);

  const faceBase: ViewStyle = {
    minHeight: cardHeight,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 22,
    backgroundColor: c.surface,
    backfaceVisibility: 'hidden',
    ...cardShadow,
  };

  const cardFaces = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Flip account ID"
      accessibilityHint={details ? 'Shows front of account ID' : 'Shows account details'}
      onPress={toggleFlip}
      onPointerMove={(e) => {
        if (Platform.OS !== 'web' || still || !finePointer() || e.nativeEvent.buttons) return;
        const rect = (e.currentTarget as unknown as HTMLElement).getBoundingClientRect();
        const px = clamp((e.nativeEvent.clientX - rect.left) / rect.width, 0, 1);
        const py = clamp((e.nativeEvent.clientY - rect.top) / rect.height, 0, 1);
        setTilt((0.5 - py) * 16, (px - 0.5) * 16);
      }}
      onPointerLeave={resetTilt}
      onPointerDown={resetTilt}
      style={{ width: cardWidth, minHeight: cardHeight }}
    >
      <View style={{ position: 'relative', minHeight: cardHeight }}>
        <Animated.View
          pointerEvents={details ? 'none' : 'auto'}
          aria-hidden={details}
          accessibilityElementsHidden={details}
          importantForAccessibility={details ? 'no-hide-descendants' : 'yes'}
          onLayout={(e) => {
            const h = Math.ceil(e.nativeEvent.layout.height);
            if (h > faceHeights.front) setFaceHeights((prev) => ({ ...prev, front: h }));
          }}
          style={[faceBase, { padding: 14 }, frontStyle]}
        >
          <LinearGradient
            colors={['#2457e6', '#1742c1']}
            start={{ x: 0, y: 0 }}
            end={{ x: 0.85, y: 1 }}
            style={{
              position: 'relative',
              minHeight: portraitMinHeight,
              marginTop: 5,
              marginBottom: 12,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            }}
          >
            <View style={{ position: 'absolute', top: 12, left: 12, opacity: 0.75 }}>
              <Plus size={19} color="#ffffff" />
            </View>
            {initials ? (
              <NativeText
                style={{
                  color: '#ffffff',
                  fontFamily: theme.typography.family.bold,
                  fontSize: portraitInitialSize,
                  lineHeight: Math.round(portraitInitialSize * 1.08),
                  fontWeight: '700',
                  letterSpacing: -0.04 * portraitInitialSize,
                }}
              >
                {initials}
              </NativeText>
            ) : (
              <UserRound size={50} color="#ffffff" />
            )}
          </LinearGradient>

          <View style={{ paddingHorizontal: 4, paddingBottom: 12 }}>
            {!!displayName && (
              <T bold size={20} style={{ lineHeight: 24 }}>
                {displayName}
              </T>
            )}
            {!!roleLabel && (
              <T muted size={12} style={{ marginTop: 4, lineHeight: 16 }}>
                {roleLabel}
              </T>
            )}
            {!!shop && (
              <T muted size={12} style={{ marginTop: 4, lineHeight: 16 }}>
                {shop}
              </T>
            )}
          </View>

          <View
            style={{
              marginTop: 'auto',
              paddingTop: 10,
              borderTopWidth: 1,
              borderColor: c.border,
            }}
          >
            <T muted size={11} style={{ textAlign: 'center', lineHeight: 15 }}>
              Tap to flip
            </T>
          </View>
        </Animated.View>

        <Animated.View
          pointerEvents={details ? 'auto' : 'none'}
          aria-hidden={!details}
          accessibilityElementsHidden={!details}
          importantForAccessibility={!details ? 'no-hide-descendants' : 'yes'}
          onLayout={(e) => {
            const h = Math.ceil(e.nativeEvent.layout.height);
            if (h > faceHeights.back) setFaceHeights((prev) => ({ ...prev, back: h }));
          }}
          style={[
            faceBase,
            {
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              padding: 20,
            },
            backStyle,
          ]}
        >
          <View style={{ paddingBottom: 9, borderBottomWidth: 1, borderColor: c.border }}>
            <T bold size={15} style={{ lineHeight: 21 }}>
              Account details
            </T>
          </View>
          <View style={{ marginTop: 10, gap: 8 }}>
            {!!rawName && <DetailRow label="Name" value={rawName} />}
            {!!rawEmail && <DetailRow label="Email" value={rawEmail} />}
            {!!roleLabel && <DetailRow label="Role" value={roleLabel} />}
            {!!shop && <DetailRow label="Workspace" value={shop} />}
            <DetailRow label="Account ID" value={user?.id || '—'} mono />
          </View>
        </Animated.View>
      </View>
    </Pressable>
  );

  if (still) {
    return (
      <View style={{ width: '100%', alignItems: 'center', paddingBottom: 18 }}>
        <View style={{ width: cardWidth, alignItems: 'center' }}>
          <StaticStraps />
          <MetalClip />
          {cardFaces}
        </View>
      </View>
    );
  }

  const stageHeight = strapLength + cardHeight + 36;
  const svgHeight = strapLength + MAX_PULL_DISTANCE + 40;

  return (
    <View
      style={{
        position: 'relative',
        width: '100%',
        minHeight: stageHeight,
        paddingBottom: strapLength + 28,
        overflow: 'hidden',
      }}
    >
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: anchorX - 48,
          width: 96,
          height: 5,
          borderBottomLeftRadius: 5,
          borderBottomRightRadius: 5,
          backgroundColor: '#31343d',
          zIndex: 3,
        }}
      />

      <Svg
        pointerEvents="none"
        width={drawerWidth}
        height={svgHeight}
        style={{ position: 'absolute', top: 0, left: 0 }}
      >
        <LanyardStrap side={-1} anchorX={anchorX} anchorY={anchorY} strapLength={strapLength} x={x} y={y} />
        <LanyardStrap side={1} anchorX={anchorX} anchorY={anchorY} strapLength={strapLength} x={x} y={y} />
      </Svg>

      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: drawerWidth,
          height: svgHeight,
        }}
      >
        {([-1, 1] as const).map((side) =>
          STRAP_LETTERS.map((letter, index) => (
            <StrapLetter
              key={`${side}-${index}`}
              letter={letter}
              index={index}
              side={side}
              anchorX={anchorX}
              anchorY={anchorY}
              strapLength={strapLength}
              fontSize={letterFontSize}
              x={x}
              y={y}
            />
          )),
        )}
      </View>

      <GestureDetector gesture={drag}>
        <Animated.View
          style={[
            {
              position: 'absolute',
              top: 0,
              left: (drawerWidth - cardWidth) / 2,
              width: cardWidth,
              transformOrigin: '50% 0%',
            },
            lanyardStyle,
          ]}
        >
          <MetalClip />
          {cardFaces}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
