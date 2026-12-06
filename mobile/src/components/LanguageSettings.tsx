import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';
import { setAppLanguage, syncAppLanguage } from '../i18n';
import type { LanguageChoice } from '../native/monitor';
import { spacing, typography } from '../theme';
import { Chips } from './Chips';
import { Card } from './ui';

/** Langue de l'application : langue du téléphone, français ou anglais (notifications comprises). */
export function LanguageSettings() {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<LanguageChoice>('');

  useEffect(() => {
    void syncAppLanguage()
      .then(info => setChoice(info?.languageChoice ?? ''))
      .catch(() => undefined);
  }, []);

  const onChange = (next: LanguageChoice) => {
    setChoice(next);
    void setAppLanguage(next).catch(() => undefined);
  };

  return (
    <Card style={styles.card}>
      <Text style={[typography.body, styles.label]}>
        {t('settings.language')}
      </Text>
      <Chips<LanguageChoice>
        value={choice}
        onChange={onChange}
        options={[
          { value: '', label: t('settings.languageSystem') },
          // Chaque langue est écrite dans sa propre langue.
          { value: 'fr', label: 'Français' },
          { value: 'en', label: 'English' },
        ]}
      />
      <Text style={typography.caption}>{t('settings.languageHint')}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  label: { fontWeight: '600' },
});
