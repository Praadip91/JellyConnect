import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TabParamList } from '../navigation/types';
import { useAuthStore } from '../stores/authStore';
import { colors } from '../theme';
import { AppLogo } from './AppLogo';
import { Avatar } from './media';

export const APP_DISPLAY_NAME = 'JellyConnect';

/** Titre de l'accueil : icône de l'application suivie de son nom. */
export function HomeHeaderTitle() {
  return (
    <View style={styles.title} accessibilityRole="header">
      <AppLogo size={38} />
      <Text style={styles.titleText} numberOfLines={1}>
        {APP_DISPLAY_NAME}
      </Text>
    </View>
  );
}

/** Photo du profil connecté (ronde) ; un appui ouvre les paramètres. */
export function ProfileButton() {
  const { t } = useTranslation();
  const navigation = useNavigation<BottomTabNavigationProp<TabParamList>>();
  const user = useAuthStore(s => s.user);
  const name = user?.Name ?? '';
  return (
    <Pressable
      onPress={() => navigation.navigate('Settings')}
      accessibilityRole="button"
      accessibilityLabel={t('home.profileA11y', { name })}
      hitSlop={8}
      style={({ pressed }) => [styles.profile, pressed && styles.pressed]}
    >
      <Avatar
        userId={user?.Id ?? null}
        tag={user?.PrimaryImageTag ?? null}
        name={name}
        size={36}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titleText: {
    color: colors.text,
    fontSize: 23,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  profile: { borderRadius: 18 },
  pressed: { opacity: 0.6 },
});
