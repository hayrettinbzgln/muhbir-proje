import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ArticlePressable } from '@/components/feed/article-pressable';
import { ThemedText } from '@/components/themed-text';
import { ArticleLogo } from '@/components/ui/source-logo';
import { TextButton } from '@/components/ui/text-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { countSize, type OverviewArticle, type OverviewItem } from '@/lib/keyword-overview-rules';

type KeywordRowProps = {
  item: OverviewItem;
  open: boolean;
  readIds: ReadonlySet<string>;
  onToggle: (keywordId: string) => void;
  onOpenArticle: (article: OverviewArticle) => void;
  onSeeAll: (item: OverviewItem) => void;
};

/** Takip edilen kelime: solda son 24 saatin haber sayısı, sağda kelime ve en yeni başlık. Dokununca son 3 haber açılır. */
export const KeywordRow = memo(function KeywordRow(props: KeywordRowProps) {
  const { item, open, readIds, onToggle, onOpenArticle, onSeeAll } = props;
  const theme = useTheme();
  const quiet = item.count === 0;
  const newest = quiet ? 'Son 24 saatte haber yok' : (item.articles[0]?.title ?? '');

  return (
    <View style={[styles.wrap, { borderTopColor: theme.line }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          quiet ? `${item.term}. ${newest}` : `${item.term}, son 24 saatte ${item.count} haber. En yenisi: ${newest}`
        }
        accessibilityState={{ expanded: open }}
        onPress={() => onToggle(item.keywordId)}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <ThemedText
          type="number"
          allowFontScaling={false}
          themeColor={quiet ? 'textSecondary' : 'accent'}
          style={[styles.count, countSize(item.count)]}>
          {item.count}
        </ThemedText>
        <View style={styles.texts}>
          <ThemedText type="heading" themeColor={quiet ? 'textSecondary' : 'text'}>
            {item.term}
          </ThemedText>
          {open && !quiet ? null : <ThemedText themeColor={quiet ? 'textSecondary' : 'text'}>{newest}</ThemedText>}
        </View>
      </Pressable>
      {open ? (
        <View style={styles.news}>
          {item.articles.map((article) => {
            const read = article.isRead || readIds.has(article.id);
            return (
              <ArticlePressable
                key={article.id}
                article={{
                  id: article.id,
                  url: article.url,
                  title: article.title,
                  source_name: article.sourceName,
                  image_url: null,
                }}
                accessibilityLabel={`${article.title}. ${article.sourceName}${read ? '. Okundu' : ''}`}
                onPress={() => onOpenArticle(article)}
                style={({ pressed }) => [styles.article, pressed && styles.pressed]}>
                <ArticleLogo name={article.sourceName} url={article.url} size={28} />
                <ThemedText themeColor={read ? 'textSecondary' : 'text'} style={styles.articleTitle}>
                  {article.title}
                </ThemedText>
              </ArticlePressable>
            );
          })}
          <TextButton title="Hepsini gör" onPress={() => onSeeAll(item)} />
        </View>
      ) : null}
    </View>
  );
});

const COUNT_WIDTH = 92;

const styles = StyleSheet.create({
  wrap: { marginHorizontal: Spacing.four, borderTopWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: Spacing.three },
  // Satır aralığı dar olan büyük rakamın üstü kesilmesin
  count: { width: COUNT_WIDTH, paddingTop: 6, marginTop: -6 },
  texts: { flex: 1, gap: 5 },
  news: { paddingLeft: COUNT_WIDTH, paddingBottom: 12 },
  article: { flexDirection: 'row', gap: 12, minHeight: 44, paddingBottom: 14 },
  articleTitle: { flex: 1 },
  pressed: { opacity: 0.6 },
});
