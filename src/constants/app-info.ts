/** Uygulamanın dışarıya görünen adres ve adları. */

export const APP_NAME = 'Muhbir';

export const SUPPORT_EMAIL = 'muhbirapp@gmail.com';
export const SUPPORT_MAIL_URL = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Muhbir destek')}`;

const WEB_HOME = 'https://muhbir-app.muhbirapp.workers.dev';
/** Web sitesi (kaynağı `site/`). Uygulama içindeki metinler buradan değil, `legal-texts.ts`ten açılır. */
export const WEB_URLS = {
  home: `${WEB_HOME}/`,
  privacy: `${WEB_HOME}/gizlilik`,
  terms: `${WEB_HOME}/kosullar`,
  support: `${WEB_HOME}/destek`,
} as const;

/** Veri kaynakları (Hakkında ve Piyasalar). Open-Meteo bağlantı ve lisans adını şart koşar. */
export const CREDIT_URLS = {
  openMeteo: 'https://open-meteo.com/',
  ccBy: 'https://creativecommons.org/licenses/by/4.0/deed.tr',
  tcmb: 'https://www.tcmb.gov.tr/',
  gramhane: 'https://gramhane.com/',
  truncgil: 'https://finans.truncgil.com/',
} as const;
