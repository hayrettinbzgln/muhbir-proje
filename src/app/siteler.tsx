import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, StyleSheet, View } from 'react-native';

import { FollowRow } from '@/components/profile/follow-row';
import { SourceNoticeText } from '@/components/siteler/source-notice';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { RetryRow } from '@/components/ui/retry-row';
import { Spacing } from '@/constants/theme';
import { useSources, type SourceItem } from '@/hooks/use-sources';
import { useTheme } from '@/hooks/use-theme';
import { SOURCE_LIMIT, sourceErrorMessage } from '@/lib/source-rules';

const LIMIT_MESSAGE = sourceErrorMessage('limit_reached');

/**
 * Profil'den açılan Siteler ekranı: "Site ekle" butonu, sayaç ve liste (bildirim aç/kapa, silme).
 * Ekleme ayrı sayfada (site-ekle). O sayfa ekleme sürerken kapatılırsa sonuç burada görünür (Y51).
 */
export default function SitelerScreen() {
  const theme = useTheme();
  const router = useRouter();
  const sources = useSources();
  const { items, remove, setNotify, adding } = sources;

  // Satır hataları (bildirim / silme), kaynak kimliğine göre
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  // Silme isteği süren satırlar (soluk görünür)
  const [removingIds, setRemovingIds] = useState<ReadonlySet<string>>(() => new Set());

  const atLimit = items.length >= SOURCE_LIMIT;

  const setRowError = useCallback((sourceId: string, message: string | null) => {
    setRowErrors((prev) => {
      if (message === null) {
        if (!(sourceId in prev)) return prev;
        const next = { ...prev };
        delete next[sourceId];
        return next;
      }
      return { ...prev, [sourceId]: message };
    });
  }, []);

  const toggleNotify = useCallback(
    async (item: SourceItem, value: boolean) => {
      setRowError(item.source_id, null);
      const result = await setNotify(item.source_id, value);
      if (result.status === 'error') setRowError(item.source_id, result.message);
    },
    [setNotify, setRowError],
  );

  const runRemove = useCallback(
    async (item: SourceItem) => {
      const id = item.source_id;
      setRowError(id, null);
      setRemovingIds((prev) => new Set(prev).add(id));
      const result = await remove(id);
      setRemovingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      if (result.status === 'error') setRowError(id, result.message);
    },
    [remove, setRowError],
  );

  const confirmRemove = useCallback(
    (item: SourceItem) => {
      Alert.alert(`“${item.name}” takibini bırak?`, 'Bu sitenin haberleri Takip sekmesinden kalkar.', [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Bırak', style: 'destructive', onPress: () => runRemove(item) },
      ]);
    },
    [runRemove],
  );

  // navigate: hızlı çift dokunuşta iki ekran açılmaz
  const openSite = useCallback(
    (item: SourceItem) => router.navigate({ pathname: '/site/[id]', params: { id: item.source_id, name: item.name } }),
    [router],
  );

  const renderItem = useCallback(
    ({ item }: { item: SourceItem }) => (
      <FollowRow
        name={item.name}
        siteUrl={item.site_url}
        warning={item.has_problem ? 'Bu siteden şu an haber alınamıyor.' : null}
        notify={item.notify}
        onToggleNotify={(value) => toggleNotify(item, value)}
        removeLabel={`${item.name} sitesini çıkar`}
        onRemove={() => confirmRemove(item)}
        removing={removingIds.has(item.source_id)}
        error={rowErrors[item.source_id] ?? null}
        onOpen={() => openSite(item)}
      />
    ),
    [removingIds, rowErrors, toggleNotify, confirmRemove, openSite],
  );

  // İlk yükleme: ortada gösterge
  if (sources.initialLoading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={theme.textSecondary} />
      </View>
    );
  }

  // Liste hiç alınamadıysa: hata ve "Tekrar dene"
  if (sources.loadError && !sources.loaded && items.length === 0) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ThemedText themeColor="textSecondary" style={styles.centerText}>
          Siteler yüklenemedi.
        </ThemedText>
        <Button title="Tekrar dene" onPress={sources.retry} />
      </View>
    );
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.addArea}>
        {/* navigate: hızlı çift dokunuşta iki sayfa açılmaz */}
        <Button title="Site ekle" onPress={() => router.navigate('/site-ekle')} disabled={atLimit || adding} />
        {adding ? (
          <View style={styles.inlineRow}>
            <ActivityIndicator size="small" color={theme.textSecondary} />
            <ThemedText type="small" themeColor="textSecondary">
              Site kontrol ediliyor…
            </ThemedText>
          </View>
        ) : null}
        {atLimit ? (
          <ThemedText type="small" themeColor="danger">
            {LIMIT_MESSAGE}
          </ThemedText>
        ) : null}
        <SourceNoticeText />
      </View>

      {sources.loadError ? (
        <RetryRow text="Siteler yüklenemedi." onRetry={sources.retry} />
      ) : null}

      {items.length > 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Zile dokun, o siteden yeni haber gelince bildirim al.
        </ThemedText>
      ) : null}
    </View>
  );

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      data={items}
      keyExtractor={(item) => item.source_id}
      renderItem={renderItem}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <ThemedText themeColor="textSecondary" style={styles.empty}>
          Henüz site eklemedin. Haberlerini takip etmek istediğin bir siteyi ekle ya da büyük kanallardan seç;
          haberleri Takip sekmesinde toplanır.
        </ThemedText>
      }
      refreshing={sources.refreshing}
      onRefresh={sources.refresh}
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
  inlineRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.two },
  empty: { paddingVertical: Spacing.four },
});
