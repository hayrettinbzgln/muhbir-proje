import { memo } from 'react';

import { NewsRow, NewsRowFrame } from '@/components/feed/news-row';
import type { SavedItem } from '@/hooks/use-saved';
import { formatRelativeTime } from '@/lib/relative-time';

type SavedRowProps = { item: SavedItem; first: boolean; onPress: (item: SavedItem) => void };

/** Kaydedilen haber: başlık, kaynak, kaydedilme zamanı, varsa görsel. */
export const SavedRow = memo(function SavedRow({ item, first, onPress }: SavedRowProps) {
  return (
    <NewsRowFrame first={first}>
      <NewsRow
        article={{
          id: item.article_id,
          url: item.url,
          title: item.title,
          source_name: item.source_name,
          image_url: item.image_url,
        }}
        variant="row"
        time={formatRelativeTime(item.saved_at)}
        onPress={() => onPress(item)}
      />
    </NewsRowFrame>
  );
});
