import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { useSyncExternalStore } from 'react';
import { Linking, Platform } from 'react-native';

import { askPermission, readPermission, readPushToken, type PushPermission } from '@/lib/push';
import { supabase } from '@/lib/supabase';

/** Bu telefonun bildirim izni ve sunucudaki cihaz kaydı. */

const TOKEN_KEY = 'push-token';
const promptKey = (userId: string) => `push-prompt-${userId}`;
/** Çıkış, cihaz kaydı silinemiyor diye uzun süre beklemesin */
const UNREGISTER_TIMEOUT_MS = 5_000;

/** null = henüz okunmadı */
let permission: PushPermission | null = null;
const listeners = new Set<() => void>();

function setPermission(next: PushPermission) {
  if (next === permission) return;
  permission = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => permission;
const getServerSnapshot = () => null;

export function usePushPermission(): PushPermission | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export async function refreshPermission(): Promise<void> {
  try {
    setPermission(await readPermission());
  } catch (err) {
    console.warn('Bildirim izni okunamadı:', err);
  }
}

/** Telefonun izin sorusunu açar. */
export async function requestPermission(): Promise<void> {
  try {
    setPermission(await askPermission());
  } catch (err) {
    console.warn('Bildirim izni istenemedi:', err);
  }
}

/** Ayarlardaki "Aç": izin sorulabiliyorsa sorar, reddedildiyse telefonun ayarlarını açar. */
export async function turnOnNotifications(): Promise<void> {
  if (permission === 'ask') return requestPermission();
  try {
    await Linking.openSettings();
  } catch (err) {
    console.warn('Telefon ayarları açılamadı:', err);
  }
}

// ---------- Cihaz kaydı ----------

let warned = false;
/** Kullanıcıyı ilgilendirmeyen durum: uygulama normal çalışır, konsola bir kez yazılır */
function warnOnce(message: string, err?: unknown) {
  if (warned) return;
  warned = true;
  console.warn(message, err ?? '');
}

// Kayıt ve silme sırayla gider: çıkışta yoldaki kayıt silmeden sonra tamamlanamaz
let queue: Promise<void> = Promise.resolve();
function inOrder(task: () => Promise<void>): Promise<void> {
  queue = queue.then(task);
  return queue;
}

async function register(): Promise<void> {
  if (permission !== 'granted') return;
  const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return warnOnce('Telefon bildirimi kapalı: app.json içinde EAS projectId yok.');
  try {
    const token = await readPushToken(projectId);
    // Önce telefonda saklanır: kayıt yazılıp yanıtı kaybolsa bile çıkışta silinebilsin
    await AsyncStorage.setItem(TOKEN_KEY, token);
    const { error } = await supabase.rpc('register_device', { p_push_token: token, p_platform: Platform.OS });
    if (error) throw error;
  } catch (err) {
    warnOnce('Cihaz bildirimler için kaydedilemedi:', err);
  }
}

/** Her açılışta ve anahtar değişince çağrılır; izin yoksa bir şey yapmaz. */
export const registerDevice = () => inOrder(register);

async function unregister(): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UNREGISTER_TIMEOUT_MS);
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (!token) return;
    const { error } = await supabase.rpc('unregister_device', { p_push_token: token }).abortSignal(controller.signal);
    if (error) throw error;
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch (err) {
    console.warn('Cihaz kaydı silinemedi:', err);
  } finally {
    clearTimeout(timer);
  }
}

/** Çıkıştan ÖNCE çağrılır (silme oturum ister): yalnızca bu telefonun kaydı silinir. */
export const unregisterDevice = () => inOrder(unregister);

/** Şifre değişince: bu telefon dışındaki bildirim kayıtlarını siler. client: oturumu açık olan istemci. */
export async function unregisterOtherDevices(client: Pick<SupabaseClient, 'rpc'>): Promise<void> {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  const { error } = await client.rpc('unregister_other_devices', token ? { p_keep_token: token } : {});
  if (error) throw error;
}

// ---------- İzin sayfası bir kez gösterilir ----------

/** Okunamazsa "görüldü" sayılır: sayfa her açılışta çıkmasın */
export async function wasPromptShown(userId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(promptKey(userId))) !== null;
  } catch (err) {
    console.warn('İzin sayfası bilgisi okunamadı:', err);
    return true;
  }
}

export async function markPromptShown(userId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(promptKey(userId), '1');
  } catch (err) {
    console.warn('İzin sayfası bilgisi yazılamadı:', err);
  }
}
