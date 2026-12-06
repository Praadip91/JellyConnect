import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EventTimeline } from '../components/EventTimeline';
import { Poster } from '../components/media';
import { UserLink } from '../components/UserLink';
import {
  Badge,
  Button,
  Card,
  InfoRow,
  Loading,
  ProgressBar,
  SectionTitle,
} from '../components/ui';
import { isOpen, watchedMs } from '../domain/activity';
import {
  entrySubtitle,
  entryTitle,
  HISTORY_STATUS_COLORS,
} from '../domain/history';
import { usePlaybackDetail } from '../hooks/useMonitor';
import { useNow } from '../hooks/useNow';
import type { RootStackParamList } from '../navigation/types';
import { colors, spacing, typography } from '../theme';
import {
  formatClock,
  formatDateTime,
  formatDurationHuman,
} from '../utils/format';
import type { HistorySession } from '../domain/history';

type Props = NativeStackScreenProps<RootStackParamList, 'HistoryDetail'>;

/** Fiche d'une lecture de l'historique (conception §5.3). */
export function HistoryDetailScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const { entry } = route.params;
  const now = useNow(15_000);
  const journal = usePlaybackDetail(entry.journalUid ?? '');
  const detail = entry.journalUid ? journal.data : null;

  const sessions = entry.sessions ?? [];
  const grouped = sessions.length > 1;
  const color = HISTORY_STATUS_COLORS[entry.status];
  const subtitle = entrySubtitle(entry);
  const pauses = detail?.events.filter(e => e.type === 'pause').length ?? 0;
  const resumes = detail?.events.filter(e => e.type === 'resume').length ?? 0;
  const watched =
    entry.watchedSec != null
      ? entry.watchedSec * 1000
      : detail
      ? watchedMs(detail, detail.events, now)
      : null;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Poster itemId={entry.posterItemId} tag={entry.posterTag} width={96} />
        <View style={styles.headerText}>
          <Text style={typography.title}>{entryTitle(entry)}</Text>
          {subtitle ? <Text style={typography.body}>{subtitle}</Text> : null}
          <Badge label={t(`history.status.${entry.status}`)} color={color} />
          {detail?.closeReason ? (
            <Text style={typography.caption}>
              {t(`activity.closeReason.${detail.closeReason}`)}
            </Text>
          ) : null}
        </View>
      </View>

      <Card style={styles.progressCard}>
        <View style={styles.progressRow}>
          <Text style={typography.caption}>
            {t(grouped ? 'history.percentMaxTitle' : 'history.percentTitle')}
          </Text>
          <Text style={typography.heading}>
            {entry.percent != null ? `${entry.percent} %` : '—'}
          </Text>
        </View>
        <ProgressBar
          value={entry.percent}
          color={entry.percentSource === 'estimated' ? colors.textMuted : color}
          height={6}
        />
        <Text
          style={[
            typography.caption,
            entry.percentSource === 'estimated' && styles.estimated,
          ]}
        >
          {t(`history.source.${entry.percentSource ?? 'none'}`)}
        </Text>
      </Card>

      {entry.enhanced ? (
        <>
          <SectionTitle>{t('history.enhancedTitle')}</SectionTitle>
          <Card>
            <InfoRow
              label={t('history.maxProgress')}
              value={`${
                entry.enhanced.completed ? 100 : entry.enhanced.progress
              } %`}
            />
            <InfoRow
              label={t('history.completedOnce')}
              value={
                <Badge
                  label={
                    entry.enhanced.completed
                      ? t('history.yes')
                      : t('history.no')
                  }
                  color={
                    entry.enhanced.completed
                      ? colors.completed
                      : colors.textMuted
                  }
                />
              }
            />
          </Card>
        </>
      ) : null}

      <SectionTitle>{t('history.detailTitle')}</SectionTitle>
      <Card>
        <InfoRow
          label={t('activity.user')}
          value={
            <UserLink
              name={entry.userName}
              onPress={() =>
                navigation.navigate('UserDetail', {
                  userId: entry.userId,
                  userName: entry.userName,
                })
              }
            />
          }
        />
        <InfoRow
          label={t(grouped ? 'history.lastStarted' : 'history.started')}
          value={formatDateTime(new Date(entry.startedAt))}
        />
        {entry.deviceName ? (
          <InfoRow label={t('activity.device')} value={entry.deviceName} />
        ) : null}
        {entry.client ? (
          <InfoRow label={t('activity.client')} value={entry.client} />
        ) : null}
        {entry.playMethod ? (
          <InfoRow label={t('activity.method')} value={entry.playMethod} />
        ) : null}
        {watched != null ? (
          <InfoRow
            label={t('history.watchedTime')}
            value={formatDurationHuman(watched)}
          />
        ) : null}
        {entry.runtimeMs != null ? (
          <InfoRow
            label={t('history.duration')}
            value={formatClock(entry.runtimeMs)}
          />
        ) : null}
        {entry.playCount != null ? (
          <InfoRow label={t('history.playCount')} value={entry.playCount} />
        ) : null}
        <InfoRow
          label={t('history.sources')}
          value={[
            entry.inPlaybackReporting ? t('history.sourcePr') : null,
            entry.journalUid ? t('history.sourceJournal') : null,
          ]
            .filter(Boolean)
            .join(' + ')}
        />
      </Card>

      {grouped ? (
        <>
          <SectionTitle>
            {t('history.sessionsTitle', { n: sessions.length })}
          </SectionTitle>
          <Card>
            {sessions.map(s => (
              <SessionRow
                key={s.key}
                session={s}
                onPress={
                  s.journalUid
                    ? () =>
                        navigation.navigate('ActivityDetail', {
                          uid: s.journalUid as string,
                        })
                    : undefined
                }
              />
            ))}
          </Card>
        </>
      ) : null}

      <SectionTitle>
        {t(grouped ? 'history.timelineLatest' : 'activity.timeline')}
      </SectionTitle>
      <Card style={styles.timelineCard}>
        {!entry.journalUid ? (
          <Text style={typography.caption}>{t('history.noTimeline')}</Text>
        ) : journal.isLoading ? (
          <Loading />
        ) : detail ? (
          <>
            <View style={styles.counts}>
              <InfoRow label={t('history.pauses')} value={pauses} />
              <InfoRow label={t('history.resumes')} value={resumes} />
            </View>
            <EventTimeline
              events={detail.events}
              open={isOpen(detail.status)}
            />
            <Button
              label={t('history.openActivity')}
              variant="secondary"
              icon="pulse"
              onPress={() =>
                navigation.navigate('ActivityDetail', { uid: detail.uid })
              }
            />
          </>
        ) : (
          <Text style={typography.caption}>{t('activity.notFound')}</Text>
        )}
      </Card>
    </ScrollView>
  );
}

/** Une séance d'une ligne regroupée : date, % lu, état ; ouvre la fiche du journal si elle existe. */
function SessionRow({
  session,
  onPress,
}: {
  session: HistorySession;
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  const color = HISTORY_STATUS_COLORS[session.status];
  const pct =
    session.percent != null
      ? `${session.percent} %${
          session.percentSource === 'estimated'
            ? ` (${t('history.estimated')})`
            : ''
        }`
      : '—';
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.session, pressed && styles.pressed]}
    >
      <View style={styles.sessionText}>
        <Text style={typography.body}>
          {formatDateTime(new Date(session.startedAt))}
        </Text>
        <Text style={typography.caption} numberOfLines={1}>
          {[
            pct,
            session.watchedSec != null && session.watchedSec > 0
              ? t('history.watched', {
                  time: formatDurationHuman(session.watchedSec * 1000),
                })
              : null,
            session.deviceName,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <Badge label={t(`history.status.${session.status}`)} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  session: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  sessionText: { flex: 1, gap: 2 },
  pressed: { opacity: 0.6 },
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
  estimated: { color: colors.paused },
  timelineCard: { gap: spacing.sm },
  counts: { marginBottom: spacing.sm },
});
