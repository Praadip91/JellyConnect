import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons/static';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';
import {
  APP_DISPLAY_NAME,
  HomeHeaderTitle,
  ProfileButton,
} from '../components/HomeHeader';
import type { IconName } from '../components/ui';
import { parseActivityLink } from '../domain/activity';
import { useAppActive } from '../hooks/useAppActive';
import { syncAppLanguage } from '../i18n';
import { useJournalSubscription } from '../hooks/useMonitor';
import { monitor } from '../native/monitor';
import { ActivityDetailScreen } from '../screens/ActivityDetailScreen';
import { ActivityScreen } from '../screens/ActivityScreen';
import { DashboardScreen } from '../screens/DashboardScreen';
import { DiagnosticsScreen } from '../screens/DiagnosticsScreen';
import { HistoryDetailScreen } from '../screens/HistoryDetailScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { SessionDetailScreen } from '../screens/SessionDetailScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { SetupScreen } from '../screens/SetupScreen';
import { StatsScreen } from '../screens/StatsScreen';
import { UserDetailScreen } from '../screens/UserDetailScreen';
import { useAuthStore } from '../stores/authStore';
import { colors, spacing } from '../theme';
import { navigationRef } from './navigationRef';
import type { RootStackParamList, TabParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

const TAB_ICONS: Record<keyof TabParamList, IconName> = {
  Home: 'view-dashboard-outline',
  Activity: 'pulse',
  History: 'history',
  Stats: 'chart-bar',
  Settings: 'cog-outline',
};

function tabIcon(name: keyof TabParamList) {
  return ({ color, size }: { color: string; size: number }) => (
    <MaterialDesignIcons name={TAB_ICONS[name]} color={color} size={size} />
  );
}
const tabIcons = {
  Home: tabIcon('Home'),
  Activity: tabIcon('Activity'),
  History: tabIcon('History'),
  Stats: tabIcon('Stats'),
  Settings: tabIcon('Settings'),
};

const homeHeaderTitle = () => <HomeHeaderTitle />;
const profileButton = () => <ProfileButton />;

function Tabs() {
  const { t } = useTranslation();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        tabBarIcon: tabIcons[route.name],
      })}
    >
      <Tab.Screen
        name="Home"
        component={DashboardScreen}
        options={{
          title: APP_DISPLAY_NAME,
          tabBarLabel: t('tabs.home'),
          headerTitle: homeHeaderTitle,
          headerRight: profileButton,
          headerRightContainerStyle: styles.headerRightFlush,
        }}
      />
      <Tab.Screen
        name="Activity"
        component={ActivityScreen}
        options={{
          title: t('activity.title'),
          tabBarLabel: t('tabs.activity'),
        }}
      />
      <Tab.Screen
        name="History"
        component={HistoryScreen}
        options={{ title: t('history.title'), tabBarLabel: t('tabs.history') }}
      />
      <Tab.Screen
        name="Stats"
        component={StatsScreen}
        options={{ title: t('stats.title'), tabBarLabel: t('tabs.stats') }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{
          title: t('settings.title'),
          tabBarLabel: t('tabs.settings'),
        }}
      />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const { t } = useTranslation();
  const status = useAuthStore(s => s.status);
  const bootstrap = useAuthStore(s => s.bootstrap);
  const refreshRoute = useAuthStore(s => s.refreshRoute);
  const active = useAppActive();

  const [pendingUid, setPendingUid] = useState<string | null>(null);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Le service natif rafraîchit le journal ; il interroge plus souvent quand l'interface est visible.
  useJournalSubscription();
  useEffect(() => {
    monitor.setUiVisible(active && status === 'signedIn');
  }, [active, status]);

  // Appui sur une notification : jellyconnect://activity/<uid> (lancement à froid ou application déjà ouverte).
  useEffect(() => {
    void Linking.getInitialURL().then(url => {
      const uid = parseActivityLink(url);
      if (uid) {
        setPendingUid(uid);
      }
    });
    const sub = Linking.addEventListener('url', ({ url }) => {
      const uid = parseActivityLink(url);
      if (uid) {
        setPendingUid(uid);
      }
    });
    return () => sub.remove();
  }, []);

  // Navigation différée jusqu'à ce que l'utilisateur soit connecté et le navigateur prêt.
  useEffect(() => {
    if (!pendingUid || status !== 'signedIn') {
      return;
    }
    const go = () => {
      if (navigationRef.isReady()) {
        navigationRef.navigate('ActivityDetail', { uid: pendingUid });
        setPendingUid(null);
        return true;
      }
      return false;
    };
    if (!go()) {
      const timer = setInterval(() => {
        if (go()) {
          clearInterval(timer);
        }
      }, 100);
      return () => clearInterval(timer);
    }
  }, [pendingUid, status]);

  // Au retour au premier plan : le téléphone a pu changer de réseau (Wi-Fi ↔ 4G).
  useEffect(() => {
    if (active) {
      void refreshRoute();
      // La langue a pu changer dans les réglages Android pendant ce temps.
      void syncAppLanguage().catch(() => undefined);
    }
  }, [active, refreshRoute]);

  if (status === 'loading') {
    return (
      <View style={styles.splash}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerShadowVisible: false,
      }}
    >
      {status === 'signedIn' ? (
        <>
          <Stack.Screen
            name="Tabs"
            component={Tabs}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="SessionDetail"
            component={SessionDetailScreen}
            options={{ title: t('session.title') }}
          />
          <Stack.Screen
            name="ActivityDetail"
            component={ActivityDetailScreen}
            options={{ title: t('activity.detailTitle') }}
          />
          <Stack.Screen
            name="HistoryDetail"
            component={HistoryDetailScreen}
            options={{ title: t('history.detailTitle') }}
          />
          <Stack.Screen
            name="UserDetail"
            component={UserDetailScreen}
            options={({ route }) => ({
              title: route.params.userName || t('user.title'),
            })}
          />
          <Stack.Screen
            name="Diagnostics"
            component={DiagnosticsScreen}
            options={{ title: t('diagnostics.title') }}
          />
        </>
      ) : (
        <Stack.Screen
          name="Tabs"
          component={SetupScreen}
          options={{ headerShown: false }}
        />
      )}
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  // Photo du profil alignée sur le bord droit des cartes de l'accueil (marge du contenu).
  headerRightFlush: { paddingRight: spacing.lg },
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
});
