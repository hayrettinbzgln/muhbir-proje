import { normalizeKeyword } from './keyword-rules.ts';

/**
 * Ekrandaki listelerde arama için sadeleştirir: Türkçe küçük harf, sonra aksanlar atılır ve ı → i
 * ("Şanlıurfa" → "sanliurfa"). Şehir araması ve site kataloğu aynısını kullanır.
 */
export function foldForSearch(text: string): string {
  return normalizeKeyword(text.normalize('NFC'))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i');
}
