import { SUPPORT_EMAIL } from '../constants/app-info.ts';

/**
 * Gizlilik politikası ve Kullanım koşulları. Ekran da ileride web sayfası da bu veriyi çizer.
 * Dil: tarafsız ve resmî ("sen" ya da "siz" yok); uygulamanın geri kalanı "sen" dilindedir.
 * Toplanan veri, saklama süresi ya da hizmet sağlayıcı değişirse metin ve `effectiveDate` AYNI işte güncellenir.
 */

/** Yazı = paragraf, liste = maddeler */
export type LegalBlock = string | readonly string[];
export type LegalSection = { title: string; blocks: readonly LegalBlock[] };
export type LegalText = { title: string; effectiveDate: string; sections: readonly LegalSection[] };

export const PRIVACY_POLICY: LegalText = {
  title: 'Gizlilik politikası',
  effectiveDate: '29 Aralık 2026',
  sections: [
    {
      title: 'Genel bilgi',
      blocks: [
        'Bu politika, Muhbir uygulamasında hangi kişisel verilerin toplandığını, bu verilerin hangi amaçlarla kullanıldığını ve nasıl korunduğunu açıklar.',
        'Uygulama konum, rehber, fotoğraf, kamera ve mikrofon erişimi istemez. Uygulamada şu anda reklam gösterilmemekte ve reklam amaçlı izleme yapılmamaktadır.',
      ],
    },
    {
      title: 'Toplanan veriler ve kullanım amaçları',
      blocks: [
        [
          'Hesap bilgileri: ad, e-posta adresi ve şifre. Hesabın oluşturulması, giriş yapılması ve şifrenin yenilenmesi için kullanılır. Şifreler açık hâliyle değil, geri döndürülemeyen bir özet olarak saklanır.',
          'Tercihler: şehir, takip edilen kelimeler ve siteler, tema ve bildirim ayarları. İçeriğin ve bildirimlerin kişiye göre düzenlenmesi için kullanılır.',
          'Kullanım bilgileri: açılan haberler, kaydedilen haberler, bildirim geçmişi ve site ekleme denemeleri. Okunan haberlerin işaretlenmesi, kayıtların gösterilmesi, aynı haber için yeniden bildirim gönderilmemesi ve kötüye kullanımın önlenmesi için kullanılır.',
          'Cihaz ve oturum bilgileri: bildirim izni verildiğinde cihazın bildirim adresi ve işletim sistemi; giriş sırasında IP adresi ve cihaz ya da uygulama tanımı. Bildirimlerin iletilmesi ve oturumun yönetilmesi için kullanılır.',
          'Teknik kayıtlar: sunucuya yapılan isteklerin kaydı. IP adresi içerebilir; hataların giderilmesi ve güvenliğin sağlanması için kullanılır.',
          'Hata bilgileri: uygulamada bir hata ya da çökme oluştuğunda hatanın teknik açıklaması, açık ekranın adı, cihaz modeli, işletim sistemi ve uygulama sürümü. Uygulamanın tümüyle kapandığı çökmelerde cihazın bellek durumu ve dil ayarı gibi teknik bilgiler de iletilebilir. Yalnızca hataların giderilmesi için kullanılır; ad, e-posta adresi, şehir ve takip edilen içerikler eklenmez, bilgiler hesapla eşleştirilmez.',
        ],
      ],
    },
    {
      title: 'Google ve Apple ile giriş',
      blocks: [
        [
          'Google ile girişte ad, e-posta adresi, profil fotoğrafı bağlantısı ve Google hesap kimliği alınır. Profil fotoğrafı uygulamada kullanılmaz.',
          'Apple ile girişte e-posta adresi, Apple hesap kimliği ve onay verilmesi hâlinde ad alınır. E-posta adresinin gizlenmesi seçilirse yalnızca Apple tarafından oluşturulan yönlendirme adresi alınır.',
        ],
        'Bu yöntemlerle açılan hesaplarda Google ya da Apple şifresi Muhbir ile paylaşılmaz. Takip ve okuma bilgileri Google ve Apple’a iletilmez.',
      ],
    },
    {
      title: 'Cihazda saklanan veriler',
      blocks: [
        'Oturum bilgisi cihazda şifrelenmiş olarak saklanır. Tema tercihi, bildirim adresi ve görüntülenen görsellerin geçici kopyaları da cihazda tutulabilir.',
        'Uygulamanın internet bağlantısı olmadan da kullanılabilmesi için son görüntülenen haber listelerinin, kaydedilen haberlerin, takip edilen kelimelerin ve profil tercihlerinin (ad, şehir ve bildirim ayarları) bir kopyası cihazda tutulur. Bu kopyalar en çok 7 gün kullanılır; süresi dolanlar uygulamanın sonraki açılışında, tamamı ise oturum kapatıldığında ya da hesap silindiğinde cihazdan silinir.',
      ],
    },
    {
      title: 'Hizmet sağlayıcılar ve yurt dışına aktarım',
      blocks: [
        'Hizmetin sunulması için aşağıdaki sağlayıcılardan yararlanılır:',
        [
          'Supabase: veritabanı, kimlik doğrulama ve sunucu hizmetleri. Veriler Almanya’da (Frankfurt) saklanır.',
          'Expo, Apple ve Google: bildirimlerin cihaza iletilmesi. Bildirim metninde takip edilen kelime, site ya da şehir adı yer alabilir.',
          'Google ve Apple: bu yöntemler seçildiğinde kimlik doğrulama.',
          'E-posta gönderim hizmeti: şifre yenileme kodunun iletilmesi.',
          'Google Gemini: akşam özetinin hazırlanması. Yalnızca şehir adı, haber başlıkları ve kısa özetler iletilir; kullanıcı verisi paylaşılmaz.',
          'Sentry: hata bilgilerinin toplanması. Bilgiler Almanya’daki (Frankfurt) veri merkezinde saklanır. Hata iletilirken cihazın IP adresi, bağlantının doğal sonucu olarak Sentry’ye ulaşır; uygulama bu adresi hata bilgisine eklemez.',
          'Gmail: destek adresine gönderilen e-postaların saklanması.',
        ],
        'Bu sağlayıcıların sunucuları Türkiye dışında bulunduğundan veriler yurt dışında saklanır ve işlenir.',
        'Muhbir web sitesi Cloudflare üzerinden yayımlanır. Site ziyaret edildiğinde IP adresi Cloudflare tarafından işlenebilir.',
      ],
    },
    {
      title: 'Üçüncü taraf siteler',
      blocks: [
        'Haberler, yayımlayan kaynağın kendi sitesinde açılır. Bu sitelerde ilgili sitenin gizlilik ve çerez politikası geçerlidir.',
        'Haber görselleri ve site simgeleri doğrudan kaynağın sunucusundan yüklenir. Bu sırada IP adresi ilgili sunucu tarafından görülebilir.',
      ],
    },
    {
      title: 'Saklama süreleri',
      blocks: [
        [
          'Haberler ve okuma geçmişi: 14 gün.',
          'Bildirim geçmişi: 30 gün. Listeden silinen bildirimler de günlük bildirim sınırının uygulanması ve aynı bildirimin yinelenmemesi için bu sürenin sonuna kadar saklanır. Bir konuda son bildirimin hazırlandığı zaman, hesap silinene kadar saklanır.',
          'Site ekleme denemeleri: 1 gün geçtikten sonraki günlük temizlikte silinir.',
          'Cihazın bildirim adresi: ilgili cihazda oturum kapatılana ya da hesap silinene kadar. Şifre değiştirildiğinde diğer cihazların kaydı silinir.',
          'Hata bilgileri: 30 gün.',
          'Hesap bilgileri, tercihler ve kaydedilen haberler: kullanıcı tarafından değiştirilene ya da kaldırılana, en geç hesap silinene kadar.',
        ],
      ],
    },
    {
      title: 'Hesabın silinmesi',
      blocks: [
        'Hesap, Profil bölümündeki “Hesabımı sil” seçeneğiyle silinebilir. Hesap bilgileri, tercihler, okuma geçmişi, kaydedilen haberler, bildirim geçmişi, cihaz kaydı ve oturumlar veritabanından kalıcı olarak silinir. Bu işlem geri alınamaz.',
        'Kullanıcının eklediği bir haber sitesi ortak listede kalabilir; bu durumda kullanıcıyla ilişkisi kaldırılır. Hesapla eşleştirilmeyen hata bilgileri kendi saklama süresinin sonunda silinir. Destek yazışmaları ve sunucunun teknik kayıtları hesapla aynı anda silinmez; bunların silinmesi için destek adresine başvurulabilir.',
        'Google ve Apple hesaplarındaki Muhbir bağlantısı, ilgili hesabın ayarlarından kaldırılabilir.',
      ],
    },
    {
      title: 'KVKK kapsamındaki haklar',
      blocks: [
        '6698 sayılı Kişisel Verilerin Korunması Kanunu’nun 11. maddesi uyarınca ilgili kişiler şu haklara sahiptir:',
        [
          'Kişisel verilerinin işlenip işlenmediğini öğrenme ve işlenmişse bilgi talep etme',
          'İşlenme amacını ve verilerin amacına uygun kullanılıp kullanılmadığını öğrenme',
          'Verilerin yurt içinde ya da yurt dışında aktarıldığı üçüncü kişileri bilme',
          'Eksik ya da yanlış işlenen verilerin düzeltilmesini isteme',
          'Kanunda öngörülen şartlar çerçevesinde verilerin silinmesini ya da yok edilmesini isteme',
          'Düzeltme ve silme işlemlerinin, verilerin aktarıldığı üçüncü kişilere bildirilmesini isteme',
          'Verilerin yalnızca otomatik sistemlerle analiz edilmesi sonucu aleyhine çıkan bir sonuca itiraz etme',
          'Verilerin kanuna aykırı işlenmesi nedeniyle uğranılan zararın giderilmesini talep etme',
        ],
        `Başvurular ${SUPPORT_EMAIL} adresine yapılabilir ve en geç 30 gün içinde sonuçlandırılır. Başvuru sonucunun yeterli bulunmaması hâlinde Kişisel Verileri Koruma Kurulu’na şikâyette bulunulabilir.`,
      ],
    },
    {
      title: 'Değişiklikler',
      blocks: [
        'Toplanan verilerde, hizmet sağlayıcılarda ya da reklam uygulamasında değişiklik olması hâlinde bu politika güncellenir. Güncel metin ve yürürlük tarihi bu sayfada yayımlanır.',
      ],
    },
    {
      title: 'İletişim',
      blocks: [`Kişisel verilere ilişkin soru ve talepler için: ${SUPPORT_EMAIL}`],
    },
  ],
};

export const TERMS_OF_USE: LegalText = {
  title: 'Kullanım koşulları',
  effectiveDate: '29 Aralık 2026',
  sections: [
    {
      title: 'Hizmetin kapsamı',
      blocks: [
        'Muhbir, haber sitelerinde yayımlanan haberleri bir araya getiren bir uygulamadır. Haberlerin başlığı, kısa özeti, görseli ve bağlantısı gösterilir; haberin tamamı kaynağın kendi sitesinde okunur.',
        'Uygulamada hesap oluşturan kullanıcılar bu koşulları kabul etmiş sayılır. Uygulama şu anda ücretsizdir.',
      ],
    },
    {
      title: 'İçerik ve fikrî haklar',
      blocks: [
        'Haberlerin, görsellerin, site adlarının ve logoların hakları ilgili kaynaklara aittir. Haberlerin içeriğinden ve doğruluğundan haberi yayımlayan kaynak sorumludur.',
        'Haberlerin sıralanması ve kategorilere ayrılması otomatik olarak yapılır; hatalı sonuçlar oluşabilir.',
      ],
    },
    {
      title: 'Yapay zekayla hazırlanan özetler',
      blocks: [
        'Şehirlere ait akşam özetleri, haber başlıkları ve kısa özetler kullanılarak yapay zekayla hazırlanır. Özetler hata ya da eksiklik içerebilir; haberin aslı için kaynağa başvurulmalıdır.',
      ],
    },
    {
      title: 'Finans ve hava durumu bilgileri',
      blocks: [
        'Döviz, altın ve hava durumu bilgileri üçüncü taraf kaynaklardan alınır; gecikmeli ya da hatalı olabilir. Bu bilgiler yalnızca bilgilendirme amaçlıdır ve yatırım tavsiyesi niteliği taşımaz.',
      ],
    },
    {
      title: 'Hesap',
      blocks: [
        'Hesap; e-posta ve şifreyle ya da Google veya Apple ile oluşturulabilir. Giriş bilgilerinin gizliliğinden kullanıcı sorumludur. Hesap, Profil bölümünden her zaman silinebilir.',
      ],
    },
    {
      title: 'Kabul edilmeyen kullanım',
      blocks: [
        [
          'Başka bir kullanıcının hesabına yetkisiz erişmeye çalışmak',
          'Hizmetin çalışmasını bozacak ya da yavaşlatacak yoğunlukta istek göndermek',
          'Uygulamadaki içeriği otomatik araçlarla toplu olarak kopyalamak',
          'Uygulamayı hukuka aykırı amaçlarla kullanmak',
        ],
        'Bu koşulların ihlali hâlinde hesap kapatılabilir.',
      ],
    },
    {
      title: 'Hizmetin sürekliliği',
      blocks: [
        'Hizmetin kesintisiz çalışacağı, bütün haberlerin gösterileceği ya da bildirimlerin zamanında iletileceği garanti edilmez. Özellikler ve haber kaynakları değiştirilebilir ya da kaldırılabilir.',
      ],
    },
    {
      title: 'Telif hakkı bildirimleri',
      blocks: [
        `Hak sahipleri, içeriklerinin uygulamada yer almasını istemiyorsa ${SUPPORT_EMAIL} adresine başvurabilir. Başvuruda içeriğin ya da sitenin adresi ve hak sahipliğini gösteren bir açıklama yer almalıdır. Haklı bulunan başvurularda içerik kaldırılır.`,
      ],
    },
    {
      title: 'Değişiklikler ve iletişim',
      blocks: [
        `Bu koşullar güncellenebilir. Güncel metin ve yürürlük tarihi bu sayfada yayımlanır. Sorular için: ${SUPPORT_EMAIL}`,
      ],
    },
  ],
};
