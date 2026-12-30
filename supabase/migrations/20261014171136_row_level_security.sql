-- Muhbir: güvenlik kuralları (Row Level Security)
-- Kural: RLS açık olup kuralı olmayan işlem REDDEDİLİR.
-- Ortak içerik: giriş yapmış herkes okur, yalnızca sunucu (service role) yazar.
-- Kullanıcı verisi: herkes yalnızca kendi satırlarını görür ve değiştirir.

alter table public.cities           enable row level security;
alter table public.sources          enable row level security;
alter table public.articles         enable row level security;
alter table public.keywords         enable row level security;
alter table public.article_keywords enable row level security;
alter table public.article_cities   enable row level security;
alter table public.city_digests     enable row level security;
alter table public.market_rates     enable row level security;
alter table public.trending_topics  enable row level security;
alter table public.profiles         enable row level security;
alter table public.user_sources     enable row level security;
alter table public.user_keywords    enable row level security;
alter table public.devices          enable row level security;
alter table public.saved_articles   enable row level security;
alter table public.read_articles    enable row level security;
alter table public.notifications    enable row level security;

-- Ortak içerik: okuma
create policy "Şehirler herkese açık" on public.cities
  for select to anon, authenticated using (true);
create policy "Kaynaklar giriş yapanlara açık" on public.sources
  for select to authenticated using (true);
create policy "Haberler giriş yapanlara açık" on public.articles
  for select to authenticated using (true);
create policy "Kelimeler giriş yapanlara açık" on public.keywords
  for select to authenticated using (true);
create policy "Kelime eşleşmeleri giriş yapanlara açık" on public.article_keywords
  for select to authenticated using (true);
create policy "Şehir eşleşmeleri giriş yapanlara açık" on public.article_cities
  for select to authenticated using (true);
create policy "Şehir özetleri giriş yapanlara açık" on public.city_digests
  for select to authenticated using (true);
create policy "Kurlar giriş yapanlara açık" on public.market_rates
  for select to authenticated using (true);
create policy "Gündem giriş yapanlara açık" on public.trending_topics
  for select to authenticated using (true);

-- Profil: kendi profilini gör ve güncelle (oluşturma tetikleyiciyle, silme hesapla birlikte)
create policy "Kendi profilini gör" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "Kendi profilini güncelle" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Takip edilen siteler
create policy "Kendi sitelerini gör" on public.user_sources
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Site takip et" on public.user_sources
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Site bildirim ayarı" on public.user_sources
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Site takibini bırak" on public.user_sources
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Takip edilen kelimeler (ekleme follow_keyword fonksiyonu ile yapılır)
create policy "Kendi kelimelerini gör" on public.user_keywords
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Kelime bildirim ayarı" on public.user_keywords
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Kelime takibini bırak" on public.user_keywords
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Cihazlar (kayıt register_device fonksiyonu ile yapılır)
create policy "Kendi cihazlarını gör" on public.devices
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Cihazını kaldır" on public.devices
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Kaydedilenler
create policy "Kaydedilenleri gör" on public.saved_articles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Haber kaydet" on public.saved_articles
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Kayıttan çıkar" on public.saved_articles
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Okunanlar
create policy "Okunanları gör" on public.read_articles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Okundu işaretle" on public.read_articles
  for insert to authenticated with check ((select auth.uid()) = user_id);

-- Bildirimler: yalnızca okunur
create policy "Kendi bildirimlerini gör" on public.notifications
  for select to authenticated using ((select auth.uid()) = user_id);
