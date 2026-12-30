import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { TextButton } from '@/components/ui/text-button';
import { Spacing } from '@/constants/theme';

/** Yüklenemeyen bölüm için kısa metin ve "Tekrar dene". */
export function RetryRow({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <View style={styles.row}>
      <ThemedText type="small" themeColor="textSecondary">
        {text}
      </ThemedText>
      <TextButton title="Tekrar dene" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: Spacing.three },
});
