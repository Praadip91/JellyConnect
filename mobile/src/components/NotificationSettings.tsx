import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons/static';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import {
  useNotificationPermission,
  useNotificationPrefs,
  useSaveNotificationPrefs,
} from '../hooks/useMonitor';
import { useUsers } from '../hooks/useServer';
import {
  monitor,
  NOTIFIABLE_EVENTS,
  type NotificationPrefs,
  type UserFilterMode,
} from '../native/monitor';
import { colors, radius, spacing, typography } from '../theme';
import { NotificationPermissionBanner } from './NotificationPermissionBanner';
import { Button, Card, Loading } from './ui';

const FILTERS: UserFilterMode[] = ['all', 'only', 'except'];
const FILTER_LABEL = {
  all: 'notifications.filterAll',
  only: 'notifications.filterOnly',
  except: 'notifications.filterExcept',
} as const;
const FILTER_HINT = {
  all: 'notifications.filterAllHint',
  only: 'notifications.filterOnlyHint',
  except: 'notifications.filterExceptHint',
} as const;

function SwitchRow({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.switchRow}>
      <Text style={[typography.body, styles.flex, disabled && styles.disabled]}>
        {label}
      </Text>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: colors.primary, false: colors.border }}
        thumbColor={colors.text}
        accessibilityLabel={label}
      />
    </View>
  );
}

/** Préférences de notification : par type d'événement et par utilisateur (conception §4.3). */
export function NotificationSettings() {
  const { t } = useTranslation();
  const prefs = useNotificationPrefs();
  const save = useSaveNotificationPrefs();
  const users = useUsers();
  const permission = useNotificationPermission();

  if (prefs.isLoading) {
    return (
      <Card>
        <Loading />
      </Card>
    );
  }
  const p = prefs.data;
  if (!p) {
    return (
      <Card>
        <Text style={typography.caption}>{t('monitor.unavailable')}</Text>
      </Card>
    );
  }

  const update = (patch: Partial<NotificationPrefs>) =>
    save.mutate({ ...p, ...patch });
  const toggleUser = (id: string) =>
    update({
      userIds: p.userIds.includes(id)
        ? p.userIds.filter(u => u !== id)
        : [...p.userIds, id],
    });
  const off = !p.enabled;

  return (
    <>
      <NotificationPermissionBanner />
      <Card style={styles.card}>
        <SwitchRow
          label={t('notifications.enabled')}
          value={p.enabled}
          onChange={v => update({ enabled: v })}
        />

        <Text style={styles.subTitle}>{t('notifications.types')}</Text>
        {NOTIFIABLE_EVENTS.map(type => (
          <SwitchRow
            key={type}
            label={t(`notifications.${type}`)}
            value={p.types[type]}
            disabled={off}
            onChange={v => update({ types: { ...p.types, [type]: v } })}
          />
        ))}

        <Text style={styles.subTitle}>{t('notifications.users')}</Text>
        <View style={styles.segment}>
          {FILTERS.map(mode => (
            <Pressable
              key={mode}
              disabled={off}
              onPress={() => update({ userFilter: mode })}
              style={[
                styles.segmentItem,
                p.userFilter === mode && styles.segmentActive,
              ]}
              accessibilityRole="button"
              accessibilityState={{
                selected: p.userFilter === mode,
                disabled: off,
              }}
            >
              <Text
                style={[
                  typography.body,
                  p.userFilter === mode && styles.segmentActiveText,
                ]}
              >
                {t(FILTER_LABEL[mode])}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={typography.caption}>{t(FILTER_HINT[p.userFilter])}</Text>

        {p.userFilter !== 'all' ? (
          users.isLoading ? (
            <Loading />
          ) : (
            (users.data ?? [])
              .filter(u => u.Id)
              .map(u => {
                const checked = p.userIds.includes(u.Id as string);
                return (
                  <Pressable
                    key={u.Id}
                    disabled={off}
                    onPress={() => toggleUser(u.Id as string)}
                    style={styles.userRow}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked, disabled: off }}
                  >
                    <MaterialDesignIcons
                      name={
                        checked ? 'checkbox-marked' : 'checkbox-blank-outline'
                      }
                      size={22}
                      color={checked ? colors.primary : colors.textMuted}
                    />
                    <Text style={typography.body}>{u.Name}</Text>
                  </Pressable>
                );
              })
          )
        ) : null}

        {permission.data !== false ? (
          <Button
            label={t('notifications.systemSettings')}
            variant="secondary"
            icon="cog-outline"
            onPress={() => {
              void monitor.openNotificationSettings();
            }}
          />
        ) : null}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  flex: { flex: 1 },
  disabled: { color: colors.textFaint },
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  subTitle: {
    ...typography.caption,
    textTransform: 'uppercase',
    marginTop: spacing.md,
  },
  segment: {
    flexDirection: 'row',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  segmentItem: { flex: 1, paddingVertical: spacing.sm, alignItems: 'center' },
  segmentActive: { backgroundColor: colors.primary },
  segmentActiveText: { color: colors.onPrimary, fontWeight: '600' },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
});
