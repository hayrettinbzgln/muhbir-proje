import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ArticleImage } from '@/components/feed/article-image';
import { ArticlePressable } from '@/components/feed/article-pressable';
import { SaveButton } from '@/components/feed/save-button';
import { ThemedText } from '@/components/themed-text';
import { ArticleLogo } from '@/components/ui/source-logo';
import { Spacing } from '@/constants/theme';
import type { SavableArticle } from '@/hooks/use-saved';
import { useTheme } from '@/hooks/use-theme';

type NewsRowProps = {
  article: SavableArticle;
  /** big: Newsreader başlık ve kenara taşan büyük görsel · row: tek sütun satır · cell: iki sütunlu çiftin yarısı */
  variant: 'big' | 'row' | 'cell';
  /** Görünen zaman ("12 dk önce") */
  time: string;
  read?: boolean;
  summary?: string | null;
  /** Başlığın üstünde yeşil satır ("Spor") */
  category?: string | null;
  /** Kategorisi olmasa da satırın yerini ayırır: yan yana iki başlık aynı hizada başlasın */
  reserveCategory?: boolean;
  keywords?: readonly string[];
  onPress: () => void;
};

/** Haberin bütün listelerdeki ortak çizimi. Başlık hiçbir zaman kesilmez. */
export function NewsRow({
  article,
  variant,
  time,
  read = false,
  summary,
  category,
  reserveCategory = false,
  keywords = [],
  onPress,
}: NewsRowProps) {
  const { title, url } = article;
  const source = article.source_name ?? '';
  const meta = [source, time].filter(Boolean).join(', ');

  return (
    <View style={variant === 'cell' && styles.cell}>
      <ArticlePressable
        article={article}
        accessibilityLabel={[category, title, meta, read ? 'Okundu' : null].filter(Boolean).join('. ')}
        onPress={onPress}
        style={({ pressed }) => [styles.press, pressed && styles.pressed]}>
        <View style={styles.row}>
          <View style={styles.texts}>
            <View style={styles.headline}>
              {category || reserveCategory ? (
                <ThemedText type="smallBold" themeColor={read ? 'textSecondary' : 'accent'} style={styles.category}>
                  {category || ' '}
                </ThemedText>
              ) : null}
              <ThemedText
                type={variant === 'big' ? 'heading' : variant === 'cell' ? 'bold' : 'medium'}
                // Okunan haber silikleşir ama okunaklı kalır
                themeColor={read ? 'textSecondary' : 'text'}
                style={variant !== 'big' && styles.title}>
                {title}
              </ThemedText>
            </View>
            {summary ? (
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                {summary}
              </ThemedText>
            ) : null}
            {keywords.length > 0 ? (
              <ThemedText type="smallBold" themeColor="accent">
                {keywords.join(', ')}
              </ThemedText>
            ) : null}
          </View>
          {variant === 'cell' ? null : (
            <ArticleImage key={url} url={article.image_url} style={variant === 'big' ? styles.bigImage : styles.image} />
          )}
        </View>
        <View style={styles.meta}>
          <ArticleLogo name={source} url={url} size={28} />
          <ThemedText type="meta" themeColor="textSecondary" style={styles.metaText}>
            {variant === 'cell' ? time : meta}
          </ThemedText>
        </View>
      </ArticlePressable>
      {/* Satırın kardeşi: dokunuşu haberi açmaz ve ekran okuyucu ayrı bir düğme olarak görür */}
      <SaveButton
        id={article.id}
        url={url}
        title={title}
        source_name={article.source_name}
        image_url={article.image_url}
        style={styles.save}
      />
    </View>
  );
}

/** Tek sütunlu listelerde satırların arasındaki çizgi ve boşluklar */
export function NewsRowFrame({ first = false, children }: { first?: boolean; children: ReactNode }) {
  const theme = useTheme();
  return <View style={[styles.frame, !first && { borderTopWidth: 1, borderTopColor: theme.line }]}>{children}</View>;
}

/** Yükleme taslağı da bu ölçüleri kullanır (feed-skeleton.tsx) */
export { styles as newsRowStyles };

const styles = StyleSheet.create({
  frame: { marginHorizontal: Spacing.four, paddingTop: 18, paddingBottom: 10 },
  cell: { flex: 1 },
  press: { flexGrow: 1, justifyContent: 'space-between', gap: Spacing.two },
  pressed: { opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  texts: { flex: 1, gap: Spacing.two },
  headline: { gap: 5 },
  category: { fontSize: 13, lineHeight: 18 },
  title: { fontSize: 17, lineHeight: 23 },
  image: { width: 88, height: 88 },
  // Sağ kenara kadar uzanır
  bigImage: { width: 116, height: 146, marginRight: -Spacing.four },
  // Sağda kaydet düğmesine yer
  meta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44, paddingRight: 36 },
  metaText: { flex: 1 },
  save: { position: 'absolute', right: -12, bottom: 0 },
});
