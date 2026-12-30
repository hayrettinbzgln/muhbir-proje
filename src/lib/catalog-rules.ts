import { siteHost } from './source-rules.ts';
import { foldForSearch } from './text-fold.ts';

/** Site kataloğu kuralları: kategoriler, süzme, bölümler ve "yazılan şey adres mi". (node ile de denenir) */

export const CATEGORIES = [
  { value: 'gundem', label: 'Gündem' },
  { value: 'ekonomi', label: 'Ekonomi' },
  { value: 'spor', label: 'Spor' },
  { value: 'teknoloji', label: 'Teknoloji' },
  { value: 'bilim', label: 'Bilim' },
  { value: 'kultur', label: 'Kültür-Sanat' },
  { value: 'yerel', label: 'Yerel' },
] as const;

export type CatalogFilter = 'all' | 'featured' | (typeof CATEGORIES)[number]['value'];

const FEATURED_LABEL = 'Büyük kanallar';

export const CATALOG_FILTERS: readonly { value: CatalogFilter; label: string }[] = [
  { value: 'all', label: 'Tümü' },
  { value: 'featured', label: FEATURED_LABEL },
  ...CATEGORIES,
];

export type CatalogSource = {
  id: string;
  name: string;
  site_url: string;
  is_featured: boolean;
  category: string | null;
  icon_url: string | null;
};

export type CatalogSection = { key: string; title: string | null; data: CatalogSource[] };

/** Yazılan şey bir site adresine benziyor mu (ornek.com, https://ornek.com/haber). Asıl denetim sunucuda. */
export function looksLikeAddress(text: string): boolean {
  const clean = text.trim();
  if (clean === '' || /\s/.test(clean)) return false;
  // Başka bir şema ya da e-posta adresi site adresi değildir
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(clean) ? !/^https?:\/\//i.test(clean) : /@/.test(clean)) return false;
  const labels = siteHost(clean).split('.');
  return (
    labels.length >= 2 &&
    labels.every((label) => /^[\p{L}\p{N}]([\p{L}\p{N}-]*[\p{L}\p{N}])?$/u.test(label)) &&
    /^(\p{L}{2,}|xn--[a-z0-9-]+)$/u.test(labels[labels.length - 1])
  );
}

const withoutSpaces = (text: string) => text.replace(/\s/g, '');

/**
 * Ada ve alan adına göre süzer; gelen sıra korunur.
 * Adres yazıldıysa yalnızca alan adı o adresle BAŞLAYAN siteler (ya da onun alt alanı: "euronews.com" →
 * "tr.euronews.com"): "haber.com" yazana "trthaber.com" çıkıp "haber.com"u eklemesini engellemesin.
 */
export function searchCatalog(sources: readonly CatalogSource[], query: string): CatalogSource[] {
  if (looksLikeAddress(query)) {
    const host = foldForSearch(siteHost(query));
    return sources.filter((source) => {
      const own = siteHost(source.site_url);
      return own.startsWith(host) || own.endsWith(`.${host}`);
    });
  }
  // Boşluk farkı önemsiz: "bloomberg ht" ve "bloomberght" aynı siteyi bulur
  const wanted = withoutSpaces(foldForSearch(query));
  if (!wanted) return [...sources];
  return sources.filter(
    (source) =>
      withoutSpaces(foldForSearch(source.name)).includes(wanted) || siteHost(source.site_url).includes(wanted),
  );
}

/** Ekrandaki bölümler. "Tümü"nde büyük kanallar üstte, sonra kategoriler; boş bölüm çıkmaz. */
export function catalogSections(
  sources: readonly CatalogSource[],
  filter: CatalogFilter,
  query: string,
): CatalogSection[] {
  const single = (data: CatalogSource[]) => (data.length > 0 ? [{ key: 'list', title: null, data }] : []);
  // Arama bütün katalogda yapılır; seçili çip sonuçları daraltmaz
  if (query.trim()) return single(searchCatalog(sources, query));
  if (filter === 'featured') return single(sources.filter((source) => source.is_featured));
  if (filter !== 'all') return single(sources.filter((source) => source.category === filter));
  return [
    { key: 'featured', title: FEATURED_LABEL, data: sources.filter((source) => source.is_featured) },
    ...CATEGORIES.map(({ value, label }) => ({
      key: value,
      title: label,
      data: sources.filter((source) => !source.is_featured && source.category === value),
    })),
  ].filter((section) => section.data.length > 0);
}
