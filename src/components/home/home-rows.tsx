import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { NewsRow, NewsRowFrame } from '@/components/feed/news-row';
import type { HomeItem } from '@/hooks/use-home-feed';
import { useTheme } from '@/hooks/use-theme';
import { categoryLabel } from '@/lib/home-feed-rules';
import { formatLongRelativeTime, formatShortRelativeTime } from '@/lib/relative-time';

type OpenArticle = (item: HomeItem) => void;

/** Kategori yalnızca Karışık'ta yazılır; öbür sekmelerde zaten sekmenin adıdır */
type Common = { showCategory: boolean; onPress: OpenArticle };

type SingleProps = Common & { item: HomeItem; big: boolean; first: boolean };

/** Bugün'de tek başına duran haber: büyük (Newsreader başlık, kenara taşan görsel) ya da tek sütun satır. */
export const HomeSingle = memo(function HomeSingle({ item, big, first, showCategory, onPress }: SingleProps) {
  return (
    <NewsRowFrame first={first}>
      <NewsRow
        article={item}
        variant={big ? 'big' : 'row'}
        time={formatLongRelativeTime(item.sort_at)}
        category={showCategory ? categoryLabel(item.category) : null}
        read={item.is_read}
        onPress={() => onPress(item)}
      />
    </NewsRowFrame>
  );
});

type PairProps = Common & { left: HomeItem; right: HomeItem };

/** Yan yana iki kısa başlık, arada ince çizgi. */
export const HomePair = memo(function HomePair({ left, right, showCategory, onPress }: PairProps) {
  const theme = useTheme();
  const cell = (item: HomeItem) => (
    <NewsRow
      article={item}
      variant="cell"
      // Dar sütunda "23 dk" ortadan bölünmesin
      time={formatShortRelativeTime(item.sort_at).replaceAll(' ', '\u00a0')}
      category={showCategory ? categoryLabel(item.category) : null}
      reserveCategory={showCategory && [left, right].some((other) => categoryLabel(other.category))}
      read={item.is_read}
      onPress={() => onPress(item)}
    />
  );
  return (
    <NewsRowFrame>
      <View style={styles.pair}>
        {cell(left)}
        <View style={[styles.divider, { backgroundColor: theme.line }]} />
        {cell(right)}
      </View>
    </NewsRowFrame>
  );
});

const styles = StyleSheet.create({
  pair: { flexDirection: 'row' },
  divider: { width: 1, marginHorizontal: 15.5 },
});
