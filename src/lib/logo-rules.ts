import { siteHost } from './source-rules.ts';
import { foldForSearch } from './text-fold.ts';

/** Site simgesi kuralları: haber hangi siteye ait, simge hangi adreslerden denenir, yoksa hangi harfler yazılır. */

export type LogoSite = { name: string; site_url: string; icon_url: string | null };

/** Tek aday ya da aynı sitenin tekrarları (öne çıkan "Sabah" ve şehir haberlerindeki "Sabah"): simgesi olan. Yoksa null. */
function onlySite(candidates: readonly LogoSite[]): LogoSite | null {
  const key = (site: LogoSite) => `${foldForSearch(site.name)}\n${siteHost(site.site_url)}`;
  if (new Set(candidates.map(key)).size !== 1) return null;
  return candidates.find((site) => site.icon_url) ?? candidates[0];
}

/**
 * Haberin sitesi: önce kaynak adı, ad hiçbir siteyle eşleşmezse haber adresinin alan adı (alt alan da sayılır).
 * İki ayrı siteye birden uyuyorsa null: yanlış simge göstermektense baş harf.
 */
export function findSite(sites: readonly LogoSite[], name: string, url: string): LogoSite | null {
  const wanted = foldForSearch(name);
  const byName = wanted ? sites.filter((site) => foldForSearch(site.name) === wanted) : [];
  if (byName.length > 0) return onlySite(byName);

  const host = siteHost(url);
  if (!host) return null;
  const byHost = sites
    .map((site) => ({ site, own: siteHost(site.site_url) }))
    .filter(({ own }) => own !== '' && (host === own || host.endsWith(`.${own}`)));
  // En uzun alan adı en yakın eşleşmedir: "tr.euronews.com" varken "euronews.com" seçilmez
  const longest = Math.max(0, ...byHost.map(({ own }) => own.length));
  return onlySite(byHost.filter(({ own }) => own.length === longest).map(({ site }) => site));
}

/** Denenecek simge adresleri, sırayla: kayıtlı simge, sitenin kendi /apple-touch-icon.png dosyası. */
export function logoUrls(site: Pick<LogoSite, 'site_url' | 'icon_url'> | null): string[] {
  if (!site) return [];
  const origin = /^(?:https?:\/\/)?([^/?#\s@]+)/i.exec(site.site_url.trim())?.[1];
  const own = origin ? `https://${origin.toLowerCase()}/apple-touch-icon.png` : null;
  return [...new Set([site.icon_url, own].filter((u): u is string => !!u))];
}

const upper = (text: string) => text.toLocaleUpperCase('tr-TR');

/** "Anadolu Ajansı" → AA, "Habertürk" → H, "Hürriyet" → Hü (Türkçe harf adı ayırt eder), "NTV" → N */
export function initials(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length > 1) return upper([...words[0]][0] + [...words[1]][0]);
  const [first, second = ''] = [...words[0]];
  return upper(first) + (/[çğıöşü]/.test(second) ? second : '');
}
