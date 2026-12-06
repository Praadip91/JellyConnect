import type { NavigatorScreenParams } from '@react-navigation/native';
import type { HistoryEntry } from '../domain/history';

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  SessionDetail: { sessionId: string };
  ActivityDetail: { uid: string };
  HistoryDetail: { entry: HistoryEntry };
  UserDetail: { userId: string; userName: string };
  Diagnostics: undefined;
};

export type TabParamList = {
  Home: undefined;
  Activity: undefined;
  /** userId : filtre initial (depuis une fiche utilisateur). */
  History: { userId?: string } | undefined;
  Stats: undefined;
  Settings: undefined;
};
