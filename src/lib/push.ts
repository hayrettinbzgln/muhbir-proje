import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

/**
 * expo-notifications ile konuşan tek dosya (web karşılığı push.web.ts).
 * Uzaktan bildirim Expo Go'da çalışmaz, development build ister; izin ve ayar ekranları Expo Go'da da çalışır.
 */

/** ask: telefon izni sorulabilir · denied: yalnızca telefonun ayarlarından açılır */
export type PushPermission = 'granted' | 'ask' | 'denied';

/** Telefona gelen ya da dokunulan bildirim */
export type PhoneNotification = { key: string; title: string; body: string; data: unknown };

function toPhone({ request }: Notifications.Notification): PhoneNotification {
  const { title, body, data } = request.content;
  return { key: request.identifier, title: title ?? '', body: body ?? '', data };
}

const toPermission = ({ granted, canAskAgain }: Notifications.NotificationPermissionsStatus): PushPermission =>
  granted ? 'granted' : canAskAgain ? 'ask' : 'denied';

/** Uygulama açıkken telefon kendi bildirimini göstermez; üstteki şeridi biz çizeriz. */
export function hidePhoneBannersInApp(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export async function readPermission(): Promise<PushPermission> {
  return toPermission(await Notifications.getPermissionsAsync());
}

export async function askPermission(): Promise<PushPermission> {
  if (Platform.OS === 'android') {
    // Android izni ancak bir bildirim kanalı varsa sorar
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Haber bildirimleri',
      importance: AndroidImportance.DEFAULT,
    });
  }
  return toPermission(await Notifications.requestPermissionsAsync());
}

export async function readPushToken(projectId: string): Promise<string> {
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

/** Uygulama açıkken gelen bildirim */
export function onForegroundNotification(listener: (notification: PhoneNotification) => void): () => void {
  const subscription = Notifications.addNotificationReceivedListener((event) => listener(toPhone(event)));
  return () => subscription.remove();
}

/** Telefonun anahtarı değişince (nadir) */
export function onPushTokenChange(listener: () => void): () => void {
  const subscription = Notifications.addPushTokenListener(() => listener());
  return () => subscription.remove();
}

/** Dokunulan son bildirim: uygulama kapalıyken, arkadayken ve açıkken aynı yoldan gelir. */
export function useTappedNotification(): PhoneNotification | null {
  const response = Notifications.useLastNotificationResponse();
  return response ? toPhone(response.notification) : null;
}

/** İşlenen dokunuş bir daha gelmesin */
export function clearTappedNotification(): void {
  Notifications.clearLastNotificationResponse();
}
