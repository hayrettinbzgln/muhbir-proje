import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { SHEET_SCRIM, Spacing } from '@/constants/theme';
import { useIsSaved, type SavableArticle } from '@/hooks/use-saved';
import { useTheme } from '@/hooks/use-theme';
import { saveArticle, setArticleMenu, shareArticle } from '@/lib/article-menu-store';

const OPEN_MS = 260;
const CLOSE_MS = 180;

/** Habere basılı tutunca alttan çıkan menü. Kök düzende bir kez durur (openArticleMenu açar). */
export function ArticleMenu() {
  const [article, setArticle] = useState<SavableArticle | null>(null);
  const [visible, setVisible] = useState(false);
  // Seçilen iş menü tamamen kapanınca yapılır: iOS açık pencerenin üstünde paylaşma penceresi açmaz
  const chosen = useRef<(() => void) | null>(null);
  const runChosen = () => {
    const task = chosen.current;
    chosen.current = null;
    task?.();
  };

  useEffect(() => {
    setArticleMenu((next) => {
      chosen.current = null;
      setArticle(next);
      setVisible(true);
    });
    return () => setArticleMenu(null);
  }, []);

  function hide(task: (() => void) | null) {
    chosen.current = task;
    setVisible(false);
    // onDismiss yalnızca iOS'ta gelir
    if (Platform.OS !== 'ios') runChosen();
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onDismiss={runChosen}
      onRequestClose={() => hide(null)}>
      {article ? <Sheet article={article} onHide={hide} /> : null}
    </Modal>
  );
}

type SheetProps = { article: SavableArticle; onHide: (task: (() => void) | null) => void };

function Sheet({ article, onHide }: SheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const still = useReducedMotion();
  const saved = useIsSaved(article.url);
  const progress = useSharedValue(0);
  const closing = useRef(false);

  useEffect(() => {
    // "Hareketi azalt" açıkken de solma kalır, kayma kalkar
    progress.set(withTiming(1, { duration: OPEN_MS, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.Never }));
  }, [progress]);

  const backdrop = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const panel = useAnimatedStyle(() =>
    still
      ? { opacity: progress.get(), transform: [{ translateY: 0 }] }
      : { opacity: 1, transform: [{ translateY: interpolate(progress.get(), [0, 1], [height, 0]) }] },
  );

  function close(task: (() => void) | null) {
    if (closing.current) return;
    closing.current = true;
    progress.set(withTiming(0, { duration: CLOSE_MS, easing: Easing.in(Easing.cubic), reduceMotion: ReduceMotion.Never }));
    setTimeout(() => onHide(task), CLOSE_MS);
  }

  return (
    <View style={styles.fill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: SHEET_SCRIM }, backdrop]}>
        {/* Ekran okuyucuda "Vazgeç" aynı işi görür */}
        <Pressable accessible={false} aria-hidden tabIndex={-1} style={styles.fill} onPress={() => close(null)} />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        onAccessibilityEscape={() => close(null)}
        style={[styles.panel, { backgroundColor: theme.background, maxHeight: height - insets.top - Spacing.four }, panel]}>
        {/* Büyük yazıda ve çok uzun başlıkta kayar */}
        <ScrollView
          bounces={false}
          contentContainerStyle={[styles.content, { paddingBottom: Math.max(34, insets.bottom + Spacing.two) }]}>
          <ThemedText type="name" accessibilityRole="header" style={styles.title}>
            {article.title}
          </ThemedText>
          {article.source_name ? (
            <ThemedText type="meta" themeColor="textSecondary" style={styles.source}>
              {article.source_name}
            </ThemedText>
          ) : null}
          <View style={styles.actions}>
            <Action title="Paylaş" onPress={() => close(() => shareArticle(article))} />
            <Action title={saved ? 'Kayıttan çıkar' : 'Kaydet'} onPress={() => close(() => saveArticle(article))} />
            <Action title="Vazgeç" quiet onPress={() => close(null)} />
          </View>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function Action({ title, quiet = false, onPress }: { title: string; quiet?: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.action, { borderTopColor: theme.line }, pressed && { backgroundColor: theme.surface }]}>
      <ThemedText type="medium" themeColor={quiet ? 'textSecondary' : 'text'} style={styles.actionText}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  panel: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  content: { paddingTop: Spacing.four, paddingHorizontal: Spacing.four },
  title: { fontSize: 22, lineHeight: 27 },
  source: { marginTop: 6 },
  actions: { marginTop: 14 },
  action: { minHeight: 52, borderTopWidth: 1, justifyContent: 'center', paddingVertical: Spacing.two },
  actionText: { fontSize: 17, lineHeight: 23 },
});
