import { useRouter, useScrollToTop } from 'expo-router';
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { ActionSheetIOS, Alert, FlatList, Platform, Pressable, StyleSheet, View } from 'react-native';

import { FeedList } from '@/components/feed/feed-list';
import { FeedSkeleton } from '@/components/feed/feed-skeleton';
import { FeedEmpty, FeedError, FeedInlineError } from '@/components/feed/feed-states';
import { OfflineBanner, OfflineEmpty } from '@/components/feed/offline-states';
import { SourceNoticeText } from '@/components/siteler/source-notice';
import { KeywordRow } from '@/components/takip/keyword-row';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { useTabBarSpace } from '@/components/ui/floating-tab-bar';
import { Icon } from '@/components/ui/icon';
import { TabScreen, TabTitle } from '@/components/ui/tab-screen';
import { TextTabs } from '@/components/ui/text-tabs';
import { Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useFeed, type FeedItem } from '@/hooks/use-feed';
import { useKeywordOverview } from '@/hooks/use-keyword-overview';
import { useTheme } from '@/hooks/use-theme';
import { defaultTab, type OverviewArticle, type OverviewItem, type TakipTab } from '@/lib/keyword-overview-rules';
import { openUrl } from '@/lib/open-url';
import { markArticleRead, useReadIds } from '@/lib/read-store';

const TABS: readonly { value: TakipTab; label: string }[] = [
  { value: 'keywords', label: 'Kelimeler' },
  { value: 'sources', label: 'Siteler' },
  { value: 'all', label: 'Tümü' },
];

export default function TakipScreen() {
  const overview = useKeywordOverview();
  const { userId, counts } = overview;
  // Seçim yalnızca bellekte; kullanıcı değişince ve uygulama yeniden açılınca baştan
  const [selection, setSelection] = useState<{ ownerId: string | null; tab: TakipTab } | null>(null);
  const tab = selection?.ownerId === userId ? selection.tab : defaultTab(counts);
  const nothingFollowed = counts !== null && counts.keywords + counts.sources === 0;

  const header = (
    <View>
      <TabTitle title="Takip" reserved={ADD_SIZE + Spacing.three} action={<AddButton />} />
      {nothingFollowed ? null : (
        <TextTabs items={TABS} value={tab} onChange={(next) => setSelection({ ownerId: userId, tab: next })} />
      )}
      {/* Buradaki + ile eklenen sitenin bilgisi */}
      <SourceNoticeText style={styles.notice} />
    </View>
  );

  return (
    <TabScreen>
      {tab === 'keywords' || nothingFollowed ? (
        <KeywordPane overview={overview} header={header} nothingFollowed={nothingFollowed} />
      ) : (
        <FeedPane filter={tab} header={header} />
      )}
    </TabScreen>
  );
}

const ADD_SIZE = 48;

/** Kelime mi site mi ekleneceğini sorar, seçilenin ekranını açar. */
function useAskWhatToFollow(): () => void {
  const theme = useTheme();
  const scheme = useColorScheme();
  const router = useRouter();
  const addKeyword = () => router.navigate('/kelime-ekle');
  const addSite = () => router.navigate('/site-ekle');

  return () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ['Kelime ekle', 'Site ekle', 'Vazgeç'],
          cancelButtonIndex: 2,
          tintColor: theme.accent,
          userInterfaceStyle: scheme === 'dark' ? 'dark' : 'light',
        },
        (choice) => {
          if (choice === 0) addKeyword();
          if (choice === 1) addSite();
        },
      );
      return;
    }
    Alert.alert('Ne eklemek istersin?', undefined, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Kelime ekle', onPress: addKeyword },
      { text: 'Site ekle', onPress: addSite },
    ]);
  };
}

/** Sağ üstteki + */
function AddButton() {
  const theme = useTheme();
  const ask = useAskWhatToFollow();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Kelime veya site ekle"
      onPress={ask}
      style={({ pressed }) => [styles.add, { backgroundColor: theme.accentFill }, pressed && styles.pressed]}>
      <Icon name="plus" color="onAccent" />
    </Pressable>
  );
}

type KeywordPaneProps = {
  overview: ReturnType<typeof useKeywordOverview>;
  header: ReactElement;
  nothingFollowed: boolean;
};

/** Kelimeler sekmesi: çok haberliden aza kelimeler, sayılarıyla. */
function KeywordPane({ overview, header, nothingFollowed }: KeywordPaneProps) {
  const router = useRouter();
  const theme = useTheme();
  const ask = useAskWhatToFollow();
  const bottomSpace = useTabBarSpace();
  const { userId, items, refreshing, error, offline, loadedAt, refresh, loading } = overview;
  const readIds = useReadIds(userId);
  const listRef = useRef<FlatList<OverviewItem>>(null);
  // Seçili "Takip" sekmesine tekrar dokununca liste başa döner
  useScrollToTop(listRef);
  // Aynı anda bir kelime açık
  const [openId, setOpenId] = useState<string | null>(null);

  const toggle = useCallback((id: string) => setOpenId((current) => (current === id ? null : id)), []);
  const openArticle = useCallback(
    (article: OverviewArticle) => {
      if (userId) markArticleRead(userId, article.id, article.isRead);
      openUrl(article.url);
    },
    [userId],
  );
  const seeAll = useCallback(
    (item: OverviewItem) =>
      router.navigate({ pathname: '/kelime/[id]', params: { id: item.keywordId, name: item.term } }),
    [router],
  );

  const hasItems = items !== null && items.length > 0;

  return (
    <FlatList
      ref={listRef}
      style={{ backgroundColor: theme.background }}
      data={items ?? []}
      keyExtractor={(item) => item.keywordId}
      renderItem={({ item }) => (
        <KeywordRow
          item={item}
          open={openId === item.keywordId}
          readIds={readIds}
          onToggle={toggle}
          onOpenArticle={openArticle}
          onSeeAll={seeAll}
        />
      )}
      ListHeaderComponent={
        <View>
          {header}
          {items === null ? null : offline ? (
            <OfflineBanner takenAt={loadedAt} />
          ) : error ? (
            <FeedInlineError onRetry={refresh} />
          ) : null}
          {hasItems ? (
            // Büyük rakamların anlamı
            <ThemedText type="meta" themeColor="textSecondary" style={styles.caption}>
              Son 24 saat
            </ThemedText>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        nothingFollowed ? (
          <EmptyState
            pose="mercek"
            title="Neyi takip edelim?"
            text="Bir kelime ya da site ekle, haberlerini burada toplayalım."
            button={{ title: 'Kelime veya site ekle', onPress: ask }}
          />
        ) : loading ? (
          <FeedSkeleton layout="text" />
        ) : items === null && offline ? (
          <OfflineEmpty onRetry={refresh} />
        ) : items === null ? (
          <FeedError onRetry={refresh} />
        ) : (
          <Missing text="Henüz kelime eklemedin." button="Kelime ekle" onPress={() => router.push('/kelimeler')} />
        )
      }
      refreshing={refreshing}
      onRefresh={refresh}
      contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}
    />
  );
}

/** Siteler ve Tümü sekmeleri: haber akışı. */
function FeedPane({ filter, header }: { filter: 'sources' | 'all'; header: ReactElement }) {
  const router = useRouter();
  const bottomSpace = useTabBarSpace();
  const listRef = useRef<FlatList<FeedItem>>(null);
  useScrollToTop(listRef);
  // Sessiz yenileme bitince liste başa alınır (eski kaydırma konumu yeni listede anlamsız kalır)
  const feed = useFeed('following', {
    filter,
    onSilentRefresh: () => listRef.current?.scrollToOffset({ offset: 0, animated: false }),
  });

  return (
    <FeedList
      feed={feed}
      listRef={listRef}
      header={header}
      bottomSpace={bottomSpace}
      empty={
        filter === 'sources' && feed.followCounts?.sources === 0 ? (
          <Missing text="Henüz site eklemedin." button="Site ekle" onPress={() => router.push('/siteler')} />
        ) : (
          <FeedEmpty hasFollows={feed.hasFollows} />
        )
      }
    />
  );
}

/** Seçili sekmede hiç takip yok: ekleme ekranına yönlendirir. */
function Missing({ text, button, onPress }: { text: string; button: string; onPress: () => void }) {
  return (
    <View style={styles.missing}>
      <ThemedText themeColor="textSecondary">{text}</ThemedText>
      <Button title={button} onPress={onPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1 },
  // Eksi boşluk: düğme başlık satırını uzatmaz, başlık diğer sekmelerle aynı yerde durur
  add: { width: ADD_SIZE, height: ADD_SIZE, marginVertical: -1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  notice: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.two },
  caption: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.two },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
});
