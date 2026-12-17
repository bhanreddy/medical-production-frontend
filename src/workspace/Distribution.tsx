import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Col, T, Line, Empty, useSpace } from './ui';

export function Distribution({ items, pie = false }: { items: [string, number][]; pie?: boolean }) {
  const [selected, select] = useState<number | null>(null);
  const { c } = useSpace();
  const palette = [c.primary, c.accent, c.warning, c.danger, c.success];
  const total = items.reduce((sum, [, v]) => sum + Number(v), 0);
  if (!total) return <Empty text="No distribution data yet." />;
  const radius = pie ? 39 : 70,
    length = 2 * Math.PI * radius;
  let fraction = 0;
  const sectors = items.map(([key, value], i) => {
    const start = fraction;
    fraction += value / total;
    return {
      key,
      value,
      label: key.replaceAll('_', ' '),
      start,
      end: fraction,
      color: palette[i % palette.length],
    };
  });
  // Resolve hover and taps using the same polar coordinates on all targets.
  const locate = (x: number, y: number) => {
    const dx = x - 84,
      dy = y - 84,
      distance = Math.hypot(dx, dy);
    if (distance > 82 || (!pie && distance < 60)) return null;
    const at = (Math.atan2(dy, dx) / Math.PI / 2 + 1.25) % 1;
    const i = sectors.findIndex((slice) => at < slice.end);
    return i < 0 ? null : i;
  };
  const active = selected === null ? null : sectors[selected];
  return (
    <Col style={{ alignItems: 'center', justifyContent: 'center', flexGrow: 1, gap: 14 }}>
      <Pressable
        accessibilityLabel="Distribution chart"
        accessibilityRole="image"
        style={{ width: 168, height: 168, alignItems: 'center', justifyContent: 'center' }}
        onPointerMove={(e) => select(locate(e.nativeEvent.offsetX, e.nativeEvent.offsetY))}
        onHoverOut={() => select(null)}
        onPress={(e) => {
          const i = locate(e.nativeEvent.locationX, e.nativeEvent.locationY);
          select(i === selected ? null : i);
        }}
      >
        <View pointerEvents="none" style={{ position: 'absolute' }}>
          <Svg width={168} height={168} viewBox="0 0 168 168">
            {sectors.map(({ key, value, start, end, color }, i) =>
              value > 0 ? (
                <Circle
                  key={key}
                  cx={84}
                  cy={84}
                  r={radius}
                  strokeWidth={(pie ? 78 : 20) + (i === selected ? 5 : 0)}
                  stroke={color}
                  fill="none"
                  strokeDasharray={
                    value === total ? undefined : [(end - start) * length, (1 - end + start) * length]
                  }
                  transform={'rotate(' + (start * 360 - 90) + ' 84 84)'}
                />
              ) : null,
            )}
          </Svg>
        </View>
        {active && (
          <View
            pointerEvents="none"
            style={{
              backgroundColor: c.surface,
              padding: 8,
              borderRadius: 8,
              borderColor: c.border,
              borderWidth: 1,
            }}
          >
            <T size={12} bold>
              {active.label} · {active.value}
            </T>
          </View>
        )}
      </Pressable>
      <Line style={{ justifyContent: 'center', gap: 6 }}>
        {sectors.map(({ key, color, label, value }, i) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={label + ' ' + value}
            onPress={() => select(i === selected ? null : i)}
            onHoverIn={() => select(i)}
            onHoverOut={() => select(null)}
            onFocus={() => select(i)}
            onBlur={() => select(null)}
          >
            <Line
              style={{
                padding: 6,
                gap: 6,
                backgroundColor: selected === i ? c.primaryLight : 'transparent',
                borderRadius: 8,
              }}
            >
              <View style={{ backgroundColor: color, borderRadius: 6, width: 12, height: 12 }} />
              <T size={12}>
                {label} · {value}
              </T>
            </Line>
          </Pressable>
        ))}
      </Line>
    </Col>
  );
}
