// Bugün akışına girmeyecek başlıklar (saf modül; testi tests/home_feed_test.ts): arama tuzağı, ilan, galeri, tek kelime.
// Kural: soru kalıbı elenir, aynı konuyu anlatan gerçek haber kalır ("deprem mi oldu?" elenir, "4,4 büyüklüğünde deprem" kalır).

import { fold } from '../_shared/text.ts';
import { isLegalNotice } from './headlines.ts';

const BAIT: [string, RegExp][] = [
  ['kimdir', /\b(kimdir|kac yasinda|aslen nereli|nereli(,| ve|\?|$)|kiminle evli|neden oldu\? .*kim)/],
  ['ne zaman', /\bne zaman\b.*\?|\bne zaman$|\bsaat kacta\b|\bhangi (gun|gunde|tarihte)\b.*\?/],
  ['… mı?', /\b(basladi|aciklandi|belli oldu|yayinlandi|yayimlandi|yatti|geldi|cikti|bitti|uzatildi|tatil|ucretsiz|bedava|acik|kapali|yarim gun|resmi tatil) m[iu](\b.*\?|,|$)/],
  ['… mı?', /\b(bolum|bu aksam|bugun|yarin|okul(lar)?|maci?|turkce) (var|yok) m[iu]\b/],
  ['deprem mi oldu', /\bm[iu] oldu\b|\bnerede oldu\b|\bson depremler\b/],
  ['yayın', /\bcanli izle|\bhangi kanalda\b|\byayin akisi\b|\byeni bolum\b|\bfragman(i)? izle|\bsifresiz\b/],
  ['şans oyunu', /\b(sans topu|super loto|sayisal loto|cilgin sayisal|on numara|milli piyango (sonuc|cekilis)|cekilis sonuc)/],
  ['burç', /\bburc(u|lar|lari|larin|yorum)?\b|\bastroloji/],
  ['vakit', /\b(namaz|iftar|imsak|sahur|ezan) (vakti|vakitleri|saati|saatleri)\b/],
  ['fiyat sorusu', /\bkac (tl|lira|para)\b|\bne kadar (oldu|olacak|olur)\b.*\?|\bfiyati ne kadar/],
  ['sorgulama', /\b(sorgulama|basvuru|sonuc) (ekrani|sayfasi|linki)\b|\bnasil (yapilir|alinir|izlenir|sorgulanir|basvurulur|hesaplanir)\b|\btaban puan/],
  ['liste sorusu', /\b(nerede, hangi|kacinci sirada|hangi kararlar var|ne demek\?|konusu ne|oyunculari kim|bulmaca)\b|\bhava nasil olacak/],
  ['derleme', /^bugun ne oldu\b|^\d+ saniyede\b|^(gunun|haftanin) (ozeti|onemli gelismeleri)\b/],
  ['ilan', /\badvertorial\b|\bsponsorlu\b|\bfiyat avantaji\b|\bdijipol\b|\bilan(i|en)? metni\b/],
];

const PAGE = /\/(resmi-ilanlar|foto-galeri|fotogaleri|video-galeri|galeri|foto|advertorial)\/|\/galeri-/;

/** Elenme nedeni; haber akışa girebilirse null */
export function rejectReason(title: string, url: string): string | null {
  if (isLegalNotice(title)) return 'resmî ilan';
  if (PAGE.test(url)) return url.includes('/resmi-ilanlar/') ? 'resmî ilan' : 'galeri';
  if (title.trim().split(/\s+/).length < 2) return 'tek kelime';
  const t = fold(title);
  return BAIT.find(([, re]) => re.test(t))?.[0] ?? null;
}
