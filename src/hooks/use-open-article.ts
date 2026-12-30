import { useCallback } from 'react';

import type { FeedItem } from '@/hooks/use-feed';
import { openUrl } from '@/lib/open-url';

/** Önce okundu işaretlenir, sonra haber uygulama içi tarayıcıda açılır. */
export function useOpenArticle(markAsRead: (articleId: string) => void): (item: FeedItem) => void {
  return useCallback(
    (item: FeedItem) => {
      markAsRead(item.id);
      openUrl(item.url);
    },
    [markAsRead],
  );
}
