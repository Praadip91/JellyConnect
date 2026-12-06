import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons/static';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { EVENT_COLORS, EVENT_ICONS, isResumedStart } from '../domain/activity';
import type { JournalEvent } from '../native/monitor';
import { colors, spacing, typography } from '../theme';
import { formatClock, formatTime } from '../utils/format';
import { Badge } from './ui';

/** Chronologie d'une lecture du journal (début, pauses, reprises, fin). */
export function EventTimeline({
  events,
  open,
}: {
  events: JournalEvent[];
  open: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      {events.map((e, index) => (
        <View key={e.seq} style={styles.event}>
          <View style={styles.eventIconCol}>
            <MaterialDesignIcons
              name={EVENT_ICONS[isResumedStart(e) ? 'resume' : e.type]}
              size={18}
              color={EVENT_COLORS[e.type]}
            />
            {index < events.length - 1 || open ? (
              <View style={styles.eventLine} />
            ) : null}
          </View>
          <View style={styles.eventBody}>
            <Text style={typography.body}>
              {t(`events.${isResumedStart(e) ? 'resumedStart' : e.type}`)}
            </Text>
            <Text style={typography.caption}>
              {formatTime(new Date(e.at))}
              {e.positionMs != null ? ` · ${formatClock(e.positionMs)}` : ''}
            </Text>
          </View>
          {e.notified ? (
            <Badge
              label={t('activity.notified')}
              color={colors.accent}
              icon="bell-outline"
            />
          ) : null}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  event: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-start',
    minHeight: 44,
  },
  eventIconCol: { alignItems: 'center', width: 20 },
  eventLine: {
    flex: 1,
    width: 2,
    backgroundColor: colors.border,
    marginTop: 2,
    minHeight: 20,
  },
  eventBody: { flex: 1 },
});
