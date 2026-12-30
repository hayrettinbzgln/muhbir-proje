import { normalizeKeyword } from './keyword-rules.ts';
import { foldForSearch } from './text-fold.ts';

/** Profil kuralları: ad doğrulama, şehir sıralama ve arama. (.ts uzantılı içe aktarma: node ile de denenebilsin diye) */

/** Veritabanındaki sınırla aynı (profiles.display_name). */
export const NAME_MAX_LENGTH = 50;

export type NameValidation = { ok: true; name: string } | { ok: false; message: string };

export function validateDisplayName(text: string): NameValidation {
  const name = text.replace(/\s+/g, ' ').trim();
  if (!name) return { ok: false, message: 'Adını yaz.' };
  if (Array.from(name).length > NAME_MAX_LENGTH) {
    return { ok: false, message: `Ad en fazla ${NAME_MAX_LENGTH} karakter olabilir.` };
  }
  return { ok: true, name };
}

export type City = { id: number; name: string };

const TR_ALPHABET = 'abcçdefgğhıijklmnoöpqrsştuüvwxyz';

/** Türk alfabesine göre karşılaştırır. Telefonun dil desteğine (Intl) bağlı kalmaz. */
export function compareTurkish(a: string, b: string): number {
  const left = Array.from(normalizeKeyword(a));
  const right = Array.from(normalizeKeyword(b));
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const diff = TR_ALPHABET.indexOf(left[i]) - TR_ALPHABET.indexOf(right[i]);
    if (diff !== 0) return diff;
  }
  return left.length - right.length;
}

/** Adında aranan metin geçen şehirler; önce o metinle başlayanlar. Gelen sıra korunur. */
export function searchCities(cities: readonly City[], query: string): readonly City[] {
  const wanted = foldForSearch(query);
  if (!wanted) return cities;
  const starts: City[] = [];
  const contains: City[] = [];
  for (const city of cities) {
    const index = foldForSearch(city.name).indexOf(wanted);
    if (index === 0) starts.push(city);
    else if (index > 0) contains.push(city);
  }
  return [...starts, ...contains];
}
