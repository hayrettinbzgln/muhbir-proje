import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Appearance, Platform } from 'react-native';

import { toThemeChoice, type ThemeChoice } from '@/lib/settings-rules';

/** Uygulanan tema ve telefonda saklanan kopyası. Kopya kullanıcı kimliğiyle durur; başka kullanıcıya uygulanmaz. */
const STORAGE_KEY = 'muhbir.theme';

/** Teması uygulanmış kullanıcı (null: oturum yok, sistem teması) */
let appliedUserId: string | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => appliedUserId;

export function useAppliedThemeUser(): string | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function applyTheme(userId: string | null, theme: ThemeChoice): void {
  // 'auto': uygulamanın kendi seçimini kaldırır, telefonun temasına döner (web'de bu işlev yok)
  if (Platform.OS !== 'web') Appearance.setColorScheme(theme === 'system' ? 'auto' : theme);
  if (appliedUserId === userId) return;
  appliedUserId = userId;
  for (const listener of listeners) listener();
}

export async function readCachedTheme(userId: string): Promise<ThemeChoice> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const saved = raw ? (JSON.parse(raw) as { userId?: unknown; theme?: unknown }) : null;
    return saved?.userId === userId ? toThemeChoice(saved.theme) : 'system';
  } catch (err) {
    console.warn('Saklanan tema okunamadı:', err);
    return 'system';
  }
}

export async function writeCachedTheme(userId: string, theme: ThemeChoice): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ userId, theme }));
  } catch (err) {
    console.warn('Tema telefona kaydedilemedi:', err);
  }
}

export async function clearCachedTheme(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    console.warn('Saklanan tema silinemedi:', err);
  }
}
