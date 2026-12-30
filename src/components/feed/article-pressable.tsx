import { Pressable, type PressableProps } from 'react-native';

import { useIsSaved, type SavableArticle } from '@/hooks/use-saved';
import { openArticleMenu, saveArticle, shareArticle } from '@/lib/article-menu-store';

type ArticlePressableProps = Omit<PressableProps, 'onLongPress' | 'accessibilityRole'> & { article: SavableArticle };

/** Haber satırı: dokununca haber (onPress), basılı tutunca paylaşma menüsü. Ekran okuyucuda ikisi de satırın işlemidir. */
export function ArticlePressable({ article, ...rest }: ArticlePressableProps) {
  const saved = useIsSaved(article.url);
  return (
    <Pressable
      {...rest}
      accessibilityRole="button"
      onLongPress={() => openArticleMenu(article)}
      accessibilityActions={[
        { name: 'share', label: 'Paylaş' },
        { name: 'save', label: saved ? 'Kayıttan çıkar' : 'Kaydet' },
      ]}
      onAccessibilityAction={({ nativeEvent: { actionName } }) => {
        if (actionName === 'share') shareArticle(article);
        if (actionName === 'save') saveArticle(article);
      }}
    />
  );
}
