import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';
import { LanguageSettings } from '../components/LanguageSettings';
import { MonitorSettings } from '../components/MonitorSettings';
import { NotificationSettings } from '../components/NotificationSettings';
import {
  Badge,
  Button,
  Card,
  InfoRow,
  Loading,
  SectionTitle,
} from '../components/ui';
import { isPrivateUrl } from '../api/jellyfin/url';
import { APP_VERSION } from '../config';
import { detectPlugins } from '../domain/plugins';
import { usePlugins, useSystemInfo } from '../hooks/useServer';
import { useAuthStore } from '../stores/authStore';
import { colors, spacing, typography } from '../theme';

export function SettingsScreen() {
  const { t } = useTranslation();
  const config = useAuthStore(s => s.config);
  // Sans adresse externe saisie, l'adresse principale est l'adresse locale.
  const primaryIsLocal =
    !!config && !config.localUrl && isPrivateUrl(config.externalUrl);
  const user = useAuthStore(s => s.user);
  const route = useAuthStore(s => s.route);
  const signOut = useAuthStore(s => s.signOut);
  const queryClient = useQueryClient();
  const info = useSystemInfo();
  const plugins = usePlugins();
  const detection = detectPlugins(plugins.data);

  const confirmSignOut = () => {
    Alert.alert(
      t('settings.signOutConfirmTitle'),
      t('settings.signOutConfirm'),
      [
        { text: t('settings.cancel'), style: 'cancel' },
        {
          text: t('settings.signOut'),
          style: 'destructive',
          onPress: () => {
            void signOut().then(() => queryClient.clear());
          },
        },
      ],
    );
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <SectionTitle>{t('settings.server')}</SectionTitle>
      <Card>
        <InfoRow
          label={t('settings.name')}
          value={config?.displayName ?? '—'}
        />
        <InfoRow
          label={t('settings.version')}
          value={info.data?.Version ?? (info.isLoading ? '…' : '—')}
        />
        {info.data?.OperatingSystemDisplayName ? (
          <InfoRow
            label={t('settings.os')}
            value={info.data.OperatingSystemDisplayName}
          />
        ) : null}
        <InfoRow
          label={t('settings.externalUrl')}
          value={
            !config
              ? '—'
              : primaryIsLocal
              ? t('settings.none')
              : config.externalUrl
          }
        />
        <InfoRow
          label={t('settings.localUrl')}
          value={
            config?.localUrl ??
            (primaryIsLocal ? config?.externalUrl : null) ??
            t('settings.none')
          }
        />
        <InfoRow
          label={t('settings.route')}
          value={route === 'local' ? t('common.local') : t('common.external')}
        />
      </Card>

      <SectionTitle>{t('settings.plugins')}</SectionTitle>
      <Card>
        {plugins.isLoading ? (
          <Loading />
        ) : plugins.error ? (
          <Text style={styles.error}>{t('errors.loadFailed')}</Text>
        ) : (
          <>
            {detection.known.map(d => (
              <InfoRow
                key={d.plugin.key}
                label={`${d.plugin.label}\n${
                  d.plugin.required
                    ? t('settings.pluginRequired')
                    : t('settings.pluginOptional')
                }`}
                value={
                  d.installed ? (
                    <Badge
                      label={
                        d.active
                          ? `${t('settings.pluginActive')} · ${
                              d.installed.Version ?? ''
                            }`
                          : t('settings.pluginInactive', {
                              status: d.installed.Status ?? '?',
                            })
                      }
                      color={d.active ? colors.playing : colors.paused}
                    />
                  ) : (
                    <Badge
                      label={t('settings.pluginMissing')}
                      color={
                        d.plugin.required ? colors.danger : colors.textMuted
                      }
                    />
                  )
                }
              />
            ))}
            <Text style={typography.caption}>
              {t('settings.otherPlugins', { count: detection.others.length })}
            </Text>
          </>
        )}
      </Card>

      <SectionTitle>{t('settings.notifications')}</SectionTitle>
      <NotificationSettings />

      <SectionTitle>{t('monitor.title')}</SectionTitle>
      <MonitorSettings />

      <SectionTitle>{t('settings.account')}</SectionTitle>
      <Card style={styles.account}>
        <InfoRow
          label={t('setup.username')}
          value={user?.Name ?? config?.username ?? '—'}
        />
        <Button
          label={t('settings.signOut')}
          variant="danger"
          icon="logout"
          onPress={confirmSignOut}
        />
      </Card>

      <SectionTitle>{t('settings.app')}</SectionTitle>
      <LanguageSettings />
      <Card style={styles.version}>
        <InfoRow label={t('settings.appVersion')} value={APP_VERSION} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: 0, paddingBottom: spacing.xxl },
  account: { gap: spacing.md },
  version: { marginTop: spacing.md },
  error: { color: colors.danger },
});
