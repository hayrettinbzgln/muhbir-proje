import type { PhoneNotification, PushPermission } from './push';

/** Web'de telefon bildirimi yoktur; ekranlar yine açılsın diye boş karşılıklar. */
export type { PhoneNotification, PushPermission };

let permission: PushPermission = 'ask';

export function hidePhoneBannersInApp(): void {}

export async function readPermission(): Promise<PushPermission> {
  return permission;
}

export async function askPermission(): Promise<PushPermission> {
  permission = 'denied';
  return permission;
}

export async function readPushToken(): Promise<string> {
  throw new Error('Web tarayıcısında telefon bildirimi yok');
}

const nothing = () => {};

export function onForegroundNotification(): () => void {
  return nothing;
}

export function onPushTokenChange(): () => void {
  return nothing;
}

export function useTappedNotification(): PhoneNotification | null {
  return null;
}

export function clearTappedNotification(): void {}
