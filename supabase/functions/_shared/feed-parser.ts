// RSS 2.0 / RSS 1.0 (RDF) / Atom ayrıştırıcı.
// Telif kuralı: yalnızca başlık + kısa özet (en fazla ~300 karakter) + görsel + link.
// Tam metin alanları (content:encoded, Atom content) METİN olarak hiç kullanılmaz; yalnızca
// başka görsel yoksa içlerindeki ilk <img> adresi alınır.

import { XMLParser } from 'npm:fast-xml-parser@5.11.2';
import {
  FUTURE_TOLERANCE_MS,
  MAX_ARTICLE_AGE_DAYS,
  MAX_ITEMS_PER_FEED,
  SUMMARY_MAX_CHARS,
} from './config.ts';
import { normalizeUrl } from './url.ts';

export type FeedType = 'rss' | 'google_news';

export interface ParsedItem {
  url: string;
  title: string;
  summary: string | null;
  imageUrl: string | null;
  publishedAt: string | null; // ISO 8601 (UTC)
  tags: string[]; // beslemenin kategori etiketleri (saklanmaz, yalnızca kategori kuralında kullanılır)
}

export interface ParseResult {
  format: 'rss' | 'rdf' | 'atom';
  totalInFeed: number; // beslemedeki toplam haber
  items: ParsedItem[]; // kaydedilecek haberler
  skippedOld: number; // 14 günden eski olduğu için atlananlar
  skippedInvalid: number; // başlığı ya da linki olmayanlar
  skippedDuplicate: number; // beslemenin kendi içinde tekrar eden linkler
  skippedOverLimit: number; // MAX_ITEMS_PER_FEED sınırı yüzünden işlenmeyenler
  newestPublishedAt: string | null; // en yeni haberin HAM tarihi (kırpılmadan; saat dilimi kontrolü için)
}

export interface ParseOptions {
  feedType: FeedType;
  baseUrl: string; // göreli linkleri çözmek için beslemenin adresi
  now?: Date;
  maxItems?: number;
}

export class FeedParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FeedParseError';
  }
}

// ---------- XML ----------

const ARRAY_TAGS = new Set(['item', 'entry', 'link', 'atom:link', 'enclosure', 'media:content', 'media:thumbnail']);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseTagValue: false, // "2026" gibi başlıklar sayıya dönmesin
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
  htmlEntities: true,
  isArray: (name) => ARRAY_TAGS.has(name),
});

// DOCTYPE içindeki özel entity tanımları "billion laughs" türü saldırılara açıktır; tamamen atılır.
const DOCTYPE_RE = /<!DOCTYPE[^[>]*(\[[\s\S]*?\])?\s*>/gi;

// deno-lint-ignore no-explicit-any
type Node = any;

function asArray<T>(v: T | T[] | undefined | null): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

/** Düğümün metni: "abc", { "#text": "abc", "@_type": "html" } ya da dizi olabilir. */
function textOf(node: Node): string {
  if (node === undefined || node === null) return '';
  if (typeof node === 'string') return node;
  if (typeof node === 'number' || typeof node === 'boolean') return String(node);
  if (Array.isArray(node)) return textOf(node[0]);
  if (typeof node === 'object' && '#text' in node) return textOf(node['#text']);
  return '';
}

// ---------- Metin temizliği ----------

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', sbquo: '‚', bdquo: '„',
  laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—', middot: '·', bull: '•',
  deg: '°', euro: '€', copy: '©', reg: '®', trade: '™', times: '×',
  ccedil: 'ç', Ccedil: 'Ç', ouml: 'ö', Ouml: 'Ö', uuml: 'ü', Uuml: 'Ü',
  scedil: 'ş', Scedil: 'Ş', gbreve: 'ğ', Gbreve: 'Ğ', inodot: 'ı', imath: 'ı', Idot: 'İ',
  acirc: 'â', Acirc: 'Â', icirc: 'î', Icirc: 'Î', ucirc: 'û', Ucirc: 'Û',
  eacute: 'é', egrave: 'è', aacute: 'á', agrave: 'à', auml: 'ä', iuml: 'ï',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ent: string) => {
    if (ent[0] === '#') {
      const code = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return whole;
      try {
        return String.fromCodePoint(code);
      } catch {
        return whole;
      }
    }
    return NAMED_ENTITIES[ent] ?? NAMED_ENTITIES[ent.toLowerCase()] ?? whole;
  });
}

/** HTML etiketlerini ve entity'leri temizler, boşlukları sadeleştirir. */
export function cleanText(raw: string): string {
  let s = raw.replace(/<!\[CDATA\[|\]\]>/g, '');
  // Gömülü HTML önce entity olarak gelmiş olabilir (&lt;p&gt;); bir kez çöz ki etiketler görünür olsun
  if (/&lt;\/?[a-z]/i.test(s)) s = decodeEntities(s);
  s = s
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, ' ')
    .replace(/<[^>]*>/g, '');
  s = decodeEntities(s);
  return s.replace(/[\u0000-\u001f\u007f \s]+/g, ' ').trim();
}

/** Kelime sınırından ~max karaktere kırpar, sonuna "…" ekler. */
export function truncate(s: string, max = SUMMARY_MAX_CHARS): string {
  const chars = [...s]; // çok baytlı karakterleri bölmemek için
  if (chars.length <= max) return s;
  let cut = chars.slice(0, max).join('');
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > max * 0.6) cut = cut.slice(0, lastSpace);
  return cut.replace(/[\s.,;:!?…\-–—]+$/, '') + '…';
}

// ---------- Tarih ----------

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  // Türkçe kısaltmalar (bazı yerli beslemeler)
  oca: 0, şub: 1, sub: 1, nis: 3, haz: 5, tem: 6, ağu: 7, agu: 7, eyl: 8, eki: 9, kas: 10, ara: 11,
};

const TZ_NAMES: Record<string, number> = {
  z: 0, ut: 0, utc: 0, gmt: 0,
  trt: 180, // Türkiye saati
  est: -300, edt: -240, cst: -360, cdt: -300, mst: -420, mdt: -360, pst: -480, pdt: -420,
  cet: 60, cest: 120, eet: 120, eest: 180, bst: 60,
};

const TURKEY_OFFSET_MIN = 180; // saat dilimi yazılmamışsa Türkiye saati (+03:00) varsayılır

function parseOffset(tz: string): number | null {
  const t = tz.trim().toLowerCase();
  if (t === '') return TURKEY_OFFSET_MIN;
  if (t in TZ_NAMES) return TZ_NAMES[t];
  const m = /^([+-])(\d{2}):?(\d{2})?$/.exec(t);
  if (m) return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
  return null;
}

function utcMs(y: number, mo: number, d: number, h: number, mi: number, s: number, offsetMin: number): number {
  return Date.UTC(y, mo, d, h, mi, s) - offsetMin * 60_000;
}

/** RFC 822 ("Wed, 14 Oct 2026 15:35:51  Z") ve ISO 8601 ("2026-10-14T21:30:00+03:00") biçimlerini çözer. */
export function parseDate(raw: string): Date | null {
  const s = raw.replace(/\s+/g, ' ').trim();
  if (!s) return null;

  // ISO 8601
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(s);
  if (iso) {
    const offset = parseOffset(iso[7] ?? '');
    if (offset === null) return null;
    const ms = utcMs(+iso[1], +iso[2] - 1, +iso[3], +(iso[4] ?? 0), +(iso[5] ?? 0), +(iso[6] ?? 0), offset);
    return Number.isNaN(ms) ? null : new Date(ms);
  }

  // RFC 822 / 2822
  const rfc = /^(?:[^\s,]+,?\s)?(\d{1,2}) ([^\s\d]+) (\d{2,4}) (\d{1,2}):(\d{2})(?::(\d{2}))?\s*(.*)$/.exec(s);
  if (rfc) {
    const month = MONTHS[rfc[2].slice(0, 3).toLocaleLowerCase('tr')] ?? MONTHS[rfc[2].slice(0, 3).toLowerCase()];
    if (month === undefined) return null;
    let year = +rfc[3];
    if (year < 100) year += 2000;
    const offset = parseOffset(rfc[7]);
    const ms = utcMs(year, month, +rfc[1], +rfc[4], +rfc[5], +(rfc[6] ?? 0), offset ?? TURKEY_OFFSET_MIN);
    return Number.isNaN(ms) ? null : new Date(ms);
  }

  return null;
}

// ---------- Görsel ----------

function isImageType(type: string | undefined, medium: string | undefined, url: string): boolean {
  if (medium) return medium === 'image';
  if (type) return type.startsWith('image/');
  return /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(url);
}

function firstImgInHtml(html: string): string | null {
  // Gömülü HTML entity olarak gelmiş olabilir
  const s = /&lt;img/i.test(html) ? decodeEntities(html) : html;
  const m = /<img[^>]+src\s*=\s*["']([^"']+)["']/i.exec(s);
  return m ? decodeEntities(m[1]) : null;
}

function findImage(item: Node, htmlSources: string[]): string | null {
  const candidates: string[] = [];
  const mediaNodes = [
    ...asArray(item['media:content']),
    ...asArray(item['media:group']).flatMap((g: Node) => asArray(g?.['media:content'])),
  ];
  for (const m of mediaNodes) {
    const url = m?.['@_url'];
    if (url && isImageType(m['@_type'], m['@_medium'], url)) candidates.push(url);
  }
  for (const t of asArray(item['media:thumbnail'])) if (t?.['@_url']) candidates.push(t['@_url']);
  for (const e of asArray(item.enclosure)) {
    const url = e?.['@_url'];
    if (url && isImageType(e['@_type'], undefined, url)) candidates.push(url);
  }
  // Atom: <link rel="enclosure" type="image/..." href="...">
  for (const l of asArray(item.link)) {
    if (l?.['@_rel'] === 'enclosure' && l['@_href'] && isImageType(l['@_type'], undefined, l['@_href'])) {
      candidates.push(l['@_href']);
    }
  }
  // Bazı yerli beslemeler (AA, Habertürk): <image>adres</image> ya da <image><url>adres</url></image>
  const img = item.image;
  if (img) candidates.push(typeof img === 'object' && 'url' in img ? textOf(img.url) : textOf(img));

  for (const html of htmlSources) {
    const found = html && firstImgInHtml(html);
    if (found) candidates.push(found);
  }
  return candidates.find((c) => c && c.trim()) ?? null;
}

/** RSS <category>Spor</category>, dc:subject ya da Atom <category term="Spor"/>; en çok 5 etiket */
function findTags(item: Node): string[] {
  return [...asArray(item.category), ...asArray(item['dc:subject'])]
    .map((c: Node) => cleanText(textOf(c) || c?.['@_term'] || ''))
    .filter((t) => t !== '')
    .slice(0, 5);
}

// ---------- Haber çıkarma ----------

interface RawItem {
  link: string | null;
  title: string;
  summaryHtml: string;
  dateText: string;
  imageHtml: string[]; // görsel aramak için HTML (özet + tam metin alanları; metinleri saklanmaz)
  sourceName: string | null; // Google News: <source>T24</source>
  node: Node;
}

function rssLink(item: Node): string | null {
  const link = textOf(item.link);
  if (link) return link;
  // Milliyet gibi bazı beslemeler haber linkini <atom:link href="..."/> olarak verir
  const atom = asArray(item['atom:link']).find(
    (l: Node) => l?.['@_href'] && (l['@_rel'] === undefined || l['@_rel'] === 'alternate'),
  );
  if (atom) return atom['@_href'];
  const guid = item.guid;
  const isPermaLink = typeof guid === 'object' ? guid?.['@_isPermaLink'] : undefined;
  const g = textOf(guid);
  if (g && isPermaLink !== 'false' && /^https?:\/\//i.test(g)) return g;
  return null;
}

function atomLink(entry: Node): string | null {
  const links = asArray(entry.link);
  const alt =
    links.find((l: Node) => typeof l === 'object' && (l['@_rel'] === undefined || l['@_rel'] === 'alternate') && l['@_href']) ??
    null;
  if (alt) return alt['@_href'];
  // Bazı beslemeler <link>adres</link> yazar (NTV'nin kanal bağlantısı gibi)
  const plain = links.map(textOf).find((t: string) => /^https?:\/\//i.test(t));
  return plain ?? null;
}

function extractRaw(doc: Node): { format: ParseResult['format']; items: RawItem[] } {
  if (doc.rss) {
    const channel = Array.isArray(doc.rss.channel) ? doc.rss.channel[0] : doc.rss.channel;
    return {
      format: 'rss',
      items: asArray(channel?.item).map((it: Node) => ({
        link: rssLink(it),
        title: textOf(it.title),
        summaryHtml: textOf(it.description),
        dateText: textOf(it.pubDate) || textOf(it['dc:date']) || textOf(it.published) || textOf(it.updated),
        imageHtml: [textOf(it.description), textOf(it['content:encoded'])],
        sourceName: textOf(it.source) || null,
        node: it,
      })),
    };
  }
  if (doc['rdf:RDF']) {
    return {
      format: 'rdf',
      items: asArray(doc['rdf:RDF'].item).map((it: Node) => ({
        link: textOf(it.link) || it?.['@_rdf:about'] || null,
        title: textOf(it.title),
        summaryHtml: textOf(it.description),
        dateText: textOf(it['dc:date']) || textOf(it.pubDate),
        imageHtml: [textOf(it.description), textOf(it['content:encoded'])],
        sourceName: null,
        node: it,
      })),
    };
  }
  if (doc.feed) {
    return {
      format: 'atom',
      items: asArray(doc.feed.entry).map((en: Node) => ({
        link: atomLink(en),
        title: textOf(en.title),
        summaryHtml: textOf(en.summary),
        dateText: textOf(en.published) || textOf(en.updated) || textOf(en.issued),
        imageHtml: [textOf(en.summary), textOf(en.content)],
        sourceName: null,
        node: en,
      })),
    };
  }
  throw new FeedParseError('RSS/Atom beslemesi değil');
}

/** Google News başlığındaki " - Kaynak" ekini, yalnızca <source> metniyle birebir uyuşuyorsa siler. */
export function stripGoogleNewsSuffix(title: string, sourceName: string | null): string {
  if (!sourceName) return title;
  const suffix = ' - ' + sourceName.trim();
  return title.endsWith(suffix) && title.length > suffix.length ? title.slice(0, -suffix.length).trim() : title;
}

export function parseFeed(xml: string, opts: ParseOptions): ParseResult {
  const now = opts.now ?? new Date();
  const maxItems = opts.maxItems ?? MAX_ITEMS_PER_FEED;
  const oldestAllowed = now.getTime() - MAX_ARTICLE_AGE_DAYS * 24 * 60 * 60 * 1000;
  const latestAllowed = now.getTime() + FUTURE_TOLERANCE_MS;

  let doc: Node;
  try {
    doc = parser.parse(xml.replace(DOCTYPE_RE, ''));
  } catch (e) {
    throw new FeedParseError(`XML ayrıştırılamadı: ${(e as Error).message}`);
  }
  const { format, items: raw } = extractRaw(doc);

  // Önce yalnızca tarihleri çöz, en yeniler önce sırala ve sınırı uygula; ağır temizlik sadece bunlara yapılır.
  const dated = raw.map((r) => ({ r, date: parseDate(r.dateText) }));
  dated.sort((a, b) => (b.date?.getTime() ?? -Infinity) - (a.date?.getTime() ?? -Infinity));
  const limited = dated.slice(0, maxItems);

  const result: ParseResult = {
    format,
    totalInFeed: raw.length,
    items: [],
    skippedOld: 0,
    skippedInvalid: 0,
    skippedDuplicate: 0,
    skippedOverLimit: Math.max(0, raw.length - maxItems),
    newestPublishedAt: null,
  };
  const seen = new Set<string>();

  for (const { r, date } of limited) {
    const url = normalizeUrl(r.link, opts.baseUrl);
    let title = cleanText(r.title);
    if (!url || !title) {
      result.skippedInvalid++;
      continue;
    }
    if (seen.has(url)) {
      result.skippedDuplicate++;
      continue;
    }
    seen.add(url);

    let publishedAt: string | null = null;
    if (date) {
      const t = date.getTime();
      if (t < oldestAllowed) {
        result.skippedOld++;
        continue;
      }
      // Rapor için kırpılmamış ham tarih: saat dilimi hatası (ör. "Z" yazıp yerel saat vermek) buradan görülür
      const rawIso = date.toISOString();
      if (!result.newestPublishedAt || rawIso > result.newestPublishedAt) result.newestPublishedAt = rawIso;
      // 1 saatten fazla ileri tarih (yanlış saat dilimi vb.) "şimdi" sayılır
      publishedAt = new Date(t > latestAllowed ? now.getTime() : t).toISOString();
    }

    let summary: string | null = null;
    let imageUrl: string | null = null;
    if (opts.feedType === 'google_news') {
      // Google News: özet yalnızca başlığı tekrar eder, görsel yok; " - Kaynak" eki silinir.
      title = stripGoogleNewsSuffix(title, r.sourceName ? cleanText(r.sourceName) : null);
    } else {
      const s = cleanText(r.summaryHtml);
      summary = s && s !== title ? truncate(s) : null;
      imageUrl = normalizeUrl(findImage(r.node, r.imageHtml), url);
    }

    result.items.push({ url, title: truncate(title, 500), summary, imageUrl, publishedAt, tags: findTags(r.node) });
  }
  return result;
}
