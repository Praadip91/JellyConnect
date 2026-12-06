import { useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { colors, radius, spacing, typography } from '../theme';

export interface BarDatum {
  key: string;
  /** Libellé sous la barre (affiché seulement si la place le permet). */
  label: string;
  value: number;
  /** Texte affiché quand on touche la barre. */
  detail: string;
}

const AXIS_WIDTH = 44;
const LABEL_HEIGHT = 18;

/** Histogramme vertical (react-native-svg). Toucher une barre affiche sa valeur. */
export function BarChart({
  data,
  height = 160,
  color = colors.primary,
  formatAxis,
  labelEvery,
}: {
  data: BarDatum[];
  height?: number;
  color?: string;
  formatAxis: (value: number) => string;
  /** Un libellé toutes les n barres (calculé d'après la largeur si absent). */
  labelEvery?: number;
}) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const onLayout = (e: LayoutChangeEvent) =>
    setWidth(e.nativeEvent.layout.width);

  const max = Math.max(0, ...data.map(d => d.value));
  const plotW = Math.max(0, width - AXIS_WIDTH);
  const plotH = height - LABEL_HEIGHT;
  const slot = data.length > 0 ? plotW / data.length : 0;
  const barW = Math.max(1, Math.min(28, slot * 0.7));
  const every = labelEvery ?? Math.max(1, Math.ceil(42 / Math.max(1, slot)));
  const current = selected != null ? data[selected] : undefined;

  const toggle = (i: number) => setSelected(i !== selected ? i : null);

  return (
    <View>
      <Text style={[typography.caption, styles.detail]} numberOfLines={1}>
        {current ? current.detail : ' '}
      </Text>
      <View onLayout={onLayout} style={{ height }}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            {[0, 0.5, 1].map(f => {
              const y = plotH - f * (plotH - 4);
              return (
                <Line
                  key={f}
                  x1={AXIS_WIDTH}
                  x2={width}
                  y1={y}
                  y2={y}
                  stroke={colors.border}
                  strokeWidth={1}
                />
              );
            })}
            <SvgText
              x={AXIS_WIDTH - 6}
              y={10}
              fill={colors.textFaint}
              fontSize={10}
              textAnchor="end"
            >
              {max > 0 ? formatAxis(max) : ''}
            </SvgText>
            <SvgText
              x={AXIS_WIDTH - 6}
              y={plotH}
              fill={colors.textFaint}
              fontSize={10}
              textAnchor="end"
            >
              0
            </SvgText>
            {data.map((d, i) => {
              const h = max > 0 ? (d.value / max) * (plotH - 4) : 0;
              const x = AXIS_WIDTH + i * slot + (slot - barW) / 2;
              return (
                <Rect
                  key={d.key}
                  x={x}
                  y={plotH - h}
                  width={barW}
                  height={Math.max(h, d.value > 0 ? 1 : 0)}
                  rx={Math.min(3, barW / 3)}
                  fill={color}
                  opacity={selected == null || selected === i ? 1 : 0.4}
                />
              );
            })}
            {data.map((d, i) =>
              i % every === 0 ? (
                <SvgText
                  key={`l-${d.key}`}
                  x={AXIS_WIDTH + i * slot + slot / 2}
                  y={height - 4}
                  fill={colors.textMuted}
                  fontSize={10}
                  textAnchor="middle"
                >
                  {d.label}
                </SvgText>
              ) : null,
            )}
          </Svg>
        ) : null}
        {/* Zones tactiles transparentes, une par barre. */}
        <View style={[styles.touchLayer, { height: plotH }]}>
          {data.map((d, i) => (
            <Pressable
              key={`t-${d.key}`}
              style={styles.touch}
              onPress={() => toggle(i)}
              accessibilityLabel={d.detail}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

/** Ligne de classement : libellé, barre proportionnelle et valeur. */
export function RankRow({
  rank,
  label,
  sublabel,
  value,
  ratio,
  color = colors.accent,
  left,
  onPress,
}: {
  rank?: number;
  label: string;
  sublabel?: string;
  value: string;
  ratio: number;
  color?: string;
  left?: ReactNode;
  onPress?: () => void;
}) {
  const content = (
    <>
      {rank != null ? <Text style={styles.rank}>{rank}</Text> : null}
      {left}
      <View style={styles.rankBody}>
        <View style={styles.rankHeader}>
          <Text style={[typography.body, styles.rankLabel]} numberOfLines={1}>
            {label}
          </Text>
          <Text style={[typography.caption, styles.rankValue]}>{value}</Text>
        </View>
        {sublabel ? (
          <Text style={typography.caption} numberOfLines={1}>
            {sublabel}
          </Text>
        ) : null}
        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              {
                width: `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%`,
                backgroundColor: color,
              },
            ]}
          />
        </View>
      </View>
    </>
  );
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.rankRow, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        {content}
      </Pressable>
    );
  }
  return <View style={styles.rankRow}>{content}</View>;
}

export interface SplitPart {
  key: string;
  label: string;
  value: number;
  color: string;
  detail: string;
}

/** Barre de répartition (ex. films / séries) avec légende. */
export function SplitBar({ parts }: { parts: SplitPart[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <View style={styles.split}>
      <View style={styles.splitTrack}>
        {parts.map(p =>
          p.value > 0 ? (
            <View
              key={p.key}
              style={{ flex: p.value, backgroundColor: p.color }}
            />
          ) : null,
        )}
      </View>
      {parts.map(p => (
        <View key={p.key} style={styles.legendRow}>
          <View style={[styles.dot, { backgroundColor: p.color }]} />
          <Text style={[typography.body, styles.legendLabel]}>{p.label}</Text>
          <Text style={typography.caption}>
            {total > 0 ? `${Math.round((p.value / total) * 100)} %` : '—'} ·{' '}
            {p.detail}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  touchLayer: {
    position: 'absolute',
    left: AXIS_WIDTH,
    right: 0,
    top: 0,
    flexDirection: 'row',
  },
  touch: { flex: 1 },
  detail: { minHeight: 16, marginBottom: spacing.xs, textAlign: 'right' },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  pressed: { opacity: 0.6 },
  rank: {
    width: 20,
    textAlign: 'center',
    color: colors.textFaint,
    fontWeight: '700',
  },
  rankBody: { flex: 1, gap: 2 },
  rankHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rankLabel: { flex: 1, fontWeight: '600' },
  rankValue: { color: colors.text },
  track: {
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
    marginTop: 2,
  },
  fill: { height: '100%', borderRadius: radius.pill },
  split: { gap: spacing.sm },
  splitTrack: {
    flexDirection: 'row',
    height: 10,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: colors.surfaceRaised,
  },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legendLabel: { flex: 1 },
});
