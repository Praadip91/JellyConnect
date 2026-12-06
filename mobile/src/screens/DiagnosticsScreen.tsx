import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  InfoRow,
  Loading,
  SectionTitle,
} from '../components/ui';
import {
  channelAlert,
  formatBytes,
  logSeverity,
  summarizeDiagnostics,
} from '../domain/diagnostics';
import { useMonitorDiagnostics } from '../hooks/useMonitor';
import {
  monitor,
  type NotificationChannelState,
  type ServiceLogEntry,
} from '../native/monitor';
import { colors, spacing, typography } from '../theme';
import { formatDateTime, formatDurationHuman } from '../utils/format';

const ALERT_COLORS = {
  banner: colors.playing,
  sound: colors.paused,
  silent: colors.danger,
  off: colors.danger,
} as const;

const SEVERITY_COLORS = {
  ok: colors.playing,
  warning: colors.paused,
  error: colors.danger,
  info: colors.textMuted,
} as const;

/** Diagnostic du service : compteurs réels depuis son démarrage et journal des incidents. */
export function DiagnosticsScreen() {
  const { t } = useTranslation();
  const query = useMonitorDiagnostics();

  if (query.isLoading) {
    return (
      <View style={styles.root}>
        <Loading />
      </View>
    );
  }
  const d = query.data?.diagnostics;
  if (!d) {
    return (
      <View style={styles.root}>
        <EmptyState
          icon="information-outline"
          title={t('diagnostics.unavailable')}
        />
      </View>
    );
  }
  const sum = summarizeDiagnostics(d);
  const rate = (value: number | null, format: (v: number) => string) =>
    value == null
      ? ''
      : ` · ${t('diagnostics.perHour', { value: format(value) })}`;
  const count = (v: number) => String(Math.round(v));
  const reasonKey = `diagnostics.reasons.${d.startReason}`;
  const log = query.data?.log ?? [];
  const notif = query.data?.notifications ?? null;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={query.isRefetching}
          onRefresh={() => {
            void query.refetch();
          }}
          tintColor={colors.primary}
        />
      }
    >
      <SectionTitle>{t('diagnostics.service')}</SectionTitle>
      <Card style={styles.card}>
        <InfoRow
          label={t('monitor.state')}
          value={
            <Badge
              label={
                d.running ? t('diagnostics.running') : t('diagnostics.stopped')
              }
              color={d.running ? colors.playing : colors.textMuted}
            />
          }
        />
        <InfoRow
          label={t('diagnostics.since')}
          value={d.startedAt > 0 ? formatDateTime(new Date(d.startedAt)) : '—'}
        />
        <InfoRow
          label={t('diagnostics.uptime')}
          value={formatDurationHuman(d.elapsedMs)}
        />
        <InfoRow
          label={t('diagnostics.reason')}
          value={t(reasonKey, { defaultValue: d.startReason })}
        />
      </Card>

      <SectionTitle>{t('diagnostics.consumption')}</SectionTitle>
      <Card style={styles.card}>
        <InfoRow
          label={t('diagnostics.cpu')}
          value={`${formatDurationHuman(d.cpuMs)}${
            sum.cpuShare
              ? ` · ${t('diagnostics.cpuAverage', { value: sum.cpuShare })}`
              : ''
          }`}
        />
        <InfoRow
          label={t('diagnostics.wakeLock')}
          value={
            d.wakeLockHeld
              ? t('diagnostics.wakeLockHeld', {
                  value: formatDurationHuman(d.wakeLockMs),
                })
              : `${formatDurationHuman(d.wakeLockMs)}${
                  sum.wakeLockShare ? ` · ${sum.wakeLockShare}` : ''
                }`
          }
        />
        <InfoRow
          label={t('diagnostics.received')}
          value={`${formatBytes(d.rxBytes)}${rate(sum.rxPerHour, formatBytes)}`}
        />
        <InfoRow
          label={t('diagnostics.sent')}
          value={`${formatBytes(d.txBytes)}${rate(sum.txPerHour, formatBytes)}`}
        />
        <Text style={typography.caption}>
          {t('diagnostics.consumptionHint')}
        </Text>
      </Card>

      <SectionTitle>{t('diagnostics.network')}</SectionTitle>
      <Card style={styles.card}>
        <InfoRow
          label={t('diagnostics.socketMessages')}
          value={`${d.socketMessages}${rate(sum.socketMessagesPerHour, count)}`}
        />
        <InfoRow
          label={t('diagnostics.socketBytes')}
          value={formatBytes(d.socketBytes)}
        />
        <InfoRow label={t('diagnostics.httpRequests')} value={d.httpRequests} />
        <InfoRow label={t('diagnostics.httpFailures')} value={d.httpFailures} />
        <InfoRow
          label={t('diagnostics.socketConnects')}
          value={d.socketConnects}
        />
        <InfoRow label={t('diagnostics.socketLosses')} value={d.socketLosses} />
        <InfoRow
          label={t('diagnostics.networkChanges')}
          value={d.networkChanges}
        />
      </Card>

      <SectionTitle>{t('diagnostics.activity')}</SectionTitle>
      <Card style={styles.card}>
        <InfoRow label={t('diagnostics.events')} value={d.eventsRecorded} />
        <InfoRow
          label={t('diagnostics.notifications')}
          value={d.notificationsPosted}
        />
      </Card>

      {notif ? (
        <>
          <SectionTitle>{t('diagnostics.notif.title')}</SectionTitle>
          <Card style={styles.card}>
            <InfoRow
              label={t('diagnostics.notif.enabled')}
              value={
                <Badge
                  label={notif.enabled ? t('history.yes') : t('history.no')}
                  color={notif.enabled ? colors.playing : colors.danger}
                />
              }
            />
            {notif.channels.map(c => (
              <ChannelRow key={c.id} channel={c} />
            ))}
            <Text style={typography.caption}>
              {t('diagnostics.notif.help')}
            </Text>
            <InfoRow
              label={t('diagnostics.notif.overlay')}
              value={notif.overlay ? t('history.yes') : t('history.no')}
            />
            <Text style={typography.caption}>
              {t('diagnostics.notif.overlayHelp')}
            </Text>
          </Card>
        </>
      ) : null}

      <SectionTitle>{t('diagnostics.log')}</SectionTitle>
      <Card style={styles.card}>
        {log.length === 0 ? (
          <Text style={typography.caption}>{t('diagnostics.logEmpty')}</Text>
        ) : (
          log.map((entry, index) => (
            <LogRow key={`${entry.at}-${index}`} entry={entry} />
          ))
        )}
      </Card>
      <Button
        label={t('common.refresh')}
        variant="secondary"
        icon="refresh"
        onPress={() => {
          void query.refetch();
        }}
      />
    </ScrollView>
  );
}

/** Un canal de lecture : son comportement réel ; appui → réglages Android de ce canal. */
function ChannelRow({ channel }: { channel: NotificationChannelState }) {
  const { t } = useTranslation();
  const alert = channelAlert(channel.importance);
  return (
    <Pressable
      onPress={() => {
        void monitor.openChannelSettings(channel.id);
      }}
      style={({ pressed }) => [styles.channelRow, pressed && styles.pressed]}
    >
      <Text style={[typography.body, styles.channelName]} numberOfLines={1}>
        {channel.name}
      </Text>
      <Badge
        label={t(`diagnostics.notif.alert.${alert}`)}
        color={ALERT_COLORS[alert]}
      />
    </Pressable>
  );
}

function LogRow({ entry }: { entry: ServiceLogEntry }) {
  const { t } = useTranslation();
  const color = SEVERITY_COLORS[logSeverity(entry)];
  const label = t(`diagnostics.logTypes.${entry.type}`, {
    defaultValue: entry.type,
  });
  const detail = detailLabel(entry, t);
  return (
    <View style={styles.logRow}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <View style={styles.logText}>
        <Text style={typography.body}>
          {label}
          {detail ? (
            <Text style={typography.caption}>{` · ${detail}`}</Text>
          ) : null}
        </Text>
        <Text style={typography.caption}>
          {formatDateTime(new Date(entry.at))}
        </Text>
      </View>
    </View>
  );
}

function detailLabel(entry: ServiceLogEntry, t: TFunction): string | null {
  if (!entry.detail) {
    return null;
  }
  if (entry.type === 'service_start') {
    return t(`diagnostics.reasons.${entry.detail}`, {
      defaultValue: entry.detail,
    });
  }
  if (entry.detail === 'local') {
    return t('common.local');
  }
  if (entry.detail === 'external') {
    return t('common.external');
  }
  return entry.detail;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.xl },
  card: { gap: spacing.sm },
  channelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  channelName: { flex: 1 },
  pressed: { opacity: 0.6 },
  logRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  logText: { flex: 1 },
});
