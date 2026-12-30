import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { CityBlock as Block } from '@/lib/city-rules';

/** Bugün'de özet satırının altındaki şehir bölümü. Dokununca /sehir açılır. */
export function CityBlock({ block }: { block: Block }) {
  const theme = useTheme();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[block.title, ...block.lines, block.note, block.link].filter(Boolean).join('. ').replaceAll('.. ', '. ')}
      onPress={() => router.navigate('/sehir')}
      style={({ pressed }) => [styles.wrap, { borderColor: theme.line }, pressed && styles.pressed]}>
      <ThemedText type="heading">{block.title}</ThemedText>
      <View style={styles.lines}>
        {block.lines.map((line, index) => (
          <ThemedText key={index}>{line}</ThemedText>
        ))}
      </View>
      {block.note ? (
        <ThemedText type="meta" themeColor="textSecondary">
          {block.note}
        </ThemedText>
      ) : null}
      <ThemedText type="link">{block.link}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: Spacing.four,
    paddingVertical: 18,
    gap: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  lines: { gap: Spacing.two },
  pressed: { opacity: 0.6 },
});
