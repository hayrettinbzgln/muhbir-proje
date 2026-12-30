// Manşet kümeleme (saf modül: ağ ve veritabanı yok; testi tests/refresh_home_test.ts).
// Aynı olayı anlatan haberler başlık benzerliğiyle bir araya gelir; en çok FARKLI kanalda çıkan olay öne geçer.
//
// Benzerlik: başlıktaki köklerin seyreklik ağırlıklı kosinüsü. Seyrek kelime ("roboski") çok, sık kelime ("türkiye") az sayılır.
// Zincirleme birleşme olmasın diye kümeler ORTALAMA benzerlikle birleşir (A~B ve B~C, A ile C'yi tek başına birleştirmez).

import { fold } from '../_shared/text.ts';

export interface HeadlineInput {
  id: string;
  sourceId: string;
  title: string;
  hasImage: boolean;
  /** Haberin sıralama zamanı (ms) */
  at: number;
}

export interface Headline {
  /** Temsil eden haber */
  articleId: string;
  channelCount: number;
  /** Kümedeki bütün haberler (temsilci dahil) */
  articleIds: string[];
}

export const MAX_HEADLINES = 8;
export const MIN_CHANNELS = 3;
export const WINDOW_MS = 12 * 60 * 60 * 1000;

/** İki kümenin birleşmesi için gereken ortalama benzerlik */
const MERGE_SIMILARITY = 0.3;
/** İki başlığın ilişkili sayılması için gereken en az ortak kök: tek ortak ad ("Galatasaray") yetmez */
const MIN_SHARED = 2;
/** Yenilik: bu süre geçtikçe puan yarıya iner */
const HALF_LIFE_MS = 8 * 60 * 60 * 1000;

// Olayı anlatmayan kelimeler: bağlaçlar, haber kalıpları, soru/liste başlığı kelimeleri
const STOP_WORDS = new Set(
  (`acaba ama ancak artik aslinda ayni az bazi belli ben beri bile bin bir biri birlikte biz boyle bu bugun buna bunu
  cok cunku da daha de defa degil diye dolayi dun en etti eden edildi fakat gibi gore ha hala hangi hatta hem henuz hep her
  hic icin ile ilgili ilk ise iste kac kadar karsi kez ki kim kimdir mi mu milyon milyar nasil ne neden nedir nerede ni o olan olarak
  oldu olacak olsa on ona once onemli onu oyle peki sadece saat sen siz son sonra su sey tek tum tl var ve veya ya yani yeni yine yok yuzde
  zaman arasinda uzerine uzerinden icinde sonrasi oncesi sirasinda
  dakika haber haberi haberleri haberler canli video foto galeri izle gundem gelisme gelismeler flas ozel sicak
  aciklama aciklamasi aciklandi acikladi duyurdu dedi soyledi konustu iddia iddiasi ortaya cikti geldi yapti yapildi basladi
  dikkat ceken kritik buyuk sok flash ani detay detaylar detaylari goruntu goruntuler bomba mesaj mesaji
  ocak subat mart nisan mayis haziran temmuz agustos eylul ekim kasim aralik
  pazartesi sali carsamba persembe cuma cumartesi pazar`).split(/\s+/),
);

/** Başlığın olay anlatan kökleri. Kesme işaretinden sonraki ek atılır; kelimenin ilk 5 harfi kök sayılır. */
export function titleStems(title: string): string[] {
  const words = fold(title)
    .replace(/(\p{L}|\p{N})['’‘`´](\p{L}+)/gu, '$1')
    .split(/[^\p{L}\p{N}]+/u);
  const stems = new Set<string>();
  for (const word of words) {
    if (word.length < 2 || STOP_WORDS.has(word)) continue;
    // Yıl her başlıkta geçebilir; öbür sayılar ("199", "903") olayı iyi ayırt eder
    if (/^(19|20)\d\d$/.test(word) || /^\d$/.test(word)) continue;
    stems.add(/^\d/.test(word) ? word : word.slice(0, 5));
  }
  return [...stems];
}

/** Gazetelerin resmî ilanları haber değildir: "T.C. BİTLİS 1. ASLİYE HUKUK MAHKEMESİ", "… İCRA DAİRESİ" */
export function isLegalNotice(title: string): boolean {
  const t = fold(title).trim();
  return /\b(mahkemesi|hakimligi|icra dairesi|icra mudurlugu|satis memurlugu)( hakimligi)?('?n?den)?( ilan\w*)?$/.test(t) &&
    !/\p{Ll}/u.test(title);
}

/** Aramadan tıklama almak için yazılan kalıp başlıklar olay anlatmaz: "Son dakika Muğla'da deprem mi oldu? Az önce nerede oldu?" */
export function isTemplateTitle(title: string): boolean {
  return /\b(m[iu] oldu|nerede oldu|ne zaman|saat kacta|hangi kanalda)\b/.test(fold(title));
}

type Doc = { index: number; stems: Map<string, number> };

function similarity(a: Doc, b: Doc): number {
  const [small, large] = a.stems.size <= b.stems.size ? [a, b] : [b, a];
  let shared = 0;
  let dot = 0;
  for (const [stem, weight] of small.stems) {
    const other = large.stems.get(stem);
    if (other === undefined) continue;
    shared += 1;
    dot += weight * other;
  }
  return shared >= MIN_SHARED ? dot : 0;
}

/** Haberleri olaylara ayırır (kanal şartı aranmaz). Dönen dizinler `items` içindeki sıradır. */
export function clusterTitles(items: readonly HeadlineInput[]): number[][] {
  const stemLists = items.map((item) => titleStems(item.title));
  const frequency = new Map<string, number>();
  for (const stems of stemLists) for (const s of stems) frequency.set(s, (frequency.get(s) ?? 0) + 1);

  // Ağırlık vektörleri birim uzunlukta: çarpımları doğrudan kosinüs benzerliğidir
  const docs: Doc[] = stemLists.map((stems, index) => {
    const weights = stems.map((s) => Math.log(1 + items.length / frequency.get(s)!));
    const norm = Math.sqrt(weights.reduce((sum, w) => sum + w * w, 0)) || 1;
    return { index, stems: new Map(stems.map((s, i) => [s, weights[i] / norm])) };
  });

  // Yalnızca ortak kökü olan çiftler hesaplanır
  const byStem = new Map<string, number[]>();
  docs.forEach((doc) => {
    for (const stem of doc.stems.keys()) byStem.set(stem, [...(byStem.get(stem) ?? []), doc.index]);
  });
  const links: Map<number, number>[] = docs.map(() => new Map());
  const pairs: { a: number; b: number; sim: number }[] = [];
  for (const doc of docs) {
    const candidates = new Set<number>();
    for (const stem of doc.stems.keys()) for (const j of byStem.get(stem)!) if (j > doc.index) candidates.add(j);
    for (const j of candidates) {
      const sim = similarity(doc, docs[j]);
      if (sim <= 0) continue;
      links[doc.index].set(j, sim);
      links[j].set(doc.index, sim);
      if (sim >= MERGE_SIMILARITY) pairs.push({ a: doc.index, b: j, sim });
    }
  }
  pairs.sort((x, y) => y.sim - x.sim || x.a - y.a || x.b - y.b);

  // En benzer çiftten başlayarak: iki küme ancak BÜTÜN çiftlerinin ortalaması yeterliyse birleşir
  const clusterOf = docs.map((_, i) => i);
  const members = new Map<number, number[]>(docs.map((_, i) => [i, [i]]));
  for (const { a, b } of pairs) {
    const ca = clusterOf[a];
    const cb = clusterOf[b];
    if (ca === cb) continue;
    const ma = members.get(ca)!;
    const mb = members.get(cb)!;
    let total = 0;
    for (const i of ma) for (const j of mb) total += links[i].get(j) ?? 0;
    if (total / (ma.length * mb.length) < MERGE_SIMILARITY) continue;
    ma.push(...mb);
    for (const j of mb) clusterOf[j] = ca;
    members.delete(cb);
  }
  return [...members.values()];
}

/** Kümeyi en iyi anlatan haber: görselli, bilgi veren başlıklı, öbür başlıklara benzeyen, yeni. */
function representative(cluster: HeadlineInput[]): HeadlineInput {
  const newest = Math.max(...cluster.map((i) => i.at));
  const stems = cluster.map((i) => new Set(titleStems(i.title)));
  const score = (item: HeadlineInput, index: number) => {
    const own = stems[index];
    let common = 0;
    for (const other of stems) for (const s of own) if (other !== own && other.has(s)) common += 1;
    const central = own.size > 0 && cluster.length > 1 ? common / (own.size * (cluster.length - 1)) : 0;
    const teasing = /[?…]|\.\.\.|!/.test(item.title) || /son dakika/.test(fold(item.title));
    const short = own.size < 4;
    const ageHours = (newest - item.at) / 3_600_000;
    return (item.hasImage ? 2 : 0) + central - (teasing ? 0.5 : 0) - (short ? 0.5 : 0) - Math.min(ageHours * 0.1, 1);
  };
  return cluster.map((item, i) => ({ item, s: score(item, i) })).sort((a, b) => b.s - a.s || b.item.at - a.item.at)[0].item;
}

/** Son 12 saatin haberlerinden manşet listesi: en az 3 farklı kanal, en fazla 8 olay. Yeterli olay yoksa liste kısa kalır. */
export function buildHeadlines(all: readonly HeadlineInput[], now: number): Headline[] {
  const items = all.filter(
    (i) => i.at > now - WINDOW_MS && i.at <= now && !isLegalNotice(i.title) && !isTemplateTitle(i.title),
  );
  return clusterTitles(items)
    .map((indexes) => {
      const cluster = indexes.map((i) => items[i]);
      // Kanal başına yalnızca en yeni haber sayılır: aynı kanaldan çok haber puanı şişirmez
      const latest = new Map<string, number>();
      for (const i of cluster) latest.set(i.sourceId, Math.max(latest.get(i.sourceId) ?? 0, i.at));
      const freshness = [...latest.values()].reduce((sum, at) => sum + 0.5 ** ((now - at) / HALF_LIFE_MS), 0);
      return { cluster, channels: latest.size, score: freshness };
    })
    .filter((c) => c.channels >= MIN_CHANNELS)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_HEADLINES)
    .map(({ cluster, channels }) => ({
      articleId: representative(cluster).id,
      channelCount: channels,
      articleIds: cluster.map((i) => i.id),
    }));
}
