import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import {
  entrySubtitle,
  entryTitle,
  HISTORY_STATUS_COLORS,
  type HistoryEntry,
} from '../domain/history';
import { colors, spacing, typography } from '../theme';
import { formatDurationHuman, formatTime } from '../utils/format';
import { Poster } from './media';
import { Badge, Card, ProgressBar } from './ui';

/** Une lecture de l'historique : affiche, utilisateur, % lu (exact ou estimé), état. */
export function HistoryRow({
  entry,
  onPress,
  showUser = true,
}: {
  entry: HistoryEntry;
  onPress: () => void;
  showUser?: boolean;
}) {
  const { t } = useTranslation();
  const color = HISTORY_STATUS_COLORS[entry.status];
  const subtitle = entrySubtitle(entry);
  const estimated = entry.percentSource === 'estimated';
  const sessionCount = entry.sessions?.length ?? 1;
  const meta = [
    formatTime(new Date(entry.startedAt)),
    sessionCount > 1 ? t('history.sessionCount', { n: sessionCount }) : null,
    entry.watchedSec != null && entry.watchedSec > 0
      ? t('history.watched', {
          time: formatDurationHuman(entry.watchedSec * 1000),
        })
      : null,
    entry.client,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Card onPress={onPress} style={styles.card}>
      <Poster itemId={entry.posterItemId} tag={entry.posterTag} width={48} />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={[typography.body, styles.title]} numberOfLines={1}>
            {entryTitle(entry)}
          </Text>
          <Badge label={t(`history.status.${entry.status}`)} color={color} />
        </View>
        {subtitle ? (
          <Text style={typography.caption} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        {showUser ? (
          <Text style={typography.caption} numberOfLines={1}>
            {[entry.userName, entry.deviceName].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
        <View style={styles.progressRow}>
          <View style={styles.progress}>
            <ProgressBar
              value={entry.percent}
              color={estimated ? colors.textMuted : color}
            />
          </View>
          <Text style={[typography.caption, styles.pct]}>
            {entry.percent != null ? `${entry.percent} %` : '—'}
          </Text>
          {estimated ? (
            <Text style={styles.estimated}>{t('history.estimated')}</Text>
          ) : null}
        </View>
        <Text style={styles.times} numberOfLines={1}>
          {meta}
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
  estimated: {
    fontSize: 10,
    color: colors.paused,
    borderWidth: 1,
    borderColor: colors.paused,
    borderRadius: 4,
    paddingHorizontal: 4,
  },
  times: { fontSize: 11, color: colors.textFaint },
});
