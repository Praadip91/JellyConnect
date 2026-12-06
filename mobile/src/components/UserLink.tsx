import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons/static';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, typography } from '../theme';

/** Nom d'utilisateur cliquable menant à sa fiche. */
export function UserLink({
  name,
  onPress,
}: {
  name: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      hitSlop={8}
    >
      <Text style={[typography.body, styles.text]}>{name}</Text>
      <MaterialDesignIcons
        name="chevron-right"
        size={16}
        color={colors.accent}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  pressed: { opacity: 0.6 },
  text: { color: colors.accent, fontWeight: '600' },
});
