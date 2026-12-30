-- Site yönetimi, Migration 1: şema (rapor Bölüm 4 §2a, §2b tablo).
-- Yalnızca EKLEME: yeni sütunlar (site_key, resumed_at), uzunluk kısıtları, indeks ve deneme sayacı tablosu.
-- Mevcut uygulama ve ingest-news bu sütunları ve tabloyu kullanmıyor.
-- Geri dönüş (yeni migration): drop table public.source_add_attempts;
--   alter table public.sources drop constraint sources_site_url_len, drop constraint sources_feed_url_len,
--     drop constraint sources_name_len, drop column site_key, drop column resumed_at;

-- a) sources: site_key (havuz araması, Y13), resumed_at (Y19), uzunluk kısıtları
alter table public.sources
  add column site_key   text,
  add column resumed_at timestamptz;

-- 12 mevcut kaynak: baştaki şema ve www. atılır, sondaki / atılır (Y13).
-- Yol harfi olduğu gibi kalır (lower() kullanılmaz; site_url zaten küçük harf alan adıyla saklı).
update public.sources
   set site_key = regexp_replace(
                    regexp_replace(site_url, '^https?://(www\.)?', ''),
                    '/+$', '');

alter table public.sources
  alter column site_key set not null,
  add constraint sources_site_key_len check (char_length(site_key) between 1 and 500),
  add constraint sources_site_url_len check (char_length(site_url) <= 500),
  add constraint sources_feed_url_len check (feed_url is null or char_length(feed_url) <= 2048),
  add constraint sources_name_len     check (char_length(btrim(name)) between 1 and 60);

create index sources_site_key_idx on public.sources (site_key);   -- teklik YOK (Y13)

comment on column public.sources.site_key is
  'Havuz araması anahtarı: şema ve baştaki www. atılmış, sondaki / atılmış site adresi (Y13). Teklik yok; Edge Function canonicalSite() ile aynı değeri üretir.';
comment on column public.sources.resumed_at is
  'Takipçisiz kaynak yeniden takip edildiğinde dolar (follow_source); 3 gün kuralı bu andan yeniden başlar (Y19).';

-- b) source_add_attempts: site ekleme deneme sayacı ve olumsuz önbellek (Y16, Y33)
create table public.source_add_attempts (
  id         bigint generated always as identity primary key,
  user_id    uuid   not null references public.profiles(id) on delete cascade,
  site_key   text   not null check (char_length(site_key) between 1 and 500),
  result     text   check (result in ('ok','no_feed','feed_stale','unreachable','blocked','timeout','error')),
  created_at timestamptz not null default now()
);
alter table public.source_add_attempts enable row level security;
-- Politika BİLEREK yok: RLS açık + politika yok = anon ve authenticated hiçbir şey göremez/yazamaz.
-- Yalnızca service_role (RLS'i atlar) erişir. Varsayılan yetkiler de ayrıca kapatılır (1d bulgusu):
revoke all on public.source_add_attempts from anon, authenticated;

create index source_add_attempts_user_idx on public.source_add_attempts (user_id, created_at desc);
create index source_add_attempts_site_idx on public.source_add_attempts (site_key, created_at desc)
  where result in ('no_feed','feed_stale');

comment on table public.source_add_attempts is
  'add-source deneme sayacı (saatte 10, günde 30) ve 30 dk olumsuz önbellek. Yalnızca service_role erişir; 1 günden eskisi cleanup_old_data ile silinir.';
