import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { ActivityLogEntry } from '../api/jellyfin/types';
import { Avatar } from '../components/media';
import { NotificationPermissionBanner } from '../components/NotificationPermissionBanner';
import { SessionCard } from '../components/SessionCard';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Loading,
  SectionTitle,
  StatTile,
} from '../components/ui';
import { countSessions } from '../domain/liveSessions';
import { errorText } from '../i18n/errorText';
import { useLiveSessions } from '../hooks/useLiveSessions';
import { useNow } from '../hooks/useNow';
import { useActivityLog } from '../hooks/useServer';
import type { RootStackParamList } from '../navigation/types';
import { useAuthStore } from '../stores/authStore';
import { colors, spacing, typography } from '../theme';
import { formatRelative, parseDate } from '../utils/format';

export function DashboardScreen() {
  const { t } = useTranslation();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useAuthStore(s => s.route);
  const config = useAuthStore(s => s.config);
  const { live, socketStatus, isLoading, error, refetch, isRefetching } =
    useLiveSessions();
  const activity = useActivityLog(15);
  const now = useNow(1000);
  const counters = countSessions(live);

  const onRefresh = () => {
    void refetch();
    void activity.refetch();
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={onRefresh}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
    >
      <View style={styles.header}>
        <Text style={typography.caption} numberOfLines={1}>
          {config?.displayName} ·{' '}
          {route === 'local' ? t('common.local') : t('common.external')}
        </Text>
        {socketStatus === 'open' ? (
          <Badge
            label={t('dashboard.live')}
            color={colors.playing}
            icon="access-point"
          />
        ) : (
          <Badge
            label={t('dashboard.polling')}
            color={colors.textMuted}
            icon="refresh"
          />
        )}
      </View>

      <NotificationPermissionBanner />

      <View style={styles.stats}>
        <StatTile
          label={t('dashboard.streams')}
          value={counters.total}
          icon="play-network"
        />
        <StatTile
          label={t('dashboard.playing')}
          value={counters.playing}
          color={colors.playing}
          icon="play"
        />
        <StatTile
          label={t('dashboard.paused')}
          value={counters.paused}
          color={colors.paused}
          icon="pause"
        />
        <StatTile
          label={t('dashboard.transcode')}
          value={counters.transcode}
          color={colors.transcode}
          icon="cog-transfer"
        />
        <StatTile
          label={t('dashboard.directStream')}
          value={counters.directStream}
          color={colors.directStream}
          icon="swap-horizontal"
        />
        <StatTile
          label={t('dashboard.directPlay')}
          value={counters.directPlay}
          color={colors.directPlay}
          icon="check-circle-outline"
        />
      </View>

      <SectionTitle>{t('dashboard.whoIsWatching')}</SectionTitle>
      {isLoading ? (
        <Loading />
      ) : error && live.length === 0 ? (
        <Card>
          <EmptyState
            icon="lan-disconnect"
            title={t('errors.loadFailed')}
            message={errorText(t, error)}
            action={
              <Button
                label={t('common.retry')}
                variant="secondary"
                onPress={onRefresh}
              />
            }
          />
        </Card>
      ) : live.length === 0 ? (
        <Card>
          <EmptyState
            icon="television-off"
            title={t('dashboard.nobody')}
            message={t('dashboard.nobodyHint')}
          />
        </Card>
      ) : (
        live.map(s => (
          <SessionCard
            key={s.sessionId}
            session={s}
            now={now}
            onPress={() =>
              navigation.navigate('SessionDetail', { sessionId: s.sessionId })
            }
          />
        ))
      )}

      <SectionTitle>{t('dashboard.recentEvents')}</SectionTitle>
      <Card>
        {activity.isLoading ? (
          <Loading />
        ) : activity.error ? (
          <EmptyState
            icon="alert-circle-outline"
            title={t('errors.loadFailed')}
            message={errorText(t, activity.error)}
          />
        ) : (activity.data?.Items ?? []).length === 0 ? (
          <EmptyState icon="history" title={t('dashboard.noEvents')} />
        ) : (
          (activity.data?.Items ?? []).map((e, i) => (
            <EventRow key={e.Id ?? i} entry={e} now={now} first={i === 0} />
          ))
        )}
      </Card>
    </ScrollView>
  );
}

function EventRow({
  entry,
  now,
  first,
}: {
  entry: ActivityLogEntry;
  now: number;
  first: boolean;
}) {
  const name = entry.Name ?? '—';
  return (
    <View style={[styles.event, !first && styles.eventBorder]}>
      <Avatar
        userId={entry.UserId ?? null}
        tag={entry.UserPrimaryImageTag ?? null}
        name={name}
        size={28}
      />
      <View style={styles.eventBody}>
        <Text style={typography.body} numberOfLines={2}>
          {name}
        </Text>
        <Text style={typography.caption}>
          {formatRelative(parseDate(entry.Date), new Date(now))}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  event: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  eventBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  eventBody: { flex: 1, gap: 2 },
});
