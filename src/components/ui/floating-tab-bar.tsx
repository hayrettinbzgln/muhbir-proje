import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Icon, type IconName } from '@/components/ui/icon';
import { font } from '@/constants/fonts';
import { Spacing, TAB_BAR_SHADOW, TabBar } from '@/constants/theme';
import { useKeyboardVisible } from '@/hooks/use-keyboard-visible';
import { useTheme } from '@/hooks/use-theme';
import { badgeText } from '@/lib/notification-rules';
import { useNotifications } from '@/lib/notification-store';

const ICONS: Record<string, IconName> = {
  index: 'house',
  takip: 'star',
  bildirimler: 'bell',
  kaydedilenler: 'bookmark',
  profil: 'person',
};

/** Menünün ekranın altından uzaklığı (iPhone 13'te 24) */
const bottomOffset = (insetBottom: number) => Math.max(insetBottom - 10, Spacing.three);

/** Sekme ekranlarının altında bırakılacak boşluk: son satır menünün altında kalmasın. */
export function useTabBarSpace(): number {
  return bottomOffset(useSafeAreaInsets().bottom) + TabBar.height + Spacing.four;
}

/** Yüzen alt menü. Seçili sekmeye yeniden dokununca da olay yayılır; ekranlar listeyi başa alır (useScrollToTop). */
export function FloatingTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const { unread } = useNotifications();
  if (keyboardVisible) return null;

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        { bottom: bottomOffset(bottom), backgroundColor: theme.background, borderColor: theme.line },
      ]}>
      {state.routes.map((route, index) => {
        const focused = index === state.index;
        const label = descriptors[route.key].options.title ?? route.name;
        const badge = route.name === 'bildirimler' ? badgeText(unread) : null;
        const spoken = badge ? `${label}, ${unread} okunmamış` : label;
        const color = focused ? 'accent' : 'textSecondary';
        const press = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        };
        return (
          <Pressable
            key={route.key}
            // iOS'ta "sekme" rolü yok: düğme olarak okunur, adında sekme olduğu söylenir
            accessibilityRole={Platform.OS === 'ios' ? 'button' : 'tab'}
            accessibilityLabel={Platform.OS === 'ios' ? `${spoken}, sekme, ${index + 1} / ${state.routes.length}` : spoken}
            accessibilityState={{ selected: focused }}
            onPress={press}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
            <View>
              <Icon name={ICONS[route.name] ?? 'circle'} color={color} />
              {badge ? (
                <View style={[styles.badge, { backgroundColor: theme.accentFill }]}>
                  <ThemedText allowFontScaling={false} themeColor="onAccent" style={[styles.badgeText, font('bold')]}>
                    {badge}
                  </ThemedText>
                </View>
              ) : null}
            </View>
            <ThemedText maxFontSizeMultiplier={1.2} themeColor={color} style={[styles.label, font(focused ? 'bold' : 'medium')]}>
              {label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: TabBar.side,
    right: TabBar.side,
    height: TabBar.height,
    borderRadius: TabBar.radius,
    borderWidth: 1,
    paddingHorizontal: 6,
    flexDirection: 'row',
    boxShadow: TAB_BAR_SHADOW,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  label: { fontSize: 12, lineHeight: 15 },
  // Simgenin sağ üst köşesinde, menünün yerini değiştirmeden
  badge: { position: 'absolute', left: 13, top: -7, minWidth: 18, height: 18, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 12, lineHeight: 16 },
  pressed: { opacity: 0.6 },
});
