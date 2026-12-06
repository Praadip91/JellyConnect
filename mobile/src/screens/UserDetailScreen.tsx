import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { HistoryRow } from '../components/HistoryRow';
import { Avatar } from '../components/media';
import { PeriodPicker, usePeriodState } from '../components/PeriodPicker';
import { StatsContent } from '../components/StatsContent';
import {
  Button,
  Card,
  EmptyState,
  Loading,
  SectionTitle,
  StatTile,
} from '../components/ui';
import { MEDIA_TYPES } from '../api/jellyfin/playbackReporting';
import { normalizeId } from '../domain/history';
import { presetPeriod } from '../domain/stats';
import { useHistory } from '../hooks/useHistory';
import { useUsers } from '../hooks/useServer';
import { usePlayedCounts } from '../hooks/useStats';
import type { RootStackParamList } from '../navigation/types';
import { colors, spacing, typography } from '../theme';
import { formatRelative, parseDate } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'UserDetail'>;

const RECENT_COUNT = 5;
const ALL_TYPES = [...MEDIA_TYPES];

/** Fiche utilisateur : médias vus (UserData), lectures récentes et statistiques filtrées (§6). */
export function UserDetailScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const userId = normalizeId(route.params.userId);
  const users = useUsers();
  const user = users.data?.find(u => u.Id && normalizeId(u.Id) === userId);
  const name = user?.Name ?? route.params.userName;
  const played = usePlayedCounts(userId);
  const [period, setPeriod] = usePeriodState('30d');

  // Lectures récentes : les 30 derniers jours, quel que soit le choix de période des statistiques.
  const recentPeriod = useMemo(() => presetPeriod('30d'), []);
  const recent = useHistory({ period: recentPeriod, userId, types: ALL_TYPES });
  const lastActivity = parseDate(user?.LastActivityDate);

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <Avatar
          userId={userId}
          tag={user?.PrimaryImageTag ?? null}
          name={name}
          size={64}
        />
        <View style={styles.headerText}>
          <Text style={typography.title}>{name}</Text>
          {lastActivity ? (
            <Text style={typography.caption}>
              {t('user.lastActivity')} : {formatRelative(lastActivity)}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.tiles}>
        <StatTile
          label={t('user.watchedMovies')}
          value={played.data?.movies ?? (played.isLoading ? '…' : '—')}
          icon="movie-check-outline"
        />
        <StatTile
          label={t('user.watchedEpisodes')}
          value={played.data?.episodes ?? (played.isLoading ? '…' : '—')}
          icon="television-play"
        />
      </View>
      <Text style={[typography.caption, styles.hint]}>
        {t('user.playedHint')}
      </Text>

      <SectionTitle>{t('user.recent')}</SectionTitle>
      {recent.isLoading ? (
        <Loading />
      ) : recent.entries.length === 0 ? (
        <Card>
          <EmptyState icon="history" title={t('history.empty')} />
        </Card>
      ) : (
        recent.entries
          .slice(0, RECENT_COUNT)
          .map(entry => (
            <HistoryRow
              key={entry.key}
              entry={entry}
              showUser={false}
              onPress={() => navigation.navigate('HistoryDetail', { entry })}
            />
          ))
      )}
      <Button
        label={t('user.seeHistory')}
        variant="secondary"
        icon="history"
        onPress={() =>
          navigation.navigate('Tabs', { screen: 'History', params: { userId } })
        }
      />

      <SectionTitle>{t('user.stats')}</SectionTitle>
      <PeriodPicker value={period} onChange={setPeriod} />
      <StatsContent period={period.period} userId={userId} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  headerText: { flex: 1, gap: spacing.xs },
  tiles: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  hint: { marginTop: spacing.xs },
});
