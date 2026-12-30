// İlk satırda durur: bundan sonra yüklenen her şeyin hatası yakalanır
import '@/lib/crash-reports';

import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { WelcomeScreen } from '@/components/auth/welcome-screen';
import { CrashScreenTag } from '@/components/crash-screen-tag';
import { ArticleMenu } from '@/components/feed/article-menu';
import { NotificationGate } from '@/components/notifications/notification-gate';
import { fallBackToSystemFonts, font, FONT_ASSETS } from '@/constants/fonts';
import { Colors } from '@/constants/theme';
import { useHomeRoute } from '@/hooks/use-home-route';
import { useThemeSync } from '@/hooks/use-theme-sync';
import { completeWebSignIn } from '@/lib/social-auth';
import { AuthProvider, useAuth } from '@/providers/auth-provider';

// Çizilemeyen ekranın yerine çıkar; bütün ekranları kapsar
export { ErrorScreen as ErrorBoundary } from '@/components/ui/error-screen';

SplashScreen.preventAutoHideAsync();
completeWebSignIn();

/** Yazı tipleri hazır mı. Yüklenemezse uygulama sistem yazısıyla açılır. */
function useAppFonts(): boolean {
  const [loaded, error] = useFonts(FONT_ASSETS);
  useEffect(() => {
    if (error) console.warn('Yazı tipleri yüklenemedi, sistem yazısı kullanılıyor:', error);
  }, [error]);
  // İlk ekran bundan sonra çizilir
  if (error) fallBackToSystemFonts();
  return loaded || error !== null;
}

function RootNavigator() {
  const { loading: authLoading, welcoming } = useAuth();
  const home = useHomeRoute();
  const themeReady = useThemeSync();
  const colorScheme = useColorScheme();
  const fontsReady = useAppFonts();
  const loading = authLoading || !themeReady || !fontsReady;

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  // Oturum, profil, tema ve yazı tipleri okunana kadar splash ekranı açık kalır
  if (loading) return null;

  const dark = colorScheme === 'dark';
  const colors = Colors[dark ? 'dark' : 'light'];
  const base = dark ? DarkTheme : DefaultTheme;

  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          primary: colors.accent,
          background: colors.background,
          card: colors.background,
          text: colors.text,
          border: colors.line,
          notification: colors.accent,
        },
      }}>
      <StatusBar style={dark || welcoming ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          // Opak kağıt başlık: içerik altında kalmaz
          headerTransparent: false,
          headerStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
          headerTintColor: colors.accent,
          headerTitleStyle: { ...font('serif'), fontSize: 20, color: colors.text },
          contentStyle: { backgroundColor: colors.background },
        }}>
        {/* Dört gruptan yalnızca biri açıktır. redirectTo hep yazılır: yazılmazsa yönlendirici ada göre ilk açık sayfaya gider,
            o da korumasız `gizlilik` olur. */}
        <Stack.Protected guard={home === '/giris'} redirectTo={home}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>

        <Stack.Protected guard={home === '/profil-hatasi'} redirectTo={home}>
          <Stack.Screen name="profil-hatasi" />
        </Stack.Protected>

        <Stack.Protected guard={home === '/onboarding'} redirectTo={home}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>

        <Stack.Protected guard={home === '/'} redirectTo={home}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="arama" options={{ headerShown: true, title: 'Arama', headerBackTitle: 'Geri' }} />
          <Stack.Screen name="piyasalar" options={{ headerShown: true, title: 'Piyasalar', headerBackTitle: 'Geri' }} />
          {/* Şehrin adı ekranın kendi büyük başlığında */}
          <Stack.Screen name="sehir" options={{ headerShown: true, title: '', headerBackTitle: 'Geri' }} />
          <Stack.Screen name="kelimeler" options={{ headerShown: true, title: 'Kelimeler', headerBackTitle: 'Geri' }} />
          <Stack.Screen name="kelime-ekle" options={{ presentation: 'modal', headerShown: true, title: 'Kelime ekle' }} />
          <Stack.Screen name="siteler" options={{ headerShown: true, title: 'Siteler', headerBackTitle: 'Geri' }} />
          {/* Kendi büyük başlığını çizer */}
          <Stack.Screen name="site-ekle" options={{ presentation: 'modal' }} />
          <Stack.Screen name="ad-duzenle" options={{ presentation: 'modal', headerShown: true, title: 'Adın' }} />
          <Stack.Screen name="sehir-sec" options={{ presentation: 'modal', headerShown: true, title: 'Şehrin' }} />
          <Stack.Screen
            name="bildirim-ayarlari"
            options={{ headerShown: true, title: 'Bildirim ayarları', headerBackTitle: 'Geri' }}
          />
          {/* Kendi büyük başlığını çizer */}
          <Stack.Screen name="bildirim-izni" options={{ presentation: 'modal' }} />
          <Stack.Screen name="tema" options={{ headerShown: true, title: 'Tema', headerBackTitle: 'Geri' }} />
          <Stack.Screen
            name="sifre-degistir"
            options={{ headerShown: true, title: 'Şifre değiştir', headerBackTitle: 'Geri' }}
          />
          <Stack.Screen
            name="sifre-yenile"
            options={{ headerShown: true, title: 'Şifreni yenile', headerBackTitle: 'Geri' }}
          />
          <Stack.Screen
            name="hesap-sil"
            options={{ headerShown: true, title: 'Hesabımı sil', headerBackTitle: 'Geri' }}
          />
          <Stack.Screen name="hakkinda" options={{ headerShown: true, title: 'Hakkında', headerBackTitle: 'Geri' }} />
          <Stack.Screen name="site/[id]" options={{ headerShown: true, headerBackTitle: 'Geri' }} />
          <Stack.Screen name="kelime/[id]" options={{ headerShown: true, headerBackTitle: 'Geri' }} />
          <Stack.Screen name="bildirim/[id]" options={{ headerShown: true, headerBackTitle: 'Geri' }} />
        </Stack.Protected>

        {/* Oturum olmadan da açılır: kayıt ekranından ve Hakkında'dan */}
        <Stack.Screen name="gizlilik" options={{ headerShown: true, title: 'Gizlilik politikası', headerBackTitle: 'Geri' }} />
        <Stack.Screen name="kosullar" options={{ headerShown: true, title: 'Kullanım koşulları', headerBackTitle: 'Geri' }} />
      </Stack>
      <NotificationGate />
      <ArticleMenu />
    </ThemeProvider>
  );
}

/** Karşılama, sayfalar yüklenirken de kurulu kalsın diye RootNavigator'ın dışındadır. Açıkken alttaki sayfa okunmaz. */
function AppScreens() {
  const { welcoming } = useAuth();
  return (
    <>
      <View
        aria-hidden={welcoming}
        accessibilityElementsHidden={welcoming}
        importantForAccessibility={welcoming ? 'no-hide-descendants' : 'auto'}
        style={styles.root}>
        <RootNavigator />
      </View>
      <WelcomeScreen />
    </>
  );
}

export default function RootLayout() {
  return (
    // Manşetteki yana kaydırma için
    <GestureHandlerRootView style={styles.root}>
      <CrashScreenTag />
      <AuthProvider>
        <AppScreens />
      </AuthProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
