import { Stack } from 'expo-router';
import { useRef, type ReactElement } from 'react';
import type { FlatList } from 'react-native';

import { FeedList } from '@/components/feed/feed-list';
import { Spacing } from '@/constants/theme';
import { useFeed, type FeedItem } from '@/hooks/use-feed';

type SingleFeedScreenProps = {
  kind: 'source' | 'keyword' | 'notification';
  targetId: string;
  title: string;
  /** Haber yokken görünen */
  empty: ReactElement;
  /** true: haberler getiriliyor, boş ekran yerine taslak */
  waiting?: boolean;
};

/** Tek sitenin, kelimenin ya da bildirimin haberleri: başlıkta adı, altında akış. */
export function SingleFeedScreen({ kind, targetId, title, empty, waiting }: SingleFeedScreenProps) {
  const listRef = useRef<FlatList<FeedItem>>(null);
  const feed = useFeed(kind, {
    targetId,
    onSilentRefresh: () => listRef.current?.scrollToOffset({ offset: 0, animated: false }),
  });

  return (
    <>
      <Stack.Screen options={{ title }} />
      <FeedList feed={feed} listRef={listRef} empty={empty} waiting={waiting} bottomSpace={Spacing.five} />
    </>
  );
}
