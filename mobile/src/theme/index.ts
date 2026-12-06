import { DarkTheme, type Theme } from '@react-navigation/native';

/** Palette sombre (inspirée Jellyfin / Tautulli). */
export const colors = {
  background: '#0E1015',
  surface: '#171A21',
  surfaceRaised: '#1F232C',
  border: '#2A2F3A',
  text: '#F2F4F8',
  textMuted: '#9AA3B2',
  textFaint: '#6B7380',
  primary: '#AA5CC3', // violet Jellyfin
  accent: '#00A4DC', // bleu Jellyfin
  playing: '#3DD68C',
  paused: '#F5B841',
  stopped: '#EF5B5B',
  completed: '#00A4DC',
  transcode: '#F08A4B',
  directStream: '#5FA8F5',
  directPlay: '#3DD68C',
  danger: '#EF5B5B',
  onPrimary: '#FFFFFF',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;
export const radius = { sm: 6, md: 10, lg: 14, pill: 999 } as const;

export const typography = {
  title: { fontSize: 22, fontWeight: '700' as const, color: colors.text },
  heading: { fontSize: 17, fontWeight: '600' as const, color: colors.text },
  body: { fontSize: 14, color: colors.text },
  caption: { fontSize: 12, color: colors.textMuted },
  stat: { fontSize: 26, fontWeight: '700' as const, color: colors.text },
};

export const navigationTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
    notification: colors.primary,
  },
};
