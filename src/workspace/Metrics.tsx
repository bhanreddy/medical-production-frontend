import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path, Circle, Defs, LinearGradient, Stop, Line as Rule } from 'react-native-svg';
import { useSpace, Col, T, Line, Panel, Empty } from './ui';
import { money, type Row } from './data';
export function Stats({ items }: { items: [string, React.ReactNode, string?][] }) {
  const { small, width } = useSpace();
  return (
    <Line>
      {items.map(([k, v, note]) => (
        <Panel
          key={k}
          style={{
            flexBasis: width < 640 && items.length === 3 ? '100%' : small ? '45%' : 140,
            flexGrow: 1,
            gap: 5,
            padding: 16,
            borderRadius: 14,
          }}
        >
          <T muted bold size={11}>
            {k.toUpperCase()}
          </T>
          <T size={19} bold>
            {v ?? '—'}
          </T>
          {note && (
            <T muted size={11}>
              {note}
            </T>
          )}
        </Panel>
      ))}
    </Line>
  );
}
export function Chart({
  points,
  area = true,
  height = 104,
}: {
  points: Row[];
  area?: boolean;
  height?: number;
}) {
  const { c } = useSpace(),
    [index, select] = useState<number | null>(null);
  if (!points.length) return <Empty text="No revenue recorded for this period." />;
  const max = Math.max(...points.map((p) => Number(p.revenue) || 0), 1),
    coord = points.map((p, i) => [
      points.length === 1 ? 250 : 8 + (i * 484) / Math.max(points.length - 1, 1),
      130 - ((Number(p.revenue) || 0) / max) * (area ? 90 : 115),
    ]);
  const line = coord.reduce((path, [x, y], i) => {
    if (!i) return 'M' + x + ' ' + y;
    const mid = (coord[i - 1][0] + x) / 2;
    return path + ' C' + mid + ' ' + coord[i - 1][1] + ' ' + mid + ' ' + y + ' ' + x + ' ' + y;
  }, '');
  const current = index !== null ? points[index] : null;
  return (
    <Col style={{ gap: 3 }}>
      <View style={{ height }}>
        <Svg width="100%" height={height} viewBox="0 0 500 140" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={c.primary} stopOpacity=".25" />
              <Stop offset="1" stopColor={c.primary} stopOpacity=".01" />
            </LinearGradient>
          </Defs>
          {[10, 50, 90, 130].map((y) => (
            <Rule key={y} x1="0" x2="500" y1={y} y2={y} stroke={c.border} strokeDasharray="4 5" />
          ))}
          {area && <Path d={line + ' L492 132 L8 132 Z'} fill="url(#chartFill)" />}
          <Path d={line} fill="none" strokeWidth={area ? 2.5 : 2} stroke={c.primary} />
          {coord.map(([x, y], i) => (
            <Circle
              key={i}
              cx={x}
              cy={y}
              r={i === index ? 5 : 3}
              opacity={i === index || points.length === 1 ? 1 : 0}
              fill={c.surface}
              strokeWidth={2}
              stroke={c.primary}
            />
          ))}
        </Svg>
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row' }}>
          {points.map((point, i) => {
            const left = i === 0 ? 0 : (coord[i - 1][0] + coord[i][0]) / 2;
            const right = i === points.length - 1 ? 500 : (coord[i][0] + coord[i + 1][0]) / 2;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={[
                  point.date || point.day,
                  money(point.revenue),
                  point.bills != null ? point.bills + ' invoices' : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                testID={'revenue-point-' + i}
                key={i}
                style={{ flex: right - left }}
                onHoverIn={() => select(i)}
                onHoverOut={() => select(null)}
                onFocus={() => select(i)}
                onBlur={() => select(null)}
                onPress={() => select(i === index ? null : i)}
              />
            );
          })}
        </View>
        {current && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 2,
              ...((index ?? 0) < points.length / 2 ? { right: 8 } : { left: 8 }),
              backgroundColor: c.surface,
              padding: 8,
              borderWidth: 1,
              borderRadius: 8,
              borderColor: c.border,
              maxWidth: '94%',
            }}
          >
            <T size={11} muted>
              {current.date || current.day}
            </T>
            <T size={12} color={c.primary} bold>
              {money(current.revenue)}
              {current.bills != null ? ' · ' + current.bills + ' invoices' : ''}
            </T>
          </View>
        )}
      </View>
      <Line style={{ justifyContent: points.length === 1 ? 'center' : 'space-between', gap: 0 }}>
        {points.map(
          (p, i) =>
            i % Math.ceil(points.length / 7) === 0 && (
              <Pressable
                key={i}
                onHoverIn={() => select(i)}
                onHoverOut={() => select(null)}
                onPress={() => select(i === index ? null : i)}
              >
                <T muted size={11}>
                  {p.day ||
                    (p.date && /^\d{4}-/.test(p.date) && points.length <= 7
                      ? new Date(p.date.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-IN', {
                          weekday: 'short',
                        })
                      : p.date?.slice(-6))}
                </T>
              </Pressable>
            ),
        )}
      </Line>
    </Col>
  );
}
