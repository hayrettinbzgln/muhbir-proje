// URL normalleştirme: aynı haberin farklı izleme parametreleriyle iki kez kaydedilmemesi için.

const TRACKING_PARAMS = new Set([
  'fbclid', 'gclid', 'dclid', 'yclid', 'msclkid', 'mc_cid', 'mc_eid', 'igshid', '_ga', '_gl',
]);

function isTrackingParam(name: string): boolean {
  const n = name.toLowerCase();
  return n.startsWith('utm_') || TRACKING_PARAMS.has(n);
}

/**
 * Göreli adresi tam adrese çevirir, izleme parametrelerini ve #parçayı atar.
 * http/https dışındaki adresler için null döner.
 */
export function normalizeUrl(raw: string | null | undefined, base?: string): string | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw.trim(), base);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;

  u.hash = '';
  u.username = '';
  u.password = '';
  // URL sınıfı alan adını küçük harfe çevirir ve varsayılan portu (80/443) zaten atar.
  for (const key of [...u.searchParams.keys()]) {
    if (isTrackingParam(key)) u.searchParams.delete(key);
  }
  // Parametre kalmadıysa sondaki "?" işaretini de at
  if (u.search === '?') u.search = '';
  return u.toString();
}

// ---------- Site adresi biçimlendirme (site ekleme; rapor Bölüm 2 §1, Y10, Y13, Y22, Y61) ----------
// Bu dosya hiçbir şey içe aktarmaz: node ile de denenebilsin diye (tests/pure_test.ts).

const MAX_INPUT_LENGTH = 2048;
const MAX_SITE_URL_LENGTH = 500;

export type CanonicalSite =
  | {
    ok: true;
    /** Keşifte ilk istenecek adres: sorgu korunur (izleme parametreleri hariç), #parça atılır */
    requestUrl: string;
    /** sources.site_url biçimi: şema + alan adı + yol, sonda / yok, sorgu yok */
    siteUrl: string;
    /** Havuz karşılaştırma anahtarı: şemasız, baştaki tek www.'suz, sorgusuz (sources.site_key) */
    siteKey: string;
  }
  | { ok: false; error: 'invalid_url' | 'blocked' };

/**
 * Kullanıcının yazdığı (ya da keşfin bulduğu son) adresi tek biçime getirir.
 * Asıl güvenlik denetimi istekte safe-fetch'te yapılır; burada yalnızca biçim ve bariz engeller.
 * Y61: kaynağa yazılacak site_url/site_key, yönlendirmeler sonrası SON adres bu fonksiyondan geçirilerek bulunur.
 */
export function canonicalSite(input: string): CanonicalSite {
  const invalid = { ok: false, error: 'invalid_url' } as const;
  const blocked = { ok: false, error: 'blocked' } as const;

  const raw = (input ?? '').trim();
  if (raw === '' || raw.length > MAX_INPUT_LENGTH || /\s/.test(raw)) return invalid;

  // Şema: "http(s)://" varsa olduğu gibi; "ad:" biçiminde noktasız bir ön ek varsa başka şemadır
  // (javascript:, mailto:, ftp: ...); yoksa https:// eklenir ("ornek.com:8080" bu yüzden şema sayılmaz).
  let withScheme: string;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) withScheme = raw;
  else if (raw.startsWith('//')) withScheme = 'https:' + raw;
  else if (/^[a-z][a-z0-9+-]*:(?!\d)/i.test(raw)) return invalid;
  else withScheme = 'https://' + raw;

  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    return invalid;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return invalid;
  if (u.username || u.password) return blocked;
  if (u.port !== '' && u.port !== '80' && u.port !== '443') return blocked;

  // URL sınıfı alan adını küçültür, punycode'a çevirir ve IPv4'ün diğer yazımlarını
  // (2130706433, 0x7f.1, 127.1, 0177.0.0.1) noktalı biçime çevirir: denetim ÇEVRİLMİŞ ad üzerinde.
  let host = u.hostname;
  if (host.endsWith('.')) host = host.slice(0, -1);
  if (host === '') return invalid;
  if (host.startsWith('[') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return invalid; // IPv6 / IPv4 (Y22)
  if (!host.includes('.')) return blocked; // localhost, intranet gibi noktasız iç adlar
  u.hostname = host;

  u.hash = '';
  for (const key of [...u.searchParams.keys()]) {
    if (isTrackingParam(key)) u.searchParams.delete(key);
  }
  if (u.search === '?') u.search = '';

  // Sondaki / atılır (kök hariç: kökte yol "/" kalır)
  const path = u.pathname.replace(/\/+$/, '');
  u.pathname = path === '' ? '/' : path;

  const origin = `${u.protocol}//${u.host}`;
  const siteUrl = origin + path;
  if (siteUrl.length > MAX_SITE_URL_LENGTH) return invalid;
  const siteKey = host.replace(/^www\./, '') + path;

  return { ok: true, requestUrl: u.toString(), siteUrl, siteKey };
}

/** Alan adı: "https://www.T24.com.tr/x" -> "www.t24.com.tr" */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}
