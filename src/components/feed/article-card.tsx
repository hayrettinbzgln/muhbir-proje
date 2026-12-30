import { memo } from 'react';

import { NewsRow, NewsRowFrame } from '@/components/feed/news-row';
import type { FeedItem } from '@/hooks/use-feed';
import { formatRelativeTime } from '@/lib/relative-time';

type ArticleCardProps = { item: FeedItem; first?: boolean; onPress: (item: FeedItem) => void };

/** Tek sütunlu listelerdeki haber (Takip, arama, site ve kelime akışı): özeti ve eşleşen kelimeleriyle. */
export const ArticleCard = memo(function ArticleCard({ item, first, onPress }: ArticleCardProps) {
  return (
    <NewsRowFrame first={first}>
      <NewsRow
        article={item}
        variant="row"
        time={formatRelativeTime(item.sort_at)}
        read={item.is_read}
        summary={item.summary}
        keywords={item.matched_keywords}
        onPress={() => onPress(item)}
      />
    </NewsRowFrame>
  );
});
