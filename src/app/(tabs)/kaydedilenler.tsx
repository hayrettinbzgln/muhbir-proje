import { useFocusEffect, useScrollToTop } from 'expo-router';
import { useCallback, useRef } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { FeedSkeleton } from '@/components/feed/feed-skeleton';
import { FeedError, FeedInlineError } from '@/components/feed/feed-states';
import { OfflineBanner, OfflineEmpty } from '@/components/feed/offline-states';
import { SavedRow } from '@/components/saved/saved-row';
import { EmptyState } from '@/components/ui/empty-state';
import { useTabBarSpace } from '@/components/ui/floating-tab-bar';
import { TabScreen, TabTitle } from '@/components/ui/tab-screen';
import { useSaved, type SavedItem } from '@/hooks/use-saved';
import { openUrl } from '@/lib/open-url';

const openArticle = (item: SavedItem) => openUrl(item.url);

export default function KaydedilenlerScreen() {
  const listRef = useRef<FlatList<SavedItem>>(null);
  const bottomSpace = useTabBarSpace();
  const saved = useSaved();
  const { revalidate } = saved;
  // Seçili sekmeye tekrar dokununca liste başa döner
  useScrollToTop(listRef);
  // Sekme her açıldığında arkada yenilenir (ilk yükleme alınamadıysa yeniden denenir)
  useFocusEffect(revalidate);

  const renderItem = useCallback(
    ({ item, index }: { item: SavedItem; index: number }) => (
      <SavedRow item={item} first={index === 0} onPress={openArticle} />
    ),
    [],
  );

  // Liste biliniyor (boş olsa da): sunucudan ya da telefondaki kopyadan
  const known = saved.loadedAt !== null;
  const empty = saved.initialLoading ? (
    <FeedSkeleton layout="list" />
  ) : saved.offline && !known ? (
    <OfflineEmpty onRetry={saved.refresh} />
  ) : saved.loadError && !saved.offline ? (
    <FeedError onRetry={saved.refresh} />
  ) : (
    <EmptyState
      pose="kayit"
      title="Henüz haber kaydetmedin"
      text="Bir haberin altındaki işarete dokun, burada saklansın."
    />
  );

  return (
    <TabScreen>
      <FlatList
        ref={listRef}
        data={saved.items}
        keyExtractor={(item) => item.url}
        renderItem={renderItem}
        ListHeaderComponent={
          <View>
            <TabTitle title="Kaydedilenler" />
            {saved.offline ? (
              known ? (
                <OfflineBanner takenAt={saved.loadedAt} />
              ) : null
            ) : saved.loadError && saved.items.length > 0 ? (
              <FeedInlineError onRetry={saved.refresh} />
            ) : null}
          </View>
        }
        ListEmptyComponent={empty}
        refreshing={saved.refreshing}
        onRefresh={saved.refresh}
        contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}
      />
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1 },
});
