import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PlaybackRow } from '../components/PlaybackRow';
import { Button, EmptyState, Loading } from '../components/ui';
import { groupByDay, isOpen } from '../domain/activity';
import { useJournal } from '../hooks/useMonitor';
import { useNow } from '../hooks/useNow';
import { monitorAvailable, type JournalPlayback } from '../native/monitor';
import type { RootStackParamList } from '../navigation/types';
import { colors, spacing, typography } from '../theme';
import { formatDayLabel } from '../utils/format';

interface Section {
  key: string;
  title: string;
  data: JournalPlayback[];
}

/** Journal local des lectures enregistré par le service natif. */
export function ActivityScreen() {
  const { t } = useTranslation();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const journal = useJournal();
  const now = useNow(15_000);

  const sections = useMemo<Section[]>(() => {
    const all = journal.data?.pages.flat() ?? [];
    const open = all.filter(p => isOpen(p.status));
    const closed = all.filter(p => !isOpen(p.status));
    const result: Section[] = [];
    if (open.length > 0) {
      result.push({ key: 'open', title: t('activity.inProgress'), data: open });
    }
    for (const day of groupByDay(closed)) {
      result.push({
        key: day.key,
        title: formatDayLabel(day.timestamp, {
          today: t('activity.today'),
          yesterday: t('activity.yesterday'),
        }),
        data: day.data,
      });
    }
    return result;
  }, [journal.data, t]);

  if (!monitorAvailable) {
    return (
      <View style={styles.root}>
        <EmptyState
          icon="pulse"
          title={t('activity.title')}
          message={t('activity.unavailable')}
        />
      </View>
    );
  }

  if (journal.isLoading) {
    return (
      <View style={styles.root}>
        <Loading />
      </View>
    );
  }

  return (
    <SectionList
      style={styles.root}
      contentContainerStyle={styles.content}
      sections={sections}
      keyExtractor={item => item.uid}
      stickySectionHeadersEnabled={false}
      renderSectionHeader={({ section }) => (
        <Text style={styles.sectionTitle}>{section.title}</Text>
      )}
      renderItem={({ item }) => (
        <PlaybackRow
          playback={item}
          now={now}
          onPress={() =>
            navigation.navigate('ActivityDetail', { uid: item.uid })
          }
        />
      )}
      refreshControl={
        <RefreshControl
          refreshing={journal.isRefetching && !journal.isFetchingNextPage}
          onRefresh={() => {
            void journal.refetch();
          }}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
      ListEmptyComponent={
        <EmptyState
          icon="pulse"
          title={t('activity.empty')}
          message={t('activity.emptyHint')}
        />
      }
      ListFooterComponent={
        journal.hasNextPage ? (
          <View style={styles.footer}>
            <Button
              label={t('activity.loadMore')}
              variant="secondary"
              loading={journal.isFetchingNextPage}
              onPress={() => {
                void journal.fetchNextPage();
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
    paddingTop: 0,
    paddingBottom: spacing.xxl,
    flexGrow: 1,
  },
  sectionTitle: {
    ...typography.heading,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  footer: { marginTop: spacing.md },
});
