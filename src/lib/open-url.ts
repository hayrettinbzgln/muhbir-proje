import * as WebBrowser from 'expo-web-browser';

import { connection } from '@/lib/supabase';

let browserOpen = false;

/** Haberi ya da bağlantıyı uygulama içi tarayıcıda açar. */
export async function openUrl(url: string): Promise<void> {
  // İnternet yoksa yeniden bakılır: geldiyse listeler yenilenir
  connection.poke();
  try {
    browserOpen = true;
    // iOS'ta tarayıcı kapanınca biter
    await WebBrowser.openBrowserAsync(url);
  } catch (err) {
    console.warn('Bağlantı açılamadı:', err);
  } finally {
    browserOpen = false;
  }
}

/** Açık haber sayfasını kapatır (telefon bildirimine dokununca yenisi ya da başka ekran açılacak). */
export async function closeOpenPage(): Promise<void> {
  if (!browserOpen) return;
  try {
    await WebBrowser.dismissBrowser();
  } catch (err) {
    console.warn('Açık sayfa kapatılamadı:', err);
  }
}
