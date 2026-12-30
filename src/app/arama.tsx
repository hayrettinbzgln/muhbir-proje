// Arama ekranı: üstte sabit arama kutusu, altında sonuç listesi.
// Veri ve durumlar use-search'te; burada yalnızca çizim ve dokunma var.
import { useNavigation, type NativeStackNavigationProp } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { FlatList, Keyboard, StyleSheet, TextInput, View } from 'react-native';

import { ArticleCard } from '@/components/feed/article-card';
import { FeedSkeleton } from '@/components/feed/feed-skeleton';
import {
  FeedError,
  FeedFooterLoading,
  FeedInlineError,
  FeedMessage,
} from '@/components/feed/feed-states';
import { EmptyState } from '@/components/ui/empty-state';
import { font } from '@/constants/fonts';
import { Spacing } from '@/constants/theme';
import { type FeedItem } from '@/hooks/use-feed';
import { useSearch } from '@/hooks/use-search';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { openUrl } from '@/lib/open-url';
import { SEARCH_MAX_LENGTH } from '@/lib/search-rules';

function noop() {}

export default function AramaScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const [text, setText] = useState('');
  const search = useSearch(text);
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  // Klavye yalnızca ekran açılış animasyonu bitince, bir kez açılır (A26).
  // Tarayıcıdan dönüşte geçiş olayı gelmez; gelse bile bayrak ikinci odaklanmayı engeller.
  useEffect(() => {
    let focused = false;
    return navigation.addListener('transitionEnd', (e) => {
      if (focused || e.data.closing) return;
      focused = true;
      inputRef.current?.focus();
    });
  }, [navigation]);
  const { markAsRead, status } = search;

  // Önce klavye kapanır, sonra okundu işaretlenir, sonra haber uygulama içi tarayıcıda açılır
  const openArticle = useCallback(
    (item: FeedItem) => {
      Keyboard.dismiss();
      markAsRead(item.id);
      openUrl(item.url);
    },
    [markAsRead],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: FeedItem; index: number }) => (
      <ArticleCard item={item} first={index === 0} onPress={openArticle} />
    ),
    [openArticle],
  );

  const hasItems = search.items.length > 0;

  // Sabit başlık: arka planı opak, kayan liste arkadan görünmesin
  const header = (
    <View style={{ backgroundColor: theme.background }}>
      <View style={styles.search}>
        <TextInput
          keyboardAppearance={scheme === 'dark' ? 'dark' : 'light'}
          ref={inputRef}
          value={text}
          onChangeText={setText}
          placeholder="Haberlerde ara"
          placeholderTextColor={theme.textSecondary}
          selectionColor={theme.accent}
          maxFontSizeMultiplier={1.6}
          style={[styles.input, font('regular'), { borderBottomColor: theme.text, color: theme.text }]}
          maxLength={SEARCH_MAX_LENGTH}
          returnKeyType="search"
          clearButtonMode="while-editing"
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={search.submit}
          accessibilityLabel="Haberlerde ara"
        />
      </View>
      {search.refreshError && hasItems ? (
        <FeedInlineError onRetry={search.retry} />
      ) : null}
    </View>
  );

  let empty;
  switch (status) {
    case 'idle':
      empty = <FeedMessage text="Haberlerde aramak için bir kelime yaz." />;
      break;
    case 'too_short':
      empty = <FeedMessage text="En az 2 harfli bir kelime yaz." />;
      break;
    case 'error':
      empty = <FeedError onRetry={search.retry} />;
      break;
    case 'ready':
      empty = (
        <EmptyState
          pose="soru"
          title="Haber bulunamadı"
          text={`“${search.activeQuery}” için son 14 günün haberlerinde arandı.`}
        />
      );
      break;
    default:
      // pending (liste boşken) ve loading
      empty = <FeedSkeleton layout="list" />;
  }

  const footer = search.loadingMore ? (
    <FeedFooterLoading />
  ) : search.loadMoreError ? (
    <FeedInlineError onRetry={search.retry} />
  ) : undefined;

  // Çekip yenileme yalnızca sonuç gelmişken çalışır (A22). RefreshControl her durumda verilir:
  // iOS'ta ScrollView'un alt öğe sırası değişirse içerik, yani arama kutusu, yeniden oluşur (A25).
  const ready = status === 'ready';
  const refreshProps = {
    refreshing: ready && search.refreshing,
    onRefresh: ready ? search.refresh : noop,
  };

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      data={search.items}
      keyExtractor={(item) => item.id}
      renderItem={renderItem}
      ListHeaderComponent={header}
      stickyHeaderIndices={[0]}
      ListEmptyComponent={empty}
      ListFooterComponent={footer}
      onEndReached={search.loadMore}
      onEndReachedThreshold={0.5}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
      {...refreshProps}
    />
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingBottom: Spacing.five },
  search: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
  },
  input: { minHeight: 48, borderBottomWidth: 2, paddingHorizontal: 0, fontSize: 18 },
});
