import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { JellyfinClient, JellyfinError } from '../api/jellyfin/client';
import { normalizeServerUrl } from '../api/jellyfin/url';
import { Button, Card, TextField } from '../components/ui';
import { APP_VERSION, CLIENT_NAME, deviceDisplayName } from '../config';
import { SignInError, useAuthStore } from '../stores/authStore';
import { colors, spacing, typography } from '../theme';

type TestLine = { ok: boolean; text: string };

export function SetupScreen() {
  const { t } = useTranslation();
  const config = useAuthStore(s => s.config);
  const reason = useAuthStore(s => s.signedOutReason);
  const deviceId = useAuthStore(s => s.deviceId);
  const signIn = useAuthStore(s => s.signIn);

  const [displayName, setDisplayName] = useState(config?.displayName ?? '');
  const [externalUrl, setExternalUrl] = useState(config?.externalUrl ?? '');
  const [localUrl, setLocalUrl] = useState(config?.localUrl ?? '');
  const [username, setUsername] = useState(config?.username ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'test' | 'connect' | null>(null);
  const [error, setError] = useState<string | null>(
    reason ? t(`setup.${reason}`) : null,
  );
  const [testResult, setTestResult] = useState<TestLine[]>([]);

  const errorText = (e: unknown) =>
    t(`errors.${e instanceof SignInError ? e.code : 'unknown'}`);

  const runTest = async () => {
    setBusy('test');
    setError(null);
    setTestResult([]);
    const lines: TestLine[] = [];
    try {
      const ext = normalizeServerUrl(externalUrl);
      if (!ext.ok) {
        throw new SignInError(
          ext.reason === 'empty'
            ? 'urlEmpty'
            : ext.reason === 'insecure'
            ? 'urlInsecure'
            : 'urlInvalid',
        );
      }
      const client = new JellyfinClient({
        baseUrl: ext.url,
        identity: {
          client: CLIENT_NAME,
          device: deviceDisplayName(),
          deviceId: deviceId ?? 'setup',
          version: APP_VERSION,
        },
      });
      try {
        const info = await client.getPublicSystemInfo();
        if (!info.Id || !info.Version) {
          throw new SignInError('notJellyfin');
        }
        lines.push({
          ok: true,
          text: `${ext.url}\n${t('setup.testOk', {
            name: info.ServerName ?? '—',
            version: info.Version,
          })}`,
        });
      } catch (e) {
        if (e instanceof JellyfinError) {
          throw new SignInError(
            e.kind === 'timeout'
              ? 'timeout'
              : e.kind === 'network'
              ? 'network'
              : 'notJellyfin',
          );
        }
        throw e;
      }
      if (localUrl.trim()) {
        const loc = normalizeServerUrl(localUrl);
        if (!loc.ok) {
          throw new SignInError('localUrlInvalid');
        }
        try {
          const info = await client
            .withBaseUrl(loc.url, 4000)
            .getPublicSystemInfo();
          lines.push({
            ok: true,
            text: `${loc.url}\n${t('setup.testLocalOk', {
              version: info.Version ?? '—',
            })}`,
          });
        } catch {
          lines.push({
            ok: false,
            text: `${loc.url}\n${t('setup.testLocalUnreachable')}`,
          });
        }
      }
      setTestResult(lines);
    } catch (e) {
      setTestResult(lines);
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const connect = async () => {
    setBusy('connect');
    setError(null);
    try {
      await signIn({ displayName, externalUrl, localUrl, username, password });
      setPassword('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.safe} behavior="height">
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={typography.title}>{t('setup.title')}</Text>
          <Text style={typography.caption}>{t('setup.intro')}</Text>

          <Card style={styles.form}>
            <TextField
              label={t('setup.displayName')}
              placeholder={t('setup.displayNamePlaceholder')}
              value={displayName}
              onChangeText={setDisplayName}
            />
            <TextField
              label={t('setup.externalUrl')}
              placeholder={t('setup.externalUrlPlaceholder')}
              value={externalUrl}
              onChangeText={setExternalUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <TextField
              label={t('setup.localUrl')}
              placeholder={t('setup.localUrlPlaceholder')}
              hint={t('setup.localUrlHint')}
              value={localUrl}
              onChangeText={setLocalUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <TextField
              label={t('setup.username')}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
            />
            <TextField
              label={t('setup.password')}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="password"
            />
          </Card>

          {testResult.map(line => (
            <Text
              key={line.text}
              style={[
                styles.result,
                { color: line.ok ? colors.playing : colors.paused },
              ]}
            >
              {line.ok ? '✓ ' : '! '}
              {line.text}
            </Text>
          ))}
          {error ? (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}

          <View style={styles.actions}>
            <Button
              label={busy === 'test' ? t('setup.testing') : t('setup.test')}
              variant="secondary"
              icon="lan-connect"
              loading={busy === 'test'}
              disabled={busy !== null}
              onPress={runTest}
            />
            <Button
              label={
                busy === 'connect' ? t('setup.connecting') : t('setup.connect')
              }
              icon="login"
              loading={busy === 'connect'}
              disabled={busy !== null}
              onPress={connect}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  form: { gap: spacing.md },
  result: { fontSize: 13 },
  error: { color: colors.danger, fontSize: 14 },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
});
