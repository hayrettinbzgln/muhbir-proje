// Kullanıcının şehri: günün özeti ve altında şehrin bütün haberleri. Bugün'deki şehir bölümünden açılır.
import { useRef } from 'react';
import { StyleSheet, View, type FlatList } from 'react-native';

import { FeedList } from '@/components/feed/feed-list';
import { FeedMessage } from '@/components/feed/feed-states';
import { DigestSection } from '@/components/sehir/digest-section';
import { ThemedText } from '@/components/themed-text';
import { RetryRow } from '@/components/ui/retry-row';
import { ScreenTitle } from '@/components/ui/screen-title';
import { Spacing } from '@/constants/theme';
import { useFeed, type FeedItem } from '@/hooks/use-feed';
import { useTheme } from '@/hooks/use-theme';
import { DIGEST_TIME_NOTE, type DigestNews } from '@/lib/city-rules';
import { refreshCityNews, useCityNews, useCityOwner, useLoadCityNews } from '@/lib/city-store';
import { openUrl } from '@/lib/open-url';
import { markArticleRead, useReadIds } from '@/lib/read-store';
import { useAuth } from '@/providers/auth-provider';

export default function SehirScreen() {
  const theme = useTheme();
  const { session, profile } = useAuth();
  const userId = session?.user.id ?? null;
  const owner = useCityOwner();
  const readIds = useReadIds(userId);
  useLoadCityNews();
  const { news, error, loading } = useCityNews();
  const listRef = useRef<FlatList<FeedItem>>(null);
  const feed = useFeed('city', {
    // Şehir değişince liste baştan yüklenir (hangi şehir olduğunu sunucu profilden bilir)
    targetId: String(profile?.city_id ?? ''),
    onSilentRefresh: () => {
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      refreshCityNews(owner);
    },
  });

  function openItem(item: DigestNews) {
    if (userId) markArticleRead(userId, item.articleId, item.isRead);
    openUrl(item.url);
  }

  const withDigest = (run: () => void) => () => {
    refreshCityNews(owner);
    run();
  };

  const header = news ? (
    <View style={styles.header}>
      <ScreenTitle title={news.city.name} />
      {news.digest ? (
        <DigestSection digest={news.digest} readIds={readIds} onOpen={openItem} />
      ) : (
        <ThemedText themeColor="textSecondary">{DIGEST_TIME_NOTE}</ThemedText>
      )}
      <View style={[styles.allNews, { borderTopColor: theme.text }]}>
        <ThemedText type="name" accessibilityRole="header">
          Bütün {news.city.name} haberleri
        </ThemedText>
      </View>
    </View>
  ) : error && !loading ? (
    <View style={styles.header}>
      <RetryRow text="Şehir özeti yüklenemedi." onRetry={() => refreshCityNews(owner)} />
    </View>
  ) : undefined;

  return (
    <FeedList
      feed={{ ...feed, refresh: withDigest(feed.refresh), retry: withDigest(feed.retry) }}
      listRef={listRef}
      header={header}
      empty={
        <FeedMessage
          text={owner ? 'Şehrinden henüz haber gelmedi. Haberler saatte bir toplanır.' : 'Önce Profil sekmesinden şehrini seç.'}
        />
      }
      bottomSpace={Spacing.five}
    />
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, gap: 18 },
  allNews: { borderTopWidth: 2, paddingTop: 18 },
});
