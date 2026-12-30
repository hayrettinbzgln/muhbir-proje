import * as Sentry from '@sentry/react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';

import { createCrashFilter } from '@/lib/crash-scrub';

/**
 * Çökme takibi. Sentry yalnızca bu dosyada import edilir; kök düzenin İLK satırında yüklenir ki açılış hataları da yakalansın.
 * Amaç kullanıcıyı izlemek değil: yalnızca hata gider, giden her alanı `crash-scrub.ts` seçer.
 * `.env`de adres (DSN) yoksa hiçbir şey başlatılmaz.
 */

const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
export const crashReportsEnabled = Boolean(DSN);

const version = Constants.expoConfig?.version ?? '0';
const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

if (DSN) {
  const filter = createCrashFilter({ development: __DEV__ });

  Sentry.init({
    dsn: DSN,
    release: `muhbir@${version}`,
    environment: __DEV__ ? 'development' : 'production',
    beforeSend: (event, hint) => filter(event, hint.originalException) as typeof event | null,

    // Yalnızca hata yakalayan parçalar. Kırıntı, ağ, dokunma, konsol, ekran ve performans parçaları listede yok
    defaultIntegrations: [
      // Geliştirmede söz (promise) izleyicisi React Native'de kalır, yoksa ekrandaki uyarılar kaybolur
      Sentry.reactNativeErrorHandlersIntegration({ onunhandledrejection: !__DEV__ }),
      Sentry.nativeLinkedErrorsIntegration(),
      Sentry.inboundFiltersIntegration(),
      Sentry.dedupeIntegration(),
      Sentry.sdkInfoIntegration(),
      Sentry.createReactNativeRewriteFrames(),
      Sentry.debugMetaIntegration(),
      // Cihaz modeli ve işletim sistemi: Expo Go'da yerel kısım olmadığı için ayrı yerden okunur
      inExpoGo ? Sentry.expoContextIntegration() : Sentry.deviceContextIntegration(),
      ...(__DEV__ ? [Sentry.debugSymbolicatorIntegration()] : []),
    ],

    sendDefaultPii: false,
    maxBreadcrumbs: 0,
    beforeBreadcrumb: () => null,
    enableAutoSessionTracking: false,
    sendClientReports: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    enableLogs: false,
    enableCaptureFailedRequests: false,
    enableAutoPerformanceTracing: false,
    enableNativeFramesTracking: false,
    enableStallTracking: false,
    enableAppStartTracking: false,
    enableUserInteractionTracing: false,
    // Yerel kısım: yalnızca çökme. Donma, bellek tahmini, bellek içeriği ve sistem raporu yok
    enableAppHangTracking: false,
    enableNdkAppHangTracking: false,
    enableWatchdogTerminationTracking: false,
    enableMemoryIntrospection: false,
    enableMetricKit: false,
    enableNetworkBreadcrumbs: false,
    enableNetworkEventBreadcrumbs: false,
    enableAutoBreadcrumbTracking: false,
    enableActivityLifecycleBreadcrumbs: false,
    enableAppLifecycleBreadcrumbs: false,
    enableSystemEventBreadcrumbs: false,
    enableAppComponentBreadcrumbs: false,
    enableNativeNagger: false,
  });

  if (!inExpoGo) {
    // Yerel çökme süzgeçten geçmez ve Sentry, kullanıcı boşsa telefona özel bir kurulum numarası yazar.
    // Herkes için aynı olan bu değer onu engeller; uygulama bilgisindeki kurulum özeti de böyle silinir
    Sentry.setUser({ id: 'anonim' });
    Sentry.setContext('app', { app_version: version });
  }
}

/** Açık ekranın kalıp adı (parametresiz). Uygulamanın eklediği tek etiket budur. */
export function setCrashScreen(screen: string): void {
  if (DSN) Sentry.setTag('ekran', screen);
}

/** Hata ekranının yakaladığı çizim hatası */
export function reportScreenError(error: unknown): void {
  if (DSN) Sentry.captureException(error);
}
