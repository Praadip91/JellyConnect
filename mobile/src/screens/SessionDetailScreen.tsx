import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Avatar, Poster } from '../components/media';
import { playMethodColor } from '../components/SessionCard';
import {
  Badge,
  Card,
  EmptyState,
  InfoRow,
  ProgressBar,
} from '../components/ui';
import { extrapolatePositionMs, progressPercent } from '../domain/liveSessions';
import { useLiveSessions } from '../hooks/useLiveSessions';
import { useNow } from '../hooks/useNow';
import type { RootStackParamList } from '../navigation/types';
import { colors, spacing, typography } from '../theme';
import { formatBitrate, formatClock } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'SessionDetail'>;

export function SessionDetailScreen({ route }: Props) {
  const { t } = useTranslation();
  const { live } = useLiveSessions();
  const now = useNow(1000);
  const session = live.find(s => s.sessionId === route.params.sessionId);

  if (!session) {
    return (
      <View style={styles.root}>
        <EmptyState icon="stop-circle-outline" title={t('session.ended')} />
      </View>
    );
  }

  const pct = progressPercent(session, now);
  const statusColor = session.isPaused ? colors.paused : colors.playing;
  const tr = session.transcode;
  const stream = tr
    ? [tr.container, tr.videoCodec, tr.audioCodec, formatBitrate(tr.bitrate)]
        .filter(Boolean)
        .join(' · ')
    : null;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Poster
          itemId={session.posterItemId}
          tag={session.posterTag}
          width={110}
        />
        <View style={styles.heroBody}>
          <Text style={typography.title}>{session.title}</Text>
          {session.subtitle ? (
            <Text style={typography.body}>{session.subtitle}</Text>
          ) : null}
          {session.year ? (
            <Text style={typography.caption}>{session.year}</Text>
          ) : null}
          <View style={styles.row}>
            <Badge
              label={
                session.isPaused ? t('status.paused') : t('status.playing')
              }
              color={statusColor}
              icon={session.isPaused ? 'pause' : 'play'}
            />
            {session.playMethod ? (
              <Badge
                label={t(`playMethod.${session.playMethod}`)}
                color={playMethodColor(session.playMethod)}
              />
            ) : null}
          </View>
        </View>
      </View>

      <Card style={styles.block}>
        <Text style={typography.caption}>{t('session.progress')}</Text>
        <ProgressBar value={pct} color={statusColor} height={6} />
        <View style={styles.timeRow}>
          <Text style={typography.body}>
            {formatClock(extrapolatePositionMs(session, now))}
          </Text>
          <Text style={[typography.body, styles.bold]}>
            {pct != null ? `${pct} %` : '—'}
          </Text>
          <Text style={typography.body}>{formatClock(session.durationMs)}</Text>
        </View>
      </Card>

      <Card>
        <InfoRow
          label={t('session.user')}
          value={
            <View style={styles.row}>
              <Avatar
                userId={session.userId}
                tag={session.userImageTag}
                name={session.userName}
                size={22}
              />
              <Text style={typography.body}>{session.userName}</Text>
            </View>
          }
        />
        <InfoRow label={t('session.device')} value={session.deviceName} />
        <InfoRow label={t('session.client')} value={session.client} />
        {session.remoteAddress ? (
          <InfoRow label={t('session.address')} value={session.remoteAddress} />
        ) : null}
        <InfoRow
          label={t('session.method')}
          value={
            session.playMethod
              ? t(`playMethod.${session.playMethod}`)
              : t('common.unknown')
          }
        />
        {tr ? (
          <>
            {stream ? (
              <InfoRow label={t('session.stream')} value={stream} />
            ) : null}
            <InfoRow
              label={t('session.directParts')}
              value={
                [
                  tr.isVideoDirect ? t('session.videoDirect') : null,
                  tr.isAudioDirect ? t('session.audioDirect') : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || '—'
              }
            />
            <InfoRow
              label={t('session.hardware')}
              value={tr.hardware ?? t('session.software')}
            />
            {tr.reasons.length > 0 ? (
              <InfoRow
                label={t('session.reasons')}
                value={tr.reasons.join(', ')}
              />
            ) : null}
          </>
        ) : null}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  hero: { flexDirection: 'row', gap: spacing.lg },
  heroBody: { flex: 1, gap: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  block: { gap: spacing.sm },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  bold: { fontWeight: '700' },
});
