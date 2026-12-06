import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons/static';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useAuthStore } from '../stores/authStore';
import { colors, radius } from '../theme';

/** Affiche d'un média (2:3), avec un pictogramme si l'image est absente. */
export function Poster({
  itemId,
  tag,
  width = 64,
}: {
  itemId: string;
  tag: string | null;
  width?: number;
}) {
  const client = useAuthStore(s => s.client);
  const [failed, setFailed] = useState(false);
  const height = Math.round(width * 1.5);
  if (!client || failed) {
    return (
      <View style={[styles.poster, styles.placeholder, { width, height }]}>
        <MaterialDesignIcons
          name="movie-open-outline"
          size={width / 2.5}
          color={colors.textFaint}
        />
      </View>
    );
  }
  return (
    <Image
      source={{
        uri: client.itemImageUrl(itemId, 'Primary', {
          tag,
          maxWidth: width * 3,
        }),
      }}
      style={[styles.poster, { width, height }]}
      onError={() => setFailed(true)}
      accessibilityIgnoresInvertColors
    />
  );
}

/** Avatar d'utilisateur Jellyfin, ou initiale sur fond coloré. */
export function Avatar({
  userId,
  tag,
  name,
  size = 28,
}: {
  userId: string | null;
  tag: string | null;
  name: string;
  size?: number;
}) {
  const client = useAuthStore(s => s.client);
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size, borderRadius: size / 2 };
  if (client && userId && tag && !failed) {
    return (
      <Image
        source={{ uri: client.userImageUrl(userId, tag) }}
        style={[style, styles.avatarBg]}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <View style={[style, styles.avatarBg, styles.placeholder]}>
      <Text style={[styles.initial, { fontSize: size * 0.45 }]}>
        {name.trim().charAt(0).toUpperCase() || '?'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  poster: { borderRadius: radius.sm, backgroundColor: colors.surfaceRaised },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  avatarBg: { backgroundColor: colors.primary },
  initial: { color: colors.onPrimary, fontWeight: '700' },
});
