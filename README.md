# Muhbir

Muhbir, takip edilen kelimeler ve haber siteleriyle ilgili haberleri tek yerde toplayan Türkçe bir mobil haber uygulamasıdır. Haberleri telefon değil sunucu toplar; uygulama hazır listeleri okur.

Yazılım Tasarımı ve Mimarisi dersi projesi, Bandırma Onyedi Eylül Üniversitesi, Yazılım Mühendisliği 3. sınıf.

- Mehmet Hayrettin Bozoğlan, 2411505053
- Seymen Haluk İzkübarlas, 2411505048

## Özellikler

- E-posta, Google ve Apple ile giriş
- Kelime ve site takibi, listede olmayan haber sitesini adresiyle ekleme
- Konuya göre gruplanan bildirimler ve sessiz saatler
- Seçilen şehir için her akşam günün özeti
- Ana sayfada gündem, hava durumu ve kurlar
- Haberlerde arama ve haber kaydetme

## Teknolojiler

| Katman | Teknoloji |
| --- | --- |
| Mobil | React Native, Expo (Expo Router), TypeScript |
| Veritabanı | PostgreSQL (Supabase), satır düzeyinde güvenlik (RLS) |
| Sunucu kodu | Supabase Edge Functions (Deno, TypeScript) |
| Zamanlama | pg_cron |
| Şehir özeti | Gemini |

## Klasör yapısı

```
src/app          Ekranlar (dosya adı = sayfa adresi)
src/components   Ekran parçaları
src/hooks        Ekranların veri okuma kancaları
src/lib          Depolar ve iş kuralları (testleri yanında: *.test.ts)
src/providers    Oturum ve profil
supabase/migrations   Veritabanı şeması (tarih sırasıyla)
supabase/functions    Sunucu fonksiyonları ve testleri
site             Tanıtım sitesi ve yasal metinlerin üreticisi
```

## Kurulum

Gerekenler: Node.js, Supabase projesi ve telefonda Expo Go.

```bash
npm install
```

`.env.example` dosyasını `.env` adıyla kopyala, Supabase adresini ve publishable anahtarını yaz. Sonra:

```bash
npx expo start
```

Çıkan QR kodu telefonla okut. Sunucu tarafı için `supabase/migrations` dosyaları tarih sırasıyla uygulanır, `supabase/functions` altındaki fonksiyonlar yüklenir. Gemini gibi servislerin anahtarları depoda bulunmaz, yalnızca sunucuda tanımlanır. Telefona anlık bildirim gönderimi Expo Go'da çalışmaz, ayrı bir derleme gerekir.

## Testler

```bash
npx tsc --noEmit
node --test "src/**/*.test.ts"
npx deno@2.9.6 test --node-modules-dir=none supabase/functions/tests/
```
