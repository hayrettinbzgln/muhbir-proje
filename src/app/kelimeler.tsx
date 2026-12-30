import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, StyleSheet, View } from 'react-native';

import { FollowRow } from '@/components/profile/follow-row';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { RetryRow } from '@/components/ui/retry-row';
import { Spacing } from '@/constants/theme';
import { useKeywords, type KeywordItem } from '@/hooks/use-keywords';
import { useTheme } from '@/hooks/use-theme';
import { KEYWORD_LIMIT, keywordErrorMessage } from '@/lib/keyword-rules';

// Başarı metni eklemeden itibaren bu süre görünür
const NOTICE_VISIBLE_MS = 5000;

const LIMIT_MESSAGE = keywordErrorMessage('limit_reached', { clean: '' });

/**
 * Profil'den açılan Kelimeler ekranı: "Kelime ekle" butonu, sayaç ve liste (bildirim aç/kapa, silme).
 * Ekleme ayrı sayfada (kelime-ekle). Liste daha önce alındıysa hemen görünür, arkada sessizce yenilenir.
 */
export default function KelimelerScreen() {
  const theme = useTheme();
  const router = useRouter();
  const keywords = useKeywords();
  const { items, remove, setNotify, notice, clearNotice } = keywords;

  // Satır hataları (bildirim / silme), kelime kimliğine göre
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  // Silme isteği süren satırlar (soluk görünür)
  const [removingIds, setRemovingIds] = useState<ReadonlySet<string>>(() => new Set());

  const atLimit = items.length >= KEYWORD_LIMIT;

  // Başarı metni eklemeden itibaren 5 saniye görünür, sonra depodan silinir
  useEffect(() => {
    if (!notice) return;
    const remaining = NOTICE_VISIBLE_MS - (Date.now() - notice.createdAt);
    const timer = setTimeout(() => clearNotice(notice.id), Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [notice, clearNotice]);

  const setRowError = useCallback((keywordId: string, message: string | null) => {
    setRowErrors((prev) => {
      if (message === null) {
        if (!(keywordId in prev)) return prev;
        const next = { ...prev };
        delete next[keywordId];
        return next;
      }
      return { ...prev, [keywordId]: message };
    });
  }, []);

  const toggleNotify = useCallback(
    async (item: KeywordItem, value: boolean) => {
      setRowError(item.keyword_id, null);
      const result = await setNotify(item.keyword_id, value);
      if (result.status === 'error') setRowError(item.keyword_id, result.message);
    },
    [setNotify, setRowError],
  );

  const runRemove = useCallback(
    async (item: KeywordItem) => {
      const id = item.keyword_id;
      setRowError(id, null);
      setRemovingIds((prev) => new Set(prev).add(id));
      const result = await remove(id);
      setRemovingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      if (result.status === 'error') setRowError(id, result.message);
      else if (result.status === 'removed') setRowError(id, null);
    },
    [remove, setRowError],
  );

  const confirmRemove = useCallback(
    (item: KeywordItem) => {
      Alert.alert(`“${item.display_term}” takibini bırak?`, 'Bu kelimeyle ilgili haberler Takip sekmesinden kalkar.', [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Bırak', style: 'destructive', onPress: () => runRemove(item) },
      ]);
    },
    [runRemove],
  );

  const renderItem = useCallback(
    ({ item }: { item: KeywordItem }) => (
      <FollowRow
        name={item.display_term}
        notify={item.notify}
        onToggleNotify={(value) => toggleNotify(item, value)}
        removeLabel={`${item.display_term} kelimesini sil`}
        onRemove={() => confirmRemove(item)}
        removing={removingIds.has(item.keyword_id)}
        error={rowErrors[item.keyword_id] ?? null}
      />
    ),
    [removingIds, rowErrors, toggleNotify, confirmRemove],
  );

  // İlk yükleme: ortada gösterge
  if (keywords.initialLoading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={theme.textSecondary} />
      </View>
    );
  }

  // Liste hiç alınamadıysa: hata ve "Tekrar dene"
  if (keywords.loadError && items.length === 0) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ThemedText themeColor="textSecondary" style={styles.centerText}>
          Kelimeler yüklenemedi.
        </ThemedText>
        <Button title="Tekrar dene" onPress={keywords.retry} />
      </View>
    );
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.addArea}>
        {/* navigate: hızlı çift dokunuşta iki sayfa açılmaz */}
        <Button title="Kelime ekle" onPress={() => router.navigate('/kelime-ekle')} disabled={atLimit} />
        {atLimit ? (
          <ThemedText type="small" themeColor="danger">
            {LIMIT_MESSAGE}
          </ThemedText>
        ) : null}
        {notice ? (
          <ThemedText type="small" themeColor="positive">
            {notice.message}
          </ThemedText>
        ) : null}
      </View>

      {keywords.loadError ? (
        <RetryRow text="Kelimeler yüklenemedi." onRetry={keywords.retry} />
      ) : null}

      {items.length > 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Zile dokun, o kelimede yeni haber çıkınca bildirim al.
        </ThemedText>
      ) : null}
    </View>
  );

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      data={items}
      keyExtractor={(item) => item.keyword_id}
      renderItem={renderItem}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <ThemedText themeColor="textSecondary" style={styles.empty}>
          Henüz kelime eklemedin. Takip etmek istediğin bir kelimeyi yaz; onunla ilgili haberler Takip sekmesinde
          toplanır.
        </ThemedText>
      }
      refreshing={keywords.refreshing}
      onRefresh={keywords.refresh}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
    />
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.three,
  },
  centerText: { textAlign: 'center' },
  content: { padding: Spacing.four, paddingBottom: Spacing.five },
  header: { gap: 20, paddingBottom: Spacing.three },
  addArea: { gap: Spacing.two },
  empty: { paddingVertical: Spacing.four },
});
