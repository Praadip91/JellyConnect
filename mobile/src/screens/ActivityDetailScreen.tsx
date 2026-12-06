import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { EventTimeline } from '../components/EventTimeline';
import { Poster } from '../components/media';
import { UserLink } from '../components/UserLink';
import {
  Badge,
  Card,
  EmptyState,
  InfoRow,
  Loading,
  ProgressBar,
  SectionTitle,
} from '../components/ui';
import {
  isOpen,
  playbackSubtitle,
  playbackTitle,
  sessionSpanMs,
  STATUS_COLORS,
  watchedMs,
} from '../domain/activity';
import { usePlaybackDetail } from '../hooks/useMonitor';
import { useNow } from '../hooks/useNow';
import type { RootStackParamList } from '../navigation/types';
import { colors, spacing, typography } from '../theme';
import {
  formatClock,
  formatDateTime,
  formatDurationHuman,
} from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'ActivityDetail'>;

export function ActivityDetailScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const { uid } = route.params;
  const detail = usePlaybackDetail(uid);
  const now = useNow(5_000);

  if (detail.isLoading) {
    return (
      <View style={styles.root}>
        <Loading />
      </View>
    );
  }
  const p = detail.data;
  if (!p) {
    return (
      <View style={styles.root}>
        <EmptyState icon="help-circle-outline" title={t('activity.notFound')} />
      </View>
    );
  }

  const color = STATUS_COLORS[p.status];
  const subtitle = playbackSubtitle(p);
  const open = isOpen(p.status);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Poster itemId={p.posterItemId} tag={p.posterTag} width={96} />
        <View style={styles.headerText}>
          <Text style={typography.title}>{playbackTitle(p)}</Text>
          {subtitle ? <Text style={typography.body}>{subtitle}</Text> : null}
          <Badge label={t(`playbackStatus.${p.status}`)} color={color} />
          {p.closeReason ? (
            <Text style={typography.caption}>
              {t(`activity.closeReason.${p.closeReason}`)}
            </Text>
          ) : null}
        </View>
      </View>

      <Card style={styles.progressCard}>
        <View style={styles.progressRow}>
          <Text style={typography.caption}>{t('activity.reached')}</Text>
          <Text style={typography.heading}>
            {p.maxPercent != null ? `${p.maxPercent} %` : '—'}
          </Text>
        </View>
        <ProgressBar value={p.maxPercent} color={color} height={6} />
      </Card>

      <SectionTitle>{t('activity.detailTitle')}</SectionTitle>
      <Card>
        <InfoRow
          label={t('activity.user')}
          value={
            <UserLink
              name={p.userName}
              onPress={() =>
                navigation.navigate('UserDetail', {
                  userId: p.userId,
                  userName: p.userName,
                })
              }
            />
          }
        />
        <InfoRow label={t('activity.device')} value={p.deviceName} />
        <InfoRow label={t('activity.client')} value={p.client} />
        {p.playMethod ? (
          <InfoRow label={t('activity.method')} value={p.playMethod} />
        ) : null}
        <InfoRow
          label={t('activity.started')}
          value={formatDateTime(new Date(p.startedAt))}
        />
        {p.endedAt != null ? (
          <InfoRow
            label={t('activity.ended')}
            value={formatDateTime(new Date(p.endedAt))}
          />
        ) : null}
        <InfoRow
          label={t('activity.watched')}
          value={formatDurationHuman(watchedMs(p, p.events, now))}
        />
        <InfoRow
          label={t('activity.span')}
          value={formatDurationHuman(sessionSpanMs(p, now))}
        />
        <InfoRow
          label={t('activity.lastPosition')}
          value={formatClock(p.lastPositionMs)}
        />
        {p.runtimeMs != null ? (
          <InfoRow
            label={t('activity.duration')}
            value={formatClock(p.runtimeMs)}
          />
        ) : null}
        {!p.startObserved ? (
          <Text style={styles.note}>{t('activity.estimatedStart')}</Text>
        ) : null}
      </Card>

      <SectionTitle>{t('activity.timeline')}</SectionTitle>
      <Card>
        <EventTimeline events={p.events} open={open} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  header: { flexDirection: 'row', gap: spacing.lg, marginBottom: spacing.lg },
  headerText: { flex: 1, gap: spacing.xs, alignItems: 'flex-start' },
  progressCard: { gap: spacing.sm },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  note: { ...typography.caption, color: colors.paused, marginTop: spacing.sm },
});
