import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons/static';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Chips } from '../components/Chips';
import { HistoryRow } from '../components/HistoryRow';
import { PeriodPicker, usePeriodState } from '../components/PeriodPicker';
import { Button, EmptyState, Loading } from '../components/ui';
import { MEDIA_TYPES } from '../api/jellyfin/playbackReporting';
import { groupByDay } from '../domain/activity';
import {
  filterHistory,
  HISTORY_STATUSES,
  normalizeId,
  type HistoryEntry,
  type HistoryStatus,
} from '../domain/history';
import { useHistory } from '../hooks/useHistory';
import { useUsers } from '../hooks/useServer';
import type { RootStackParamList, TabParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme';
import { formatDayLabel } from '../utils/format';

type TypeFilter = 'all' | 'Movie' | 'Episode';
type StatusFilter = 'all' | HistoryStatus;

interface Section {
  key: string;
  title: string;
  data: HistoryEntry[];
}

/** Historique : toutes les lectures d'une période, avec le pourcentage lu (conception §5). */
export function HistoryScreen() {
  const { t } = useTranslation();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<TabParamList, 'History'>>();
  const users = useUsers();

  const [period, setPeriod] = usePeriodState('30d');
  const [userId, setUserId] = useState<string>('all');
  const [type, setType] = useState<TypeFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');

  // Ouverture depuis une fiche utilisateur : filtre sur cet utilisateur.
  const routeUserId = route.params?.userId;
  useEffect(() => {
    if (routeUserId) {
      setUserId(normalizeId(routeUserId));
    }
  }, [routeUserId]);

  const types = useMemo(
    () => (type === 'all' ? [...MEDIA_TYPES] : [type]),
    [type],
  );
  const history = useHistory({
    period: period.period,
    userId: userId === 'all' ? null : userId,
    types,
  });

  const filtered = useMemo(
    () =>
      filterHistory(history.entries, {
        statuses: status === 'all' ? null : [status],
        search,
      }),
    [history.entries, status, search],
  );

  const sections = useMemo<Section[]>(
    () =>
      groupByDay(filtered).map(day => ({
        key: day.key,
        title: formatDayLabel(day.timestamp, {
          today: t('activity.today'),
          yesterday: t('activity.yesterday'),
        }),
        data: day.data,
      })),
    [filtered, t],
  );

  const userOptions = useMemo(
    () => [
      { value: 'all', label: t('history.userAll') },
      ...(users.data ?? [])
        .filter(u => u.Id)
        .map(u => ({
          value: normalizeId(u.Id as string),
          label: u.Name ?? '?',
        })),
    ],
    [users.data, t],
  );

  const filtersActive = status !== 'all' || search.trim().length > 0;

  const header = (
    <View style={styles.filters}>
      <PeriodPicker value={period} onChange={setPeriod} />
      <Chips<TypeFilter>
        options={[
          { value: 'all', label: t('history.typeAll') },
          { value: 'Movie', label: t('history.typeMovie') },
          { value: 'Episode', label: t('history.typeEpisode') },
        ]}
        value={type}
        onChange={setType}
      />
      {userOptions.length > 2 ? (
        <Chips<string>
          options={userOptions}
          value={userId}
          onChange={setUserId}
        />
      ) : null}
      <Chips<StatusFilter>
        options={[
          { value: 'all', label: t('history.statusAll') },
          ...HISTORY_STATUSES.map(s => ({
            value: s,
            label: t(`history.status.${s}`),
          })),
        ]}
        value={status}
        onChange={setStatus}
      />
      <View style={styles.search}>
        <MaterialDesignIcons
          name="magnify"
          size={18}
          color={colors.textFaint}
        />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('history.search')}
          placeholderTextColor={colors.textFaint}
          style={styles.searchInput}
          autoCorrect={false}
          returnKeyType="search"
        />
        {search ? (
          <MaterialDesignIcons
            name="close-circle"
            size={18}
            color={colors.textFaint}
            onPress={() => setSearch('')}
          />
        ) : null}
      </View>
      {history.prState === 'missing' || history.prState === 'error' ? (
        <View style={styles.banner}>
          <MaterialDesignIcons
            name="alert-outline"
            size={18}
            color={colors.paused}
          />
          <Text style={[typography.caption, styles.bannerText]}>
            {t(
              history.prState === 'missing'
                ? 'history.prMissing'
                : 'history.prError',
            )}
          </Text>
        </View>
      ) : null}
      {search.trim() && history.hasNextPage ? (
        <Text style={typography.caption}>
          {t('history.searchPartial', { count: history.entries.length })}
        </Text>
      ) : null}
    </View>
  );

  return (
    <SectionList
      style={styles.root}
      contentContainerStyle={styles.content}
      sections={history.isLoading ? [] : sections}
      keyExtractor={item => item.key}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      renderSectionHeader={({ section }) => (
        <Text style={styles.sectionTitle}>{section.title}</Text>
      )}
      renderItem={({ item }) => (
        <HistoryRow
          entry={item}
          onPress={() => navigation.navigate('HistoryDetail', { entry: item })}
        />
      )}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (
          history.hasNextPage &&
          !history.isFetchingNextPage &&
          !filtersActive
        ) {
          void history.fetchNextPage();
        }
      }}
      refreshControl={
        <RefreshControl
          refreshing={history.isRefetching && !history.isFetchingNextPage}
          onRefresh={() => {
            void history.refetch();
          }}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
      ListEmptyComponent={
        history.isLoading ? (
          <Loading />
        ) : (
          <EmptyState
            icon="history"
            title={t(
              filtersActive || userId !== 'all' || type !== 'all'
                ? 'history.emptyFiltered'
                : 'history.empty',
            )}
          />
        )
      }
      ListFooterComponent={
        history.hasNextPage ? (
          <View style={styles.footer}>
            <Button
              label={t('history.loadMore')}
              variant="secondary"
              loading={history.isFetchingNextPage}
              onPress={() => {
                void history.fetchNextPage();
              }}
            />
          </View>
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: {
    padding: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
    flexGrow: 1,
  },
  filters: { gap: spacing.sm, marginBottom: spacing.sm },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  searchInput: { flex: 1, color: colors.text, paddingVertical: spacing.sm },
  banner: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    borderColor: colors.paused,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  bannerText: { flex: 1, color: colors.text },
  sectionTitle: {
    ...typography.heading,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  footer: { marginTop: spacing.md },
});
