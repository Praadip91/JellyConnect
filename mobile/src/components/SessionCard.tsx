import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons/static';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import type { PlayMethod } from '../api/jellyfin/types';
import {
  extrapolatePositionMs,
  progressPercent,
  type LiveSession,
} from '../domain/liveSessions';
import { colors, spacing, typography } from '../theme';
import { formatClock, formatTime } from '../utils/format';
import { Avatar, Poster } from './media';
import { Badge, Card, ProgressBar } from './ui';

export function playMethodColor(method: PlayMethod | null): string {
  switch (method) {
    case 'Transcode':
      return colors.transcode;
    case 'DirectStream':
      return colors.directStream;
    case 'DirectPlay':
      return colors.directPlay;
    default:
      return colors.textMuted;
  }
}

export function SessionCard({
  session,
  now,
  onPress,
}: {
  session: LiveSession;
  now: number;
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  const position = extrapolatePositionMs(session, now);
  const pct = progressPercent(session, now);
  const statusColor = session.isPaused ? colors.paused : colors.playing;

  return (
    <Card onPress={onPress} style={styles.card}>
      <Poster
        itemId={session.posterItemId}
        tag={session.posterTag}
        width={60}
      />
      <View style={styles.body}>
        <Text style={typography.heading} numberOfLines={1}>
          {session.title}
          {session.year && !session.subtitle ? (
            <Text style={typography.caption}>{`  ${session.year}`}</Text>
          ) : null}
        </Text>
        {session.subtitle ? (
          <Text style={typography.caption} numberOfLines={1}>
            {session.subtitle}
          </Text>
        ) : null}

        <View style={styles.row}>
          <Avatar
            userId={session.userId}
            tag={session.userImageTag}
            name={session.userName}
            size={20}
          />
          <Text style={[typography.body, styles.user]} numberOfLines={1}>
            {session.userName}
          </Text>
          <MaterialDesignIcons
            name="cellphone-link"
            size={14}
            color={colors.textFaint}
          />
          <Text style={[typography.caption, styles.device]} numberOfLines={1}>
            {session.deviceName}
          </Text>
        </View>

        <View style={styles.row}>
          <Badge
            label={session.isPaused ? t('status.paused') : t('status.playing')}
            color={statusColor}
            icon={session.isPaused ? 'pause' : 'play'}
          />
          {session.playMethod ? (
            <Badge
              label={t(`playMethod.${session.playMethod}`)}
              color={playMethodColor(session.playMethod)}
            />
          ) : null}
          {session.isPaused && session.lastPausedAt ? (
            <Text style={typography.caption}>
              {t('dashboard.pausedSince', {
                time: formatTime(session.lastPausedAt),
              })}
            </Text>
          ) : null}
        </View>

        <ProgressBar value={pct} color={statusColor} />
        <View style={styles.timeRow}>
          <Text style={typography.caption}>{formatClock(position)}</Text>
          <Text style={typography.caption}>
            {pct != null ? `${pct} %` : ''}
          </Text>
          <Text style={typography.caption}>
            {formatClock(session.durationMs)}
          </Text>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.sm },
  body: { flex: 1, gap: 5 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  user: { fontWeight: '600', maxWidth: '45%' },
  device: { flexShrink: 1 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
});
