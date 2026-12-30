import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { RetryRow } from '@/components/ui/retry-row';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Liste boşken: takibi varsa "haber gelecek", yoksa ya da bilinmiyorsa genel mesaj. */
export function FeedEmpty({ hasFollows }: { hasFollows: boolean | null }) {
  return (
    <FeedMessage
      text={
        hasFollows
          ? 'Takip ettiğin konularla ilgili yeni haberler geldikçe burada görünecek.'
          : 'Şu an gösterilecek haber yok.'
      }
    />
  );
}

/** Liste boşken tam ekran, ortalanmış kısa mesaj. */
export function FeedMessage({ text }: { text: string }) {
  return (
    <View style={styles.fullScreen}>
      <ThemedText themeColor="textSecondary" style={styles.center}>
        {text}
      </ThemedText>
    </View>
  );
}

/** İlk yükleme başarısız ve liste boşken tam ekran hata. */
export function FeedError({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.fullScreen}>
      <ThemedText themeColor="textSecondary" style={styles.center}>
        Haberler yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.
      </ThemedText>
      <Button title="Tekrar dene" onPress={onRetry} />
    </View>
  );
}

/** Liste dururken çıkan hata (yenileme veya sonraki sayfa): listenin üstünde ya da altında küçük satır. */
export function FeedInlineError({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.inline}>
      <RetryRow text="Haberler yüklenemedi." onRetry={onRetry} />
    </View>
  );
}

/** Sonraki sayfa yüklenirken listenin altındaki küçük gösterge. */
export function FeedFooterLoading() {
  const theme = useTheme();
  return (
    <View style={styles.footer}>
      <ActivityIndicator size="small" color={theme.textSecondary} />
    </View>
  );
}

const styles = StyleSheet.create({
  fullScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.three,
  },
  center: { textAlign: 'center' },
  inline: { paddingHorizontal: Spacing.four },
  footer: { paddingVertical: Spacing.three },
});
