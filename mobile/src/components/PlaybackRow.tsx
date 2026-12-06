import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import {
  isOpen,
  playbackSubtitle,
  playbackTitle,
  STATUS_COLORS,
} from '../domain/activity';
import type { JournalPlayback } from '../native/monitor';
import { colors, spacing, typography } from '../theme';
import { formatDurationHuman, formatTime } from '../utils/format';
import { Poster } from './media';
import { Badge, Card, ProgressBar } from './ui';

/** Une lecture du journal local : affiche, utilisateur, état, point le plus loin atteint. */
export function PlaybackRow({
  playback,
  onPress,
  now,
}: {
  playback: JournalPlayback;
  onPress: () => void;
  now: number;
}) {
  const { t } = useTranslation();
  const color = STATUS_COLORS[playback.status];
  const subtitle = playbackSubtitle(playback);
  const end =
    playback.endedAt ?? (isOpen(playback.status) ? now : playback.lastSeenAt);
  const times = `${formatTime(new Date(playback.startedAt))} → ${
    isOpen(playback.status) ? '…' : formatTime(new Date(end))
  }`;
  return (
    <Card onPress={onPress} style={styles.card}>
      <Poster
        itemId={playback.posterItemId}
        tag={playback.posterTag}
        width={48}
      />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={[typography.body, styles.title]} numberOfLines={1}>
            {playbackTitle(playback)}
          </Text>
          <Badge label={t(`playbackStatus.${playback.status}`)} color={color} />
        </View>
        {subtitle ? (
          <Text style={typography.caption} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        <Text style={typography.caption} numberOfLines={1}>
          {playback.userName} · {playback.deviceName}
        </Text>
        <View style={styles.progressRow}>
          <View style={styles.progress}>
            <ProgressBar value={playback.maxPercent} color={color} />
          </View>
          <Text style={[typography.caption, styles.pct]}>
            {playback.maxPercent != null ? `${playback.maxPercent} %` : '—'}
          </Text>
        </View>
        <Text style={styles.times}>
          {times} · {formatDurationHuman(Math.max(0, end - playback.startedAt))}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.sm },
  body: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, fontWeight: '600' },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  progress: { flex: 1 },
  pct: { minWidth: 40, textAlign: 'right' },
  times: { fontSize: 11, color: colors.textFaint },
});
