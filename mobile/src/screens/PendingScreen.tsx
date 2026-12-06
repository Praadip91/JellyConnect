import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { EmptyState, type IconName } from '../components/ui';
import { colors } from '../theme';

/** Écran d'une fonctionnalité pas encore développée : message explicite, aucune donnée fictive. */
export function PendingScreen({
  icon,
  messageKey,
  phase,
}: {
  icon: IconName;
  messageKey: string;
  phase: number;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.root}>
      <EmptyState
        icon={icon}
        title={t('pending.phase', { n: phase })}
        message={t(messageKey)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
});
