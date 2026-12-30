import type { ReactElement, RefObject } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { ArticleCard } from '@/components/feed/article-card';
import { FeedSkeleton } from '@/components/feed/feed-skeleton';
import { FeedError, FeedFooterLoading, FeedInlineError } from '@/components/feed/feed-states';
import { OfflineBanner, OfflineEmpty } from '@/components/feed/offline-states';
import { useOpenArticle } from '@/hooks/use-open-article';
import type { FeedItem, useFeed } from '@/hooks/use-feed';
import { useTheme } from '@/hooks/use-theme';

type FeedListProps = {
  feed: ReturnType<typeof useFeed>;
  listRef: RefObject<FlatList<FeedItem> | null>;
  /** Haberlerle birlikte kayan üst bölüm */
  header?: ReactElement;
  /** Yükleme bitti, hata yok, haber de yok */
  empty: ReactElement;
  /** true: haberler getiriliyor; liste boşsa boş ekran yerine yükleme taslağı çizilir */
  waiting?: boolean;
  /** Listenin sonunda bırakılacak boşluk (alt menü) */
  bottomSpace?: number;
};

/** Tek sütunlu haber akışı: yükleniyor, hata, boş, çekip yenileme ve sonraki sayfa durumlarıyla. */
export function FeedList({ feed, listRef, header, empty, waiting = false, bottomSpace = 0 }: FeedListProps) {
  const theme = useTheme();
  const openArticle = useOpenArticle(feed.markAsRead);
  const hasItems = feed.items.length > 0;

  return (
    <FlatList
      ref={listRef}
      style={{ backgroundColor: theme.background }}
      data={feed.items}
      keyExtractor={(item) => item.id}
      renderItem={({ item, index }) => <ArticleCard item={item} first={index === 0} onPress={openArticle} />}
      ListHeaderComponent={
        <View>
          {header}
          {feed.offline && hasItems ? (
            <OfflineBanner takenAt={feed.loadedAt} />
          ) : feed.firstPageError && hasItems ? (
            <FeedInlineError onRetry={feed.retry} />
          ) : null}
        </View>
      }
      ListEmptyComponent={
        feed.initialLoading ? (
          <FeedSkeleton layout="list" />
        ) : feed.offline ? (
          <OfflineEmpty onRetry={feed.retry} />
        ) : feed.firstPageError ? (
          <FeedError onRetry={feed.retry} />
        ) : waiting ? (
          <FeedSkeleton layout="list" />
        ) : (
          empty
        )
      }
      ListFooterComponent={
        feed.loadingMore ? (
          <FeedFooterLoading />
        ) : feed.loadMoreError ? (
          <FeedInlineError onRetry={feed.retry} />
        ) : undefined
      }
      refreshing={feed.refreshing}
      onRefresh={feed.refresh}
      onScroll={(event) => feed.reportScroll(event.nativeEvent.contentOffset.y)}
      scrollEventThrottle={100}
      onEndReached={feed.loadMore}
      onEndReachedThreshold={0.5}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}
    />
  );
}

const styles = StyleSheet.create({ content: { flexGrow: 1 } });
