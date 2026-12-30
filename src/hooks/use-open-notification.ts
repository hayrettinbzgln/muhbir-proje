import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { destinationOf, type NotificationItem } from '@/lib/notification-rules';
import { markNotificationsRead } from '@/lib/notification-store';
import { openUrl } from '@/lib/open-url';
import { markArticleRead } from '@/lib/read-store';
import { useAuth } from '@/providers/auth-provider';

/** Bildirimi okundu yapar ve götürdüğü yeri açar (listeden de telefon bildiriminden de aynı). */
export function useOpenNotification(): (item: NotificationItem) => void {
  const { session } = useAuth();
  const userId = session?.user.id;
  const router = useRouter();

  return useCallback(
    (item: NotificationItem) => {
      if (!userId) return;
      markNotificationsRead(userId, item);
      const destination = destinationOf(item);
      if (destination.to === 'article') {
        markArticleRead(userId, destination.articleId, false);
        openUrl(destination.url);
      } else if (destination.to === 'city') {
        router.navigate('/sehir');
      } else {
        router.navigate({ pathname: '/bildirim/[id]', params: { id: destination.id, name: destination.name } });
      }
    },
    [router, userId],
  );
}
