/** Bugün'ün alt listesinin saf kuralları (testli). Akışın kendisi sunucuda üretilir (refresh-home). */

export type HomeTab = 'karisik' | 'gundem' | 'ekonomi' | 'spor' | 'teknoloji' | 'bilim' | 'kultur';

export const HOME_TABS: readonly { value: HomeTab; label: string }[] = [
  { value: 'karisik', label: 'Karışık' },
  { value: 'gundem', label: 'Gündem' },
  { value: 'ekonomi', label: 'Ekonomi' },
  { value: 'spor', label: 'Spor' },
  { value: 'teknoloji', label: 'Teknoloji' },
  { value: 'bilim', label: 'Bilim' },
  { value: 'kultur', label: 'Kültür' },
];

/** Karışık'ta kaynak satırının başındaki yazı. Gündem ve "diğer" yazılmaz. */
export function categoryLabel(category: string | null | undefined): string | null {
  if (!category || category === 'gundem' || category === 'karisik') return null;
  return HOME_TABS.find((tab) => tab.value === category)?.label ?? null;
}

/** Akışa bu kadar süre hiç satır eklenmediyse üretim durmuş sayılır */
const STOPPED_AFTER_MS = 3 * 60 * 60 * 1000;

/** Karışık ve Gündem, akış boşsa ya da durmuşsa 12 kanalın en yeni haberlerine düşer (öbür kategorilerin böyle bir yedeği yok). */
export function needsFallback(tab: HomeTab, newestAddedAt: string | null, now: number): boolean {
  if (tab !== 'karisik' && tab !== 'gundem') return false;
  return newestAddedAt === null || now - Date.parse(newestAddedAt) > STOPPED_AFTER_MS;
}

/** İlk 10 satırda en çok 13 haber durur (çift satırda iki haber) */
const HEADLINE_FREE = 13;

/** Manşette duran olay, Karışık'ın ilk 10 satırında yinelenmez; daha aşağıda kalabilir. */
export function withoutHeadlines<T extends { in_headlines: boolean }>(items: readonly T[]): T[] {
  const shown: T[] = [];
  for (const item of items) if (!item.in_headlines || shown.length >= HEADLINE_FREE) shown.push(item);
  return shown;
}
