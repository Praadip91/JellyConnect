import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { useNotificationPermission } from '../hooks/useMonitor';
import {
  monitor,
  monitorAvailable,
  requestNotificationPermission,
  type PermissionResult,
} from '../native/monitor';
import { colors, spacing, typography } from '../theme';
import { Button, Card } from './ui';

/**
 * Android 13+ : explication puis demande de la permission POST_NOTIFICATIONS ;
 * bandeau persistant si elle est refusée (conception §4.3).
 */
export function NotificationPermissionBanner() {
  const { t } = useTranslation();
  const permission = useNotificationPermission();
  const [result, setResult] = useState<PermissionResult | null>(null);

  if (!monitorAvailable || permission.data !== false) {
    return null;
  }

  const ask = async () => {
    const r = await requestNotificationPermission();
    setResult(r);
    void permission.refetch();
  };

  return (
    <Card style={styles.card}>
      <Text style={typography.heading}>
        {t('notifications.permissionTitle')}
      </Text>
      <Text style={typography.caption}>
        {t('notifications.permissionMessage')}
      </Text>
      {result === 'denied' ? (
        <Text style={styles.warn}>{t('notifications.permissionDenied')}</Text>
      ) : null}
      {result === 'blocked' ? (
        <Text style={styles.warn}>{t('notifications.permissionBlocked')}</Text>
      ) : null}
      <View style={styles.actions}>
        {result === 'blocked' ? (
          <Button
            label={t('notifications.openSettings')}
            icon="cog-outline"
            onPress={() => {
              void monitor.openNotificationSettings();
            }}
          />
        ) : (
          <Button
            label={t('notifications.permissionAllow')}
            icon="bell-ring-outline"
            onPress={() => {
              void ask();
            }}
          />
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    borderColor: colors.paused,
    marginBottom: spacing.lg,
  },
  warn: { color: colors.paused, fontSize: 13 },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
