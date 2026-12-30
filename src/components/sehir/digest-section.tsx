import { StyleSheet, View } from 'react-native';

import { ArticlePressable } from '@/components/feed/article-pressable';
import { ThemedText } from '@/components/themed-text';
import { ArticleLogo } from '@/components/ui/source-logo';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { digestNews, digestParagraph, digestTitle, type CityDigest, type DigestNews } from '@/lib/city-rules';
import { formatRelativeTime } from '@/lib/relative-time';

type DigestSectionProps = {
  digest: CityDigest;
  readIds: ReadonlySet<string>;
  onOpen: (news: DigestNews) => void;
};

/** /sehir ekranındaki günün özeti: tek paragraf ve dayandığı haberler. Yedek özette (yapay zekasız) yalnızca başlık listesi. */
export function DigestSection({ digest, readIds, onOpen }: DigestSectionProps) {
  const theme = useTheme();
  return (
    <View>
      <ThemedText type="name" accessibilityRole="header" style={styles.title}>
        {digestTitle(digest)}
      </ThemedText>
      {digest.byModel ? (
        <>
          <ThemedText selectable style={styles.paragraph}>
            {digestParagraph(digest)}
          </ThemedText>
          <ThemedText type="meta" themeColor="textSecondary" style={styles.note}>
            Özet yapay zekayla hazırlanır, haberin aslı kaynağındadır.
          </ThemedText>
          <ThemedText type="bold" accessibilityRole="header" style={styles.newsTitle}>
            Özetteki haberler
          </ThemedText>
        </>
      ) : null}
      {digestNews(digest).map((news) => {
        const read = news.isRead || readIds.has(news.articleId);
        const meta = [news.sourceName, formatRelativeTime(news.at)].filter(Boolean).join(', ');
        return (
          <ArticlePressable
            key={news.articleId}
            article={{ id: news.articleId, url: news.url, title: news.title, source_name: news.sourceName, image_url: null }}
            accessibilityLabel={[news.title, meta, read ? 'Okundu' : null].filter(Boolean).join('. ')}
            onPress={() => onOpen(news)}
            style={({ pressed }) => [styles.item, { borderTopColor: theme.line }, pressed && styles.pressed]}>
            <ThemedText type="medium" themeColor={read ? 'textSecondary' : 'text'} style={styles.text}>
              {news.title}
            </ThemedText>
            <View style={styles.meta}>
              <ArticleLogo name={news.sourceName} url={news.url} size={28} />
              <ThemedText type="meta" themeColor="textSecondary" style={styles.metaText}>
                {meta}
              </ThemedText>
            </View>
          </ArticlePressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { paddingBottom: 14 },
  paragraph: { fontSize: 17, lineHeight: 26 },
  note: { paddingTop: Spacing.two },
  newsTitle: { paddingTop: Spacing.four, paddingBottom: 10 },
  item: { borderTopWidth: 1, paddingVertical: 14, gap: 10 },
  text: { fontSize: 17, lineHeight: 23 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  metaText: { flex: 1 },
  pressed: { opacity: 0.6 },
});
