import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';
import { useMonitorStatus } from '../hooks/useMonitor';
import type { RootStackParamList } from '../navigation/types';
import { monitor } from '../native/monitor';
import { colors, spacing, typography } from '../theme';
import { formatRelative } from '../utils/format';
import { Badge, Button, Card, InfoRow, Loading } from './ui';

const CONNECTION_COLORS = {
  websocket: colors.playing,
  polling: colors.directStream,
  offline: colors.paused,
  unauthorized: colors.danger,
  stopped: colors.textMuted,
} as const;

/** État du service de surveillance natif et réglages batterie (Samsung compris). */
export function MonitorSettings() {
  const { t } = useTranslation();
  const status = useMonitorStatus();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  if (status.isLoading) {
    return (
      <Card>
        <Loading />
      </Card>
    );
  }
  const s = status.data;
  if (!s) {
    return (
      <Card>
        <Text style={typography.caption}>{t('monitor.unavailable')}</Text>
      </Card>
    );
  }
  const connection = s.running ? s.connection : 'stopped';
  const samsung = (s.manufacturer ?? '').toLowerCase() === 'samsung';

  return (
    <Card style={styles.card}>
      <InfoRow
        label={t('monitor.state')}
        value={
          <Badge
            label={t(`monitor.connection.${connection}`)}
            color={CONNECTION_COLORS[connection]}
          />
        }
      />
      {s.route ? (
        <InfoRow
          label={t('settings.route')}
          value={s.route === 'local' ? t('common.local') : t('common.external')}
        />
      ) : null}
      <InfoRow
        label={t('monitor.lastData')}
        value={s.lastDataAt ? formatRelative(new Date(s.lastDataAt)) : '—'}
      />
      <InfoRow label={t('monitor.activePlays')} value={s.activePlays} />
      <InfoRow
        label={t('monitor.battery')}
        value={
          <Badge
            label={
              s.ignoringBatteryOptimizations
                ? t('monitor.batteryOk')
                : t('monitor.batteryOn')
            }
            color={
              s.ignoringBatteryOptimizations ? colors.playing : colors.paused
            }
          />
        }
      />
      <Text style={typography.caption}>{t('monitor.batteryHint')}</Text>
      {!s.ignoringBatteryOptimizations ? (
        <Button
          label={t('monitor.batteryFix')}
          icon="battery-check-outline"
          onPress={() => {
            void monitor
              .requestIgnoreBatteryOptimizations()
              .then(() => status.refetch());
          }}
        />
      ) : null}
      {samsung ? (
        <>
          <Text style={styles.subTitle}>{t('monitor.samsungTitle')}</Text>
          <Text style={typography.caption}>{t('monitor.samsungHint')}</Text>
        </>
      ) : null}
      <Button
        label={t('monitor.openAppSettings')}
        variant="secondary"
        icon="cellphone-cog"
        onPress={() => {
          void monitor.openAppSettings();
        }}
      />
      <Button
        label={t('monitor.openDiagnostics')}
        variant="secondary"
        icon="chart-timeline-variant"
        onPress={() => navigation.navigate('Diagnostics')}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  subTitle: { ...typography.body, fontWeight: '600', marginTop: spacing.sm },
});
