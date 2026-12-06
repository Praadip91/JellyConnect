import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { PeriodPicker, usePeriodState } from '../components/PeriodPicker';
import { StatsContent } from '../components/StatsContent';
import { colors, spacing } from '../theme';

/** Statistiques du serveur (Playback Reporting), conception §6. */
export function StatsScreen() {
  const [period, setPeriod] = usePeriodState('30d');
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries({ queryKey: ['stats'] });
      await queryClient.invalidateQueries({ queryKey: ['prFirst'] });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            void refresh();
          }}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
    >
      <PeriodPicker value={period} onChange={setPeriod} />
      <StatsContent period={period.period} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: {
    padding: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
  },
});
