import { useIsFocused, useRouter, useScrollToTop } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FeedSkeleton } from '@/components/feed/feed-skeleton';
import {
  FeedError,
  FeedFooterLoading,
  FeedInlineError,
  FeedMessage,
} from '@/components/feed/feed-states';
import { OfflineBanner, OfflineEmpty } from '@/components/feed/offline-states';
import { CityBlock } from '@/components/home/city-block';
import { Headlines, HERO_IMAGE_HEIGHT, HERO_OVERLAP } from '@/components/home/headlines';
import { HomePair, HomeSingle } from '@/components/home/home-rows';
import { SummaryRow } from '@/components/home/summary-row';
import { useTabBarSpace } from '@/components/ui/floating-tab-bar';
import { Icon } from '@/components/ui/icon';
import { ScreenTitle } from '@/components/ui/screen-title';
import { TextTabs } from '@/components/ui/text-tabs';
import { SCRIM, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useHomeFeed, type HomeItem } from '@/hooks/use-home-feed';
import { useOpenArticle } from '@/hooks/use-open-article';
import { useTheme } from '@/hooks/use-theme';
import { cityBlock } from '@/lib/city-rules';
import { refreshCityNews, useCityNews, useCityOwner, useLoadCityNews } from '@/lib/city-store';
import { layoutRows, type LayoutRow } from '@/lib/feed-layout';
import { HOME_TABS, type HomeTab } from '@/lib/home-feed-rules';
import { refreshHomeHeader, useHomeHeader, useLoadHomeHeader } from '@/lib/home-store';
import { openUrl } from '@/lib/open-url';
import { connection } from '@/lib/supabase';
import { markArticleRead, useReadIds } from '@/lib/read-store';
import { useAuth } from '@/providers/auth-provider';

const SEARCH_SIZE = 48;
/** Telefon yazısı bundan büyükse haberler tek sütun */
const LARGE_TEXT = 1.2;
/** Yazı sekmelerinin yüksekliği ve altındaki boşluk */
const TABS_HEIGHT = 60;
const EMPTY_TEXT = 'Bu bölümde şu an haber yok. Yeni haberler geldikçe burada görünecek.';

export default function BugunScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const insets = useSafeAreaInsets();
  const tabBarSpace = useTabBarSpace();
  const { fontScale, height: windowHeight } = useWindowDimensions();
  const isFocused = useIsFocused();
  const { session, profile, welcoming } = useAuth();
  const userId = session?.user.id ?? null;
  // Üst bölüm (manşet, hava, kurlar) listeden bağımsız yüklenir: hatası haberleri engellemez
  useLoadHomeHeader();
  const { header: home, loading: homeLoading } = useHomeHeader();
  // Şehir bölümü de bağımsızdır; Bildirim ayarları'nda şehir haberleri kapalıysa hiç istenmez
  const showCity = !!profile && profile.city_mode !== 'off';
  const cityOwner = useCityOwner();
  useLoadCityNews(showCity);
  const { news: cityNews, latestTitles } = useCityNews();
  const block = showCity ? cityBlock(cityNews, latestTitles) : null;
  const readIds = useReadIds(userId);
  // "3 saatten eski" hesabının saati; her yenilemede güncellenir
  const [now, setNow] = useState(() => Date.now());
  const refreshHeader = () => {
    setNow(Date.now());
    if (userId) refreshHomeHeader(userId);
    if (showCity) refreshCityNews(cityOwner);
  };
  const listRef = useRef<FlatList<LayoutRow<HomeItem>>>(null);
  // Seçim yalnızca bellekte: uygulama yeniden açılınca Karışık
  const [tab, setTab] = useState<HomeTab>('karisik');
  const feed = useHomeFeed(tab);
  // Seçili "Bugün" sekmesine tekrar dokununca liste başa döner
  useScrollToTop(listRef);
  const openArticle = useOpenArticle(feed.markAsRead);

  const headlines = home?.headlines ?? [];
  const [storedIndex, setIndex] = useState(0);
  // Yenileme olay sayısını azaltmış olabilir
  const index = Math.min(storedIndex, Math.max(0, headlines.length - 1));
  const [missingImages, setMissingImages] = useState<ReadonlySet<string>>(() => new Set());
  const heroImage = headlines[index]?.imageUrl ?? null;
  const hasHeroImage = heroImage !== null && !missingImages.has(heroImage);

  // Durum çubuğu şu an manşet görselinin üstünde mi
  const [atTop, setAtTop] = useState(true);
  const paperFrom = HERO_IMAGE_HEIGHT - HERO_OVERLAP - insets.top;
  const scrollY = useRef(0);
  const [headerHeight, setHeaderHeight] = useState(0);
  // Sekmeler hâlâ görünüyorsa kullanıcı listeye inmemiştir: liste değişse de okuduğu yer bozulmaz
  const beforeList = () => scrollY.current < Math.max(paperFrom, headerHeight - TABS_HEIGHT);

  // Uygulama öne gelince eskimiş sayfa sessizce yenilenir. Kullanıcı aşağıdaysa hiçbir şey değişmez;
  // sayfanın başına dönünce yenilenir.
  const pendingCheck = useRef(false);
  const refreshIfStale = () => {
    if (!isFocused || scrollY.current >= paperFrom) return;
    pendingCheck.current = false;
    if (feed.refreshIfStale(beforeList)) refreshHeader();
  };
  const refreshIfStaleRef = useRef(refreshIfStale);
  useEffect(() => {
    refreshIfStaleRef.current = refreshIfStale;
  });
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      pendingCheck.current = true;
      refreshIfStaleRef.current();
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (isFocused && pendingCheck.current) refreshIfStaleRef.current();
  }, [isFocused]);
  // Bellekteki liste hemen görünür, eskimişse arkada yenilenir
  const { refreshIfStale: refreshListIfStale, reconnect } = feed;
  const beforeListRef = useRef(beforeList);
  useEffect(() => {
    beforeListRef.current = beforeList;
  });
  useEffect(() => {
    refreshListIfStale(() => beforeListRef.current());
  }, [refreshListIfStale]);
  useEffect(() => connection.onReconnect(() => reconnect(() => beforeListRef.current())), [reconnect]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    scrollY.current = y;
    setAtTop(y > -12 && y < paperFrom);
    // Yenisi geldiğinde kullanıcı listenin içindeyse başa dönünce konur. Hata sonrası her kaydırmada yeniden denenmez.
    const waiting = feed.outdated && !feed.offline && !feed.firstPageError;
    if (pendingCheck.current || waiting) refreshIfStale();
  };
  const overImage = atTop && hasHeroImage;

  function openAndMark(item: { id: string; url: string }, readOnServer: boolean) {
    if (userId) markArticleRead(userId, item.id, readOnServer);
    openUrl(item.url);
  }

  const refreshAll = () => {
    refreshHeader();
    feed.refresh();
  };
  const retryAll = () => {
    refreshHeader();
    feed.retry();
  };

  const singleColumn = fontScale > LARGE_TEXT;
  const rows = useMemo(
    () => layoutRows(feed.items, { hasMore: feed.hasMore, singleColumn }),
    [feed.items, feed.hasMore, singleColumn],
  );
  const showCategory = tab === 'karisik';
  const renderRow = useCallback(
    ({ item: row, index: position }: { item: LayoutRow<HomeItem>; index: number }) =>
      row.kind === 'pair' ? (
        <HomePair left={row.left} right={row.right} showCategory={showCategory} onPress={openArticle} />
      ) : (
        <HomeSingle
          item={row.item}
          big={row.kind === 'big'}
          first={position === 0}
          showCategory={showCategory}
          onPress={openArticle}
        />
      ),
    [openArticle, showCategory],
  );

  const hasItems = feed.items.length > 0;
  const searchTop = insets.top + 9;

  const header = (
    <View style={styles.header} onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}>
      {headlines.length > 0 ? (
        <Headlines
          headlines={headlines}
          readIds={readIds}
          index={index}
          onIndexChange={setIndex}
          topSpace={searchTop + SEARCH_SIZE + Spacing.three}
          missingImages={missingImages}
          onImageMissing={(url) => setMissingImages((prev) => new Set(prev).add(url))}
          onOpen={(item) => openAndMark(item, item.isRead)}
          onOpenChannel={(channel) => openAndMark(channel, false)}
        />
      ) : !home && homeLoading ? (
        <View style={[styles.placeholder, { backgroundColor: theme.surface }]} />
      ) : (
        // Arama düğmesiyle ortalı: başlık 46, düğme 48 yüksek
        <View style={[styles.title, { paddingTop: searchTop + 1 }]}>
          <ScreenTitle title="Bugün" reserved={SEARCH_SIZE + Spacing.three} />
        </View>
      )}
      {feed.offline && hasItems ? <OfflineBanner takenAt={feed.loadedAt} /> : null}
      {home ? <SummaryRow header={home} now={now} /> : null}
      {block ? <CityBlock block={block} /> : null}
      <TextTabs items={HOME_TABS} value={tab} onChange={setTab} />
      {feed.firstPageError && !feed.offline && hasItems ? <FeedInlineError onRetry={retryAll} /> : null}
    </View>
  );

  const empty = (
    <View style={styles.empty}>
      {feed.initialLoading ? (
        <FeedSkeleton layout="home" category={showCategory} />
      ) : feed.offline ? (
        <OfflineEmpty onRetry={retryAll} />
      ) : feed.firstPageError ? (
        <FeedError onRetry={retryAll} />
      ) : (
        <FeedMessage text={EMPTY_TEXT} />
      )}
    </View>
  );

  const footer = feed.loadingMore ? (
    <FeedFooterLoading />
  ) : feed.loadMoreError ? (
    <FeedInlineError onRetry={feed.retry} />
  ) : undefined;

  return (
    <View style={[styles.fill, { backgroundColor: theme.background }]}>
      {isFocused ? <StatusBar style={overImage || welcoming || scheme === 'dark' ? 'light' : 'dark'} /> : null}
      <FlatList
        ref={listRef}
        data={rows}
        keyExtractor={(row) => row.key}
        renderItem={renderRow}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        refreshControl={
          <RefreshControl
            refreshing={feed.refreshing}
            onRefresh={refreshAll}
            progressViewOffset={insets.top}
            tintColor={theme.textSecondary}
          />
        }
        onScroll={onScroll}
        scrollEventThrottle={16}
        onEndReached={feed.loadMore}
        onEndReachedThreshold={0.5}
        // Görsel durum çubuğunun altına kadar uzanır
        contentInsetAdjustmentBehavior="never"
        // Kısa ya da yüklenen listede de sekmelerin altında bir ekran yer kalır: sekme değişince sayfa sıçramaz
        contentContainerStyle={{ paddingBottom: tabBarSpace, minHeight: headerHeight + windowHeight }}
      />
      {/* Durum çubuğunun arkası: görselin üstünde hafif karartma, kaydırınca kağıt */}
      <View
        style={[
          styles.statusBar,
          overImage
            ? { height: insets.top + Spacing.four, backgroundImage: `linear-gradient(to bottom, ${SCRIM[0]}, ${SCRIM[1]})` }
            : { height: insets.top, backgroundColor: theme.background },
        ]}
      />
      <SearchButton top={searchTop} />
    </View>
  );
}

/** Sağ üstte sabit duran arama düğmesi (navigate: hızlı çift dokunuşta iki sayfa açılmaz) */
function SearchButton({ top }: { top: number }) {
  const theme = useTheme();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Haberlerde ara"
      onPress={() => router.navigate('/arama')}
      style={({ pressed }) => [styles.search, { top, backgroundColor: pressed ? theme.surface : theme.background }]}>
      <Icon name="magnifyingglass" size={21} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  empty: { minHeight: 240 },
  header: { paddingBottom: 12 },
  placeholder: { height: HERO_IMAGE_HEIGHT },
  title: { paddingHorizontal: Spacing.four },
  statusBar: { position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'none' },
  search: {
    position: 'absolute',
    right: Spacing.four,
    width: SEARCH_SIZE,
    height: SEARCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
