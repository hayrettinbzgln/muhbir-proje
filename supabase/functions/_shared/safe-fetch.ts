// Dışarıdaki adreslere güvenli istek (SSRF koruması).
// Kullanıcıların eklediği siteler de bu modülden geçer: yalnızca http/https, yalnızca 80/443 portu,
// özel/yerel IP adreslerine ve iç ağ adlarına istek atılmaz; her yönlendirme adımı yeniden kontrol edilir.

import { FETCH_TIMEOUT_MS, MAX_REDIRECTS, MAX_RESPONSE_BYTES, USER_AGENT } from './config.ts';

export class FetchError extends Error {
  /** blocked = true: adres güvenlik kuralına takıldı (özel IP, yasak port vb.); başka yol denenmemeli. */
  constructor(message: string, readonly status?: number, readonly blocked = false) {
    super(message);
    this.name = 'FetchError';
  }
}

function blocked(message: string): FetchError {
  return new FetchError(message, undefined, true);
}

export interface SafeFetchOptions {
  etag?: string | null;
  lastModified?: string | null;
  accept?: string;
  /**
   * DNS kontrolü yapılamazsa (Deno.resolveDns çalışmıyorsa) yine de istek atılsın mı?
   * Yalnızca elle doğrulanmış ana kanallar için true verilir; kullanıcı siteleri için asla.
   */
  allowWithoutDns?: boolean;
  timeoutMs?: number;
  maxBytes?: number;
  /** Dışarıdan iptal (site ekleme keşfinin süre sınırı). Verilmezse davranış eskisi gibi. */
  signal?: AbortSignal;
}

export interface SafeFetchResult {
  status: 200 | 304;
  finalUrl: string;
  contentType: string | null;
  etag: string | null;
  lastModified: string | null;
  body: Uint8Array | null; // 304 (değişmedi) yanıtında null
}

const DEFAULT_ACCEPT =
  'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5';

// Bu uzantılarla biten adlar iç ağ adlarıdır. Supabase'in DNS çözücüsü bulamadığı adın sonuna
// ".eu-central-1.compute.internal" ekleyip yeniden dener; noktasız adlar ve .internal bu yüzden reddedilir.
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home', '.intranet', '.corp'];

// ---------- IP adresi kontrolleri ----------

function ipv4ToInt(s: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((n) => n > 255)) return null;
  return ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0;
}

// [ağ adresi, önek uzunluğu]
const V4_BLOCKED: Array<[string, number]> = [
  ['0.0.0.0', 8], // "bu ağ"
  ['10.0.0.0', 8], // özel
  ['100.64.0.0', 10], // operatör NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local (bulut metadata adresi dahil)
  ['172.16.0.0', 12], // özel
  ['192.0.0.0', 24], // IETF
  ['192.0.2.0', 24], // dokümantasyon
  ['192.168.0.0', 16], // özel
  ['198.18.0.0', 15], // test
  ['198.51.100.0', 24], // dokümantasyon
  ['203.0.113.0', 24], // dokümantasyon
  ['224.0.0.0', 3], // multicast + ayrılmış + yayın (224-255)
];
const V4_BLOCKED_INT = V4_BLOCKED.map(([a, p]) => [ipv4ToInt(a)!, p] as const);

function isPublicIpv4Int(ip: number): boolean {
  for (const [net, prefix] of V4_BLOCKED_INT) {
    const shift = 32 - prefix;
    if (ip >>> shift === net >>> shift) return false;
  }
  return true;
}

/** "2001:db8::1", "::ffff:1.2.3.4" -> 8 adet 16 bitlik sayı */
function parseIpv6(input: string): number[] | null {
  let s = input.split('%')[0].toLowerCase(); // bölge kimliğini (%eth0) at
  const lastColon = s.lastIndexOf(':');
  const tail = s.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = ipv4ToInt(tail);
    if (v4 === null) return null;
    s = s.slice(0, lastColon + 1) + ((v4 >>> 16) & 0xffff).toString(16) + ':' + (v4 & 0xffff).toString(16);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  let groups: string[];
  if (halves.length === 1) {
    if (head.length !== 8) return null;
    groups = head;
  } else {
    const fill = 8 - head.length - rest.length;
    if (fill < 1) return null;
    groups = [...head, ...Array(fill).fill('0'), ...rest];
  }
  const nums = groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  return nums.some(Number.isNaN) ? null : nums;
}

function embeddedV4(hi: number, lo: number): number {
  return ((hi << 16) | lo) >>> 0;
}

function isPublicIpv6(h: number[]): boolean {
  const zeroUpTo = (n: number) => h.slice(0, n).every((x) => x === 0);
  if (zeroUpTo(8)) return false; // ::
  if (zeroUpTo(7) && h[7] === 1) return false; // ::1
  if (zeroUpTo(5) && h[5] === 0xffff) return isPublicIpv4Int(embeddedV4(h[6], h[7])); // ::ffff:a.b.c.d
  if (zeroUpTo(6)) return isPublicIpv4Int(embeddedV4(h[6], h[7])); // ::a.b.c.d (eski biçim)
  if (h[0] === 0x64 && h[1] === 0xff9b && h.slice(2, 6).every((x) => x === 0)) {
    return isPublicIpv4Int(embeddedV4(h[6], h[7])); // NAT64
  }
  if (h[0] === 0x2002) return isPublicIpv4Int(embeddedV4(h[1], h[2])); // 6to4
  if ((h[0] & 0xfe00) === 0xfc00) return false; // fc00::/7 özel (ULA)
  if ((h[0] & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((h[0] & 0xffc0) === 0xfec0) return false; // fec0::/10 eski site-local
  if ((h[0] & 0xff00) === 0xff00) return false; // multicast
  if (h[0] === 0x2001 && h[1] === 0x0db8) return false; // dokümantasyon
  if (h[0] === 0x0100 && zeroUpTo(4)) return false; // discard
  return true;
}

/** IP adresi genel internette mi? (dışa açık testler için export) */
export function isPublicIp(ip: string): boolean {
  const v4 = ipv4ToInt(ip);
  if (v4 !== null) return isPublicIpv4Int(v4);
  const v6 = parseIpv6(ip);
  if (v6 !== null) return isPublicIpv6(v6);
  return false; // tanınmayan biçim: güvenli tarafta kal
}

// ---------- Alan adı kontrolü ----------

type DnsResult = { addresses: string[]; dnsAvailable: boolean };

async function resolveAll(name: string): Promise<DnsResult> {
  // Sondaki nokta: adı tam nitelikli yapar, çözücünün arama son ekini (".compute.internal") eklemesini engeller.
  const fqdn = name.endsWith('.') ? name : name + '.';
  const addresses: string[] = [];
  let dnsAvailable = true;
  for (const type of ['A', 'AAAA'] as const) {
    try {
      addresses.push(...(await Deno.resolveDns(fqdn, type)));
    } catch (e) {
      // "Kayıt yok" normaldir (ör. AAAA kaydı olmayan siteler). Başka hata = DNS kontrolü yapılamıyor.
      if (!(e instanceof Deno.errors.NotFound)) dnsAvailable = false;
    }
  }
  return { addresses, dnsAvailable };
}

/** Adresin hedefi genel internette değilse hata fırlatır. */
export async function assertPublicHost(hostname: string, allowWithoutDns = false): Promise<void> {
  let host = hostname.toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  if (host.endsWith('.')) host = host.slice(0, -1);

  // Adres doğrudan IP olarak yazılmışsa
  if (ipv4ToInt(host) !== null || host.includes(':')) {
    if (!isPublicIp(host)) throw blocked(`engellenen adres: ${host}`);
    return;
  }

  if (host === 'localhost' || !host.includes('.') || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) {
    throw blocked(`engellenen alan adı: ${host}`);
  }

  let result: DnsResult;
  try {
    result = await resolveAll(host);
  } catch {
    result = { addresses: [], dnsAvailable: false }; // Deno.resolveDns hiç yoksa
  }

  if (result.addresses.length === 0) {
    if (!result.dnsAvailable && allowWithoutDns) return;
    if (result.dnsAvailable) throw new FetchError(`alan adı çözümlenemedi: ${host}`);
    throw blocked(`DNS kontrolü yapılamadı, güvenlik için istek atılmadı: ${host}`);
  }
  const bad = result.addresses.find((a) => !isPublicIp(a));
  if (bad) throw blocked(`alan adı özel bir adrese çıkıyor: ${host} -> ${bad}`);
}

function checkUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw blocked(`geçersiz adres: ${raw}`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw blocked(`izin verilmeyen protokol: ${u.protocol}`);
  if (u.port !== '' && u.port !== '80' && u.port !== '443') throw blocked(`izin verilmeyen port: ${u.port}`);
  if (u.username || u.password) throw blocked('adreste kullanıcı adı/şifre olamaz');
  return u;
}

// ---------- İstek ----------

async function readLimited(res: Response, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(res.headers.get('content-length'));
  if (declared > maxBytes) {
    await res.body?.cancel();
    throw new FetchError(`yanıt çok büyük (${declared} bayt)`);
  }
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new FetchError(`yanıt çok büyük (>${maxBytes} bayt)`);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

/**
 * Güvenli GET isteği. Yönlendirmeleri kendisi izler ve her adımı yeniden kontrol eder.
 * 200 ve 304 dışındaki her sonuçta FetchError fırlatır.
 */
export async function safeFetch(rawUrl: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? FETCH_TIMEOUT_MS); // tüm yönlendirmeler + gövde dahil
  const signal = opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
  const cancelled = () => opts.signal?.aborted === true;
  let current = rawUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (cancelled()) throw new FetchError('iptal edildi');
    const url = checkUrl(current);
    await assertPublicHost(url.hostname, opts.allowWithoutDns ?? false);
    if (cancelled()) throw new FetchError('iptal edildi');

    const headers = new Headers({
      'User-Agent': USER_AGENT,
      'Accept': opts.accept ?? DEFAULT_ACCEPT,
      'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.5',
    });
    if (opts.etag) headers.set('If-None-Match', opts.etag);
    if (opts.lastModified) headers.set('If-Modified-Since', opts.lastModified);

    let res: Response;
    try {
      res = await fetch(url, { headers, redirect: 'manual', signal });
    } catch (e) {
      const name = (e as Error)?.name;
      if (cancelled()) throw new FetchError('iptal edildi');
      if (name === 'TimeoutError' || name === 'AbortError') throw new FetchError('zaman aşımı');
      throw new FetchError(`bağlantı hatası: ${(e as Error)?.message ?? e}`);
    }

    if (res.status >= 300 && res.status < 400 && res.status !== 304) {
      const location = res.headers.get('location');
      await res.body?.cancel();
      if (!location) throw new FetchError(`yönlendirme adresi yok (HTTP ${res.status})`, res.status);
      current = new URL(location, url).toString();
      continue;
    }

    const meta = {
      finalUrl: url.toString(),
      contentType: res.headers.get('content-type'),
      etag: res.headers.get('etag'),
      lastModified: res.headers.get('last-modified'),
    };

    if (res.status === 304) {
      await res.body?.cancel();
      return { status: 304, ...meta, body: null };
    }
    if (res.status !== 200) {
      await res.body?.cancel();
      throw new FetchError(`HTTP ${res.status}`, res.status);
    }
    try {
      const body = await readLimited(res, opts.maxBytes ?? MAX_RESPONSE_BYTES);
      return { status: 200, ...meta, body };
    } catch (e) {
      if (e instanceof FetchError) throw e;
      const name = (e as Error)?.name;
      if (cancelled()) throw new FetchError('iptal edildi (gövde okunurken)');
      if (name === 'TimeoutError' || name === 'AbortError') throw new FetchError('zaman aşımı (gövde okunurken)');
      throw new FetchError(`gövde okunamadı: ${(e as Error)?.message ?? e}`);
    }
  }
  throw new FetchError(`çok fazla yönlendirme (>${MAX_REDIRECTS})`);
}
