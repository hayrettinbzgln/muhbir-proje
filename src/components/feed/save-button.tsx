import { memo } from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { useIsSaved, type SavableArticle } from '@/hooks/use-saved';
import { saveArticle } from '@/lib/article-menu-store';

type SaveButtonProps = SavableArticle & { style?: StyleProp<ViewStyle> };

/** Kaydet / kayıttan çıkar simgesi. Yalnızca bu haberin durumu değişince yeniden çizilir. */
export const SaveButton = memo(function SaveButton({ style, ...article }: SaveButtonProps) {
  const saved = useIsSaved(article.url);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={saved ? 'Kayıttan çıkar' : 'Kaydet'}
      onPress={() => saveArticle(article)}
      style={({ pressed }) => [styles.button, style, pressed && styles.pressed]}>
      <Icon name={saved ? 'bookmark.fill' : 'bookmark'} size={20} color={saved ? 'accent' : 'textSecondary'} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
