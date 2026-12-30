import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { whenTaken } from '@/lib/offline-rules';

/** İnternet yokken listenin üstünde duran tam genişlik şerit. takenAt: ekrandaki listenin alındığı zaman (ms) */
export function OfflineBanner({ takenAt }: { takenAt: number | null }) {
  const theme = useTheme();
  // Şerit her çıkışında yeniden kurulur; "dün" o anki güne göredir
  const [now] = useState(() => Date.now());
  return (
    <View accessible accessibilityLiveRegion="polite" style={[styles.banner, { backgroundColor: theme.surface }]}>
      <ThemedText type="bold" style={styles.text}>
        İnternet yok
      </ThemedText>
      {takenAt === null ? null : (
        <ThemedText themeColor="textSecondary" style={styles.text}>
          Son haberler {whenTaken(takenAt, now)} alındı.
        </ThemedText>
      )}
    </View>
  );
}

/** İnternet yok, telefonda gösterilecek liste de yok. */
export function OfflineEmpty({ onRetry }: { onRetry: () => void }) {
  return (
    <EmptyState
      pose="ag"
      title="İnternet yok"
      text="Bağlantın gelince haberler burada görünecek."
      button={{ title: 'Tekrar dene', onPress: onRetry }}
    />
  );
}

const styles = StyleSheet.create({
  banner: { paddingVertical: 12, paddingHorizontal: Spacing.four },
  text: { fontSize: 15, lineHeight: 22 },
});
