import { useFocusEffect, useScrollToTop } from 'expo-router';
import { useCallback, useRef } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';

import { FeedSkeleton } from '@/components/feed/feed-skeleton';
import { FeedFooterLoading } from '@/components/feed/feed-states';
import { NotificationRow } from '@/components/notifications/notification-row';
import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { useTabBarSpace } from '@/components/ui/floating-tab-bar';
import { RetryRow } from '@/components/ui/retry-row';
import { TabScreen, TabTitle } from '@/components/ui/tab-screen';
import { TextButton } from '@/components/ui/text-button';
import { Spacing } from '@/constants/theme';
import { useOpenNotification } from '@/hooks/use-open-notification';
import type { NotificationItem } from '@/lib/notification-rules';
import {
  clearNotifications,
  loadMoreNotifications,
  markNotificationsRead,
  refreshNotifications,
  useNotifications,
} from '@/lib/notification-store';
import { useAuth } from '@/providers/auth-provider';

const ERROR = 'Bildirimler yüklenemedi.';

export default function BildirimlerScreen() {
  const userId = useAuth().session?.user.id;
  const listRef = useRef<FlatList<NotificationItem>>(null);
  const bottomSpace = useTabBarSpace();
  const { items, unread, initialLoading, refreshing, loadingMore, error, loadMoreError, clearFailed } =
    useNotifications();
  const openNotification = useOpenNotification();
  // Seçili sekmeye tekrar dokununca liste başa döner
  useScrollToTop(listRef);
  // Sekme her açıldığında arkada yenilenir
  useFocusEffect(
    useCallback(() => {
      if (userId) refreshNotifications(userId);
    }, [userId]),
  );

  const renderItem = useCallback(
    ({ item, index }: { item: NotificationItem; index: number }) => (
      <NotificationRow item={item} first={index === 0} onPress={openNotification} />
    ),
    [openNotification],
  );
  const reload = () => {
    if (userId) refreshNotifications(userId, 'pull');
  };
  const confirmClear = () => {
    if (!userId) return;
    Alert.alert('Bütün bildirimler silinsin mi?', 'Bu işlem geri alınamaz.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Tümünü sil', style: 'destructive', onPress: () => clearNotifications(userId) },
    ]);
  };

  const empty = initialLoading ? (
    <FeedSkeleton layout="text" label="Bildirimler yükleniyor" />
  ) : error ? undefined : (
    <EmptyState
      pose="uyku"
      title="Şimdilik sessiz"
      text="Takip ettiğin kelime ve sitelerden gelen bildirimler burada toplanacak."
    />
  );

  return (
    <TabScreen>
      <FlatList
        ref={listRef}
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={
          <View>
            <TabTitle title="Bildirimler" />
            <View style={styles.side}>
              <View style={styles.actions}>
                {unread > 0 && userId ? (
                  <TextButton title="Hepsini okundu yap" onPress={() => markNotificationsRead(userId)} />
                ) : null}
                {items.length > 0 ? <TextButton title="Tümünü sil" onPress={confirmClear} /> : null}
              </View>
              {clearFailed ? (
                <ThemedText type="small" themeColor="danger" accessibilityRole="alert" style={styles.failed}>
                  Bildirimler silinemedi. Tekrar dene.
                </ThemedText>
              ) : null}
              {error ? <RetryRow text={ERROR} onRetry={reload} /> : null}
            </View>
          </View>
        }
        ListEmptyComponent={empty}
        ListFooterComponent={
          loadingMore ? (
            <FeedFooterLoading />
          ) : loadMoreError ? (
            <View style={styles.side}>
              <RetryRow text={ERROR} onRetry={() => loadMoreNotifications({ retry: true })} />
            </View>
          ) : undefined
        }
        refreshing={refreshing}
        onRefresh={reload}
        onEndReached={() => loadMoreNotifications()}
        onEndReachedThreshold={0.5}
        contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}
      />
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1 },
  side: { paddingHorizontal: Spacing.four },
  // Sığmayan düğme alt satıra geçer
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.four },
  failed: { paddingBottom: Spacing.two },
});
