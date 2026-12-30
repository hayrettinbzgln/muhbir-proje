import { Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { RetryRow } from '@/components/ui/retry-row';
import { CancelButton } from '@/components/ui/text-button';
import { TextField } from '@/components/ui/text-field';
import { Toggle } from '@/components/ui/toggle';
import { Spacing } from '@/constants/theme';
import { useKeywords } from '@/hooks/use-keywords';
import { useTheme } from '@/hooks/use-theme';
import { KEYWORD_LIMIT, keywordErrorMessage } from '@/lib/keyword-rules';

const LIMIT_MESSAGE = keywordErrorMessage('limit_reached', { clean: '' });

/**
 * Kelimeler ekranından alttan açılan "Kelime ekle" sayfası.
 * Başarıda kapanır; başarı metni depodaki notice ile Kelimeler ekranında görünür.
 * Liste depoda yoksa yüklenir; varsa yeniden istenmez.
 */
export default function KelimeEkleScreen() {
  const theme = useTheme();
  const router = useRouter();
  const keywords = useKeywords({ refreshIfLoaded: false });
  const { items, add, adding, loaded } = keywords;

  const [text, setText] = useState('');
  // Sayfa her açıldığında açık başlar
  const [notify, setNotify] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  // Sayfa hâlâ açık mı (ekleme bitince yalnızca açıksa kapatılır; yoksa alttaki Kelimeler ekranı kapanırdı)
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const atLimit = loaded && items.length >= KEYWORD_LIMIT;
  const canAdd = loaded && !atLimit;

  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, [router]);

  const submit = useCallback(async () => {
    if (!canAdd || adding) return;
    setFormError(null);
    const result = await add(text, notify);
    switch (result.status) {
      case 'added':
        if (mountedRef.current) close();
        break;
      case 'already_following':
      case 'invalid':
      case 'error':
        if (mountedRef.current) setFormError(result.message);
        break;
      default:
        // busy / ignored: değişiklik yok
        break;
    }
  }, [canAdd, adding, add, text, notify, close]);

  const changeText = useCallback((value: string) => {
    setText(value);
    // Yazmaya başlayınca eski hata kalkar
    setFormError(null);
  }, []);

  return (
    <>
      <Stack.Screen
        options={{
          // Ekleme sürerken aşağı kaydırarak kapatma kapalı (K11 a)
          gestureEnabled: !adding,
          headerLeft: () => (
            <CancelButton onPress={close} disabled={adding} />
          ),
        }}
      />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        // Klavye açıkken "Ekle" ve anahtar ilk dokunuşta çalışır
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic">
        <TextField
          label="Yeni kelime"
          placeholder="Örneğin: Galatasaray, deprem, Merkez Bankası"
          value={text}
          onChangeText={changeText}
          maxLength={60}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={submit}
          editable={!atLimit}
          style={atLimit && styles.dimmed}
        />
        {atLimit ? (
          <ThemedText type="small" themeColor="danger">
            {LIMIT_MESSAGE}
          </ThemedText>
        ) : formError ? (
          <ThemedText type="small" themeColor="danger">
            {formError}
          </ThemedText>
        ) : null}
        <ThemedText type="small" themeColor="textSecondary">
          Kelimeyi eksiz yaz; “Galatasaray&apos;ın” yerine “Galatasaray” yeterli.
        </ThemedText>

        <View style={styles.switchRow}>
          <ThemedText style={styles.flexText}>Bu kelimede bildirim gönder</ThemedText>
          <Toggle accessibilityLabel="Bu kelimede bildirim gönder" value={notify} onValueChange={setNotify} />
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          Bildirimler henüz açılmadı. Seçimin kaydedilir; bildirimler gelince buna göre çalışır.
        </ThemedText>

        <Button title="Ekle" onPress={submit} loading={adding} disabled={!canAdd} />

        {/* Liste henüz yoksa: yükleniyor ya da yüklenemedi */}
        {!loaded && keywords.loadError ? (
          <RetryRow text="Kelimeler yüklenemedi." onRetry={keywords.retry} />
        ) : !loaded ? (
          <ActivityIndicator color={theme.textSecondary} />
        ) : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: Spacing.three },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 48 },
  // Uzun metin kırılır; anahtar yerinde kalır
  flexText: { flex: 1, flexShrink: 1 },
  dimmed: { opacity: 0.6 },
});
