import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import {
  customPeriod,
  formatFrenchDate,
  PERIOD_PRESETS,
  presetPeriod,
  type Period,
  type PeriodPreset,
} from '../domain/stats';
import { colors, spacing, typography } from '../theme';
import { Chips } from './Chips';
import { Button, TextField } from './ui';

export type PeriodChoice = PeriodPreset | 'custom';

export interface PeriodState {
  choice: PeriodChoice;
  period: Period;
}

export function usePeriodState(initial: PeriodPreset = '30d') {
  return useState<PeriodState>(() => ({
    choice: initial,
    period: presetPeriod(initial),
  }));
}

/** Choix de période : 7 j, 30 j, 90 j, 12 mois ou dates saisies (JJ/MM/AAAA). */
export function PeriodPicker({
  value,
  onChange,
}: {
  value: PeriodState;
  onChange: (value: PeriodState) => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(value.choice === 'custom');
  const [fromText, setFromText] = useState(formatFrenchDate(value.period.from));
  const [toText, setToText] = useState(formatFrenchDate(value.period.to - 1));
  const [error, setError] = useState<string | null>(null);

  const select = (choice: PeriodChoice) => {
    if (choice === 'custom') {
      setEditing(true);
      return;
    }
    setEditing(false);
    setError(null);
    onChange({ choice, period: presetPeriod(choice) });
  };

  const apply = () => {
    const result = customPeriod(fromText, toText);
    if (typeof result === 'string') {
      setError(t(`periods.errors.${result}`));
      return;
    }
    setError(null);
    onChange({ choice: 'custom', period: result });
  };

  return (
    <View style={styles.root}>
      <Chips<PeriodChoice>
        options={[
          ...PERIOD_PRESETS.map(p => ({ value: p, label: t(`periods.${p}`) })),
          { value: 'custom', label: t('periods.custom') },
        ]}
        value={editing ? 'custom' : value.choice}
        onChange={select}
      />
      {editing ? (
        <View style={styles.custom}>
          <View style={styles.fields}>
            <View style={styles.field}>
              <TextField
                label={t('periods.from')}
                value={fromText}
                onChangeText={setFromText}
                keyboardType="numbers-and-punctuation"
                placeholder="01/12/2026"
                maxLength={10}
              />
            </View>
            <View style={styles.field}>
              <TextField
                label={t('periods.to')}
                value={toText}
                onChangeText={setToText}
                keyboardType="numbers-and-punctuation"
                placeholder="31/12/2026"
                maxLength={10}
              />
            </View>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button
            label={t('periods.apply')}
            variant="secondary"
            icon="calendar-check"
            onPress={apply}
          />
        </View>
      ) : null}
      <Text style={typography.caption}>
        {t('periods.range', {
          from: formatFrenchDate(value.period.from),
          to: formatFrenchDate(value.period.to - 1),
        })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs },
  custom: { gap: spacing.sm, marginTop: spacing.xs },
  fields: { flexDirection: 'row', gap: spacing.md },
  field: { flex: 1 },
  error: { ...typography.caption, color: colors.danger },
});
