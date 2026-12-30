import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Spacing } from '@/constants/theme';
import { useOpenNotification } from '@/hooks/use-open-notification';
import { useTheme } from '@/hooks/use-theme';
import {
  markPromptShown,
  refreshPermission,
  registerDevice,
  usePushPermission,
  wasPromptShown,
} from '@/lib/device-store';
import { parsePushData, type NotificationItem } from '@/lib/notification-rules';
import { fetchNotification, refreshNotifications } from '@/lib/notification-store';
import { closeOpenPage } from '@/lib/open-url';
import {
  clearTappedNotification,
  hidePhoneBannersInApp,
  onForegroundNotification,
  onPushTokenChange,
  useTappedNotification,
} from '@/lib/push';
import { useAuth } from '@/providers/auth-provider';

const BANNER_MS = 6_000;

type Banner = { key: string; title: string; body: string; item: NotificationItem | null };

hidePhoneBannersInApp();

/**
 * Telefon bildirimlerinin uygulamayla buluştuğu yer; kök düzende sayfaların üstünde durur.
 * Cihazı kaydeder, dokunulan bildirimi açar, uygulama açıkken geleni şerit olarak gösterir, izin sayfasını bir kez açar.
 */
export function NotificationGate() {
  const theme = useTheme();
  const { top } = useSafeAreaInsets();
  const router = useRouter();
  // Karşılama açıkken izin sayfası, şerit ve dokunulan bildirim bekler; kapanınca kaldığı yerden sürer
  const { session, profile, welcoming } = useAuth();
  // Yalnızca sekmeleri gören kullanıcı: oturum yoksa ya da kurulum bitmediyse null
  const userId = profile?.onboarding_completed ? (session?.user.id ?? null) : null;
  const permission = usePushPermission();
  const openNotification = useOpenNotification();
  const [banner, setBanner] = useState<(Banner & { userId: string }) | null>(null);

  // Telefonun ayarlarından dönünce izin yeniden okunur
  useEffect(() => {
    refreshPermission();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') refreshPermission();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!userId || permission !== 'granted') return;
    registerDevice();
    return onPushTokenChange(registerDevice);
  }, [userId, permission]);

  // İzin hiç sorulmadıysa sayfa bir kez açılır
  useEffect(() => {
    if (!userId || permission !== 'ask' || welcoming) return;
    let cancelled = false;
    (async () => {
      if ((await wasPromptShown(userId)) || cancelled) return;
      await markPromptShown(userId);
      if (!cancelled) router.push('/bildirim-izni');
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, permission, welcoming, router]);

  // ---------- Telefon bildirimine dokunma ----------
  const tapped = useTappedNotification();
  const tappedKey = tapped?.key ?? null;
  const tappedData = tapped?.data;
  const handledKey = useRef<string | null>(null);
  useEffect(() => {
    if (welcoming || tappedKey === null || handledKey.current === tappedKey) return;
    handledKey.current = tappedKey;
    clearTappedNotification();
    const data = parsePushData(tappedData);
    // Oturum kapalıysa zaten giriş ekranı açıktır; bildirim sonradan açılmaz
    if (!data || !userId) return;
    (async () => {
      try {
        // Kayıt sunucudan okunur: başka kullanıcınınsa gelmez ve hiçbir şey açılmaz
        const item = await fetchNotification(data.notificationId);
        if (!item) return;
        await closeOpenPage();
        if (data.bundle) router.navigate('/bildirimler');
        else openNotification(item);
      } catch (err) {
        console.warn('Dokunulan bildirim okunamadı:', err);
        router.navigate('/bildirimler');
      }
    })();
  }, [tappedKey, tappedData, userId, welcoming, router, openNotification]);

  // ---------- Uygulama açıkken gelen bildirim ----------
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const remove = onForegroundNotification(async ({ key, title, body, data: raw }) => {
      const data = parsePushData(raw);
      if (!data) return;
      refreshNotifications(userId);
      try {
        const item = await fetchNotification(data.notificationId);
        if (!item || !active) return;
        setBanner({ key, title, body, item: data.bundle ? null : item, userId });
      } catch (err) {
        console.warn('Gelen bildirim okunamadı:', err);
      }
    });
    return () => {
      active = false;
      remove();
    };
  }, [userId]);

  useEffect(() => {
    if (!banner || welcoming) return;
    AccessibilityInfo.announceForAccessibility(`Yeni bildirim. ${banner.title}. ${banner.body}`);
    const timer = setTimeout(() => setBanner(null), BANNER_MS);
    return () => clearTimeout(timer);
  }, [banner, welcoming]);

  if (!banner || welcoming || banner.userId !== userId) return null;

  function openBanner() {
    const item = banner?.item;
    setBanner(null);
    if (item) openNotification(item);
    else router.navigate('/bildirimler');
  }

  return (
    <View style={[styles.banner, { paddingTop: top, backgroundColor: theme.background, borderBottomColor: theme.accent }]}>
      <Pressable
        accessibilityRole="button"
        onPress={openBanner}
        style={({ pressed }) => [styles.texts, pressed && styles.pressed]}>
        <ThemedText type="bold">{banner.title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {banner.body}
        </ThemedText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Bildirimi kapat"
        onPress={() => setBanner(null)}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
        <Icon name="xmark" size={18} color="textSecondary" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 2,
    paddingLeft: Spacing.four,
    paddingRight: Spacing.two,
  },
  texts: { flex: 1, minHeight: 44, justifyContent: 'center', gap: Spacing.half, paddingVertical: 12 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
