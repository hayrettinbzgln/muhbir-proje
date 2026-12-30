// Siteyi uygulamadaki metinlerden üretir: node site/uret.mjs → site/cikti/ (Cloudflare'a bu klasör yüklenir)
import { cpSync, writeFileSync } from 'node:fs';
const here = new URL('./', import.meta.url);
cpSync(new URL('dosyalar/', here), new URL('cikti/', here), { recursive: true });
const { PRIVACY_POLICY, TERMS_OF_USE } = await import('../src/lib/legal-texts.ts');
const { SUPPORT_EMAIL } = await import('../src/constants/app-info.ts');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replaceAll(SUPPORT_EMAIL, `<a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>`);
const page = (title, desc, body, cur) => `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta name="theme-color" content="#FBFAF7" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#131411" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/favicon.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/stil.css">
</head>
<body>
<header><a class="ad" href="/"><img src="/simge.png" alt="" width="36" height="36">Muhbir</a></header>
<main>
${body}
</main>
<footer><nav aria-label="Sayfalar">${[['/gizlilik', 'Gizlilik politikası'], ['/kosullar', 'Kullanım koşulları'], ['/destek', 'Destek']].map(([h, t]) => `<a href="${h}"${h === cur ? ' aria-current="page"' : ''}>${t}</a>`).join('\n')}</nav></footer>
</body>
</html>
`;
const legal = (t) => `<h1>${t.title}</h1>\n<p class="tarih">Yürürlük tarihi: ${t.effectiveDate}</p>\n` + t.sections.map((s) => `<section>\n<h2>${esc(s.title)}</h2>\n${s.blocks.map((b) => typeof b === 'string' ? `<p>${esc(b)}</p>` : `<ul>\n${b.map((i) => `<li>${esc(i)}</li>`).join('\n')}\n</ul>`).join('\n')}\n</section>`).join('\n');
const out = (n, h) => writeFileSync(new URL(`cikti/${n}`, here), h);
out('gizlilik.html', page('Gizlilik politikası | Muhbir', 'Muhbir uygulamasında toplanan veriler, kullanım amaçları ve haklar.', legal(PRIVACY_POLICY), '/gizlilik'));
out('kosullar.html', page('Kullanım koşulları | Muhbir', 'Muhbir uygulamasının kullanım koşulları.', legal(TERMS_OF_USE), '/kosullar'));
const faq = [
  ['Hesap nasıl silinir?', 'Uygulamada Profil sekmesinin en altındaki “Hesabımı sil” seçeneği kullanılır. Hesap ve hesaba bağlı veriler kalıcı olarak silinir.'],
  ['Şifre unutulduğunda ne yapılır?', 'Giriş ekranındaki “Şifremi unuttum” bağlantısına dokunulur. E-posta adresine 6 haneli bir kod gönderilir ve bu kodla yeni şifre belirlenir.'],
  ['Bir haber sitesi nasıl eklenir?', 'Profil sekmesinde Siteler, ardından “Site ekle” açılır. Hazır listeden seçim yapılabilir ya da sitenin adresi yazılabilir. Haber akışı sunmayan siteler eklenemez.'],
  ['Bildirimler nasıl kapatılır?', 'Her kelime ve sitenin bildirimi, listedeki zil simgesinden ayrı ayrı kapatılabilir. Şehir haberleri ve sessiz saatler Profil sekmesindeki “Bildirim ayarları” bölümünden düzenlenir. Bütün bildirimleri kapatmak için telefonun ayarları kullanılır.'],
  ['Haberin içeriğinde bir hata var, kime bildirilir?', 'Haberler kaynak sitelere aittir. İçerikle ilgili düzeltme talepleri haberi yayımlayan siteye iletilmelidir.'],
];
out('destek.html', page('Destek | Muhbir', 'Muhbir uygulaması için destek ve sık sorulan sorular.', `<h1>Destek</h1>\n<p class="giris">Soru, öneri ve hata bildirimleri için: ${esc(SUPPORT_EMAIL)}</p>\n${faq.map(([q, a]) => `<section>\n<h2>${q}</h2>\n<p>${a}</p>\n</section>`).join('\n')}`, '/destek'));
out('index.html', page('Muhbir', 'Takip edilen konulardaki haberleri tek yerde toplayan haber uygulaması.', `<div class="kapak">
<img src="/simge.png" alt="Muhbir simgesi: gazete okuyan muhabir" width="144" height="144">
<h1>Takip ettiğin konu haber olunca Muhbir haber verir.</h1>
<p class="giris">Kelimelerini ve sitelerini seç. Haberler tek yerde toplansın, şehrinin günü her akşam kısa bir özetle gelsin.</p>
<p class="tarih">Yakında App Store’da.</p>
</div>`, '/'));
out('404.html', page('Sayfa bulunamadı | Muhbir', 'Sayfa bulunamadı.', `<h1>Sayfa bulunamadı</h1>\n<p class="giris">Aranan sayfa taşınmış ya da kaldırılmış olabilir. <a href="/">Ana sayfaya dön</a></p>`, ''));
