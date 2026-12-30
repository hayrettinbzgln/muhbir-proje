import { useScrollToTop } from 'expo-router';
import { useRef, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTabBarSpace } from '@/components/ui/floating-tab-bar';
import { ScreenTitle } from '@/components/ui/screen-title';
import { Spacing, TITLE_TOP } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Sekme ekranının zemini (Takip, Bildirimler, Kaydedilenler, Profil). İçine liste ya da TabScroll konur. */
export function TabScreen({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <SafeAreaView edges={['top']} style={[styles.fill, { backgroundColor: theme.background }]}>
      {children}
    </SafeAreaView>
  );
}

type TabTitleProps = {
  title: string;
  /** Sağdaki düğme ve kapladığı genişlik */
  action?: ReactNode;
  reserved?: number;
};

/** Sekme ekranının büyük başlığı: dört sekmede aynı yerde, aynı boşluklarla. */
export function TabTitle({ title, action, reserved }: TabTitleProps) {
  return (
    <View style={styles.title}>
      <ScreenTitle title={title} reserved={reserved} />
      {action}
    </View>
  );
}

/** Liste olmayan sekme ekranı: başlık ve altında kayan içerik. */
export function TabScroll({ title, children }: { title: string; children: ReactNode }) {
  const bottomSpace = useTabBarSpace();
  const scrollRef = useRef<ScrollViewInstance>(null);
  // Seçili sekmeye tekrar dokununca başa döner
  useScrollToTop(scrollRef);

  return (
    <TabScreen>
      <ScrollView ref={scrollRef} contentContainerStyle={{ paddingBottom: bottomSpace }}>
        <TabTitle title={title} />
        <View style={styles.body}>{children}</View>
      </ScrollView>
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  title: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingTop: TITLE_TOP,
    paddingBottom: 10,
  },
  body: { paddingHorizontal: Spacing.four },
});
