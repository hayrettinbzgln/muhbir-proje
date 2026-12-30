import { Alert, Platform, Share } from 'react-native';

import { toggleSaved, type SavableArticle } from '@/lib/saved-store';

/** Basılı tutulan haberin menüsü: tek menü kök düzende durur (ArticleMenu), satırlar yalnızca haberi bildirir. */
let show: ((article: SavableArticle) => void) | null = null;

export function setArticleMenu(open: ((article: SavableArticle) => void) | null): void {
  show = open;
}

export function openArticleMenu(article: SavableArticle): void {
  show?.(article);
}

/** Telefonun paylaşma penceresi: yalnızca başlık ve haberin kaynaktaki adresi. */
export async function shareArticle({ title, url }: SavableArticle): Promise<void> {
  try {
    // Android'de adres alanı yoktur, metnin içinde gider
    await Share.share(Platform.OS === 'android' ? { message: `${title}\n${url}` } : { message: title, url });
  } catch (err) {
    // Web'de pencereyi kapatmak da hata sayılır
    if (err instanceof Error && err.name === 'AbortError') return;
    console.warn('Paylaşma penceresi açılamadı:', err);
    Alert.alert('Haber paylaşılamadı. Tekrar dene.');
  }
}

export async function saveArticle(article: SavableArticle): Promise<void> {
  const result = await toggleSaved(article);
  if (result.status === 'error') Alert.alert(result.message);
}
