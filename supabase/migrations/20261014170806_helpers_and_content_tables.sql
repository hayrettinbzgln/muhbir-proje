-- Muhbir: yardımcı fonksiyonlar ve içerik tabloları
-- İçerik tabloları herkesin ortak kullandığı veridir: kaynaklar, haberler, kelimeler, şehirler.

-- Türkçe küçük harf dönüşümü.
-- Postgres'in lower() fonksiyonu en_US yerelinde 'İ' -> 'i̇' (noktalı) ve 'I' -> 'i' üretiyor.
-- Bu fonksiyon önce Türkçe büyük harfleri elle çevirir, sonra boşlukları sadeleştirir.
create or replace function public.tr_normalize(input text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(regexp_replace(
    lower(translate(coalesce(input, ''), 'IİÇĞÖŞÜÂÎÛ', 'ıiçğöşüâîû')),
    '\s+', ' ', 'g'
  ));
$$;

-- updated_at alanını otomatik güncelleyen genel tetikleyici fonksiyonu
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 81 il. id = plaka kodu.
create table public.cities (
  id          smallint primary key check (id between 1 and 81),
  name        text not null unique,
  name_from   text not null,              -- bildirim metni için: "Bursa'dan", "Muş'tan"
  latitude    double precision not null,  -- hava durumu için il merkezi
  longitude   double precision not null,
  is_ambiguous boolean not null default false  -- "Ordu", "Batman" gibi başka anlamı olan adlar
);
comment on table public.cities is '81 il; hava durumu koordinatları ve bildirimlerdeki ek halleri';

-- Haber kaynakları. Tüm kullanıcılar için ortak havuz: bir site bir kez taranır.
create table public.sources (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  site_url        text not null unique,
  feed_url        text unique,                 -- bulunan RSS adresi; bulunana kadar boş
  feed_type       text not null default 'rss'
                  check (feed_type in ('rss', 'google_news')),
  status          text not null default 'pending'
                  check (status in ('pending', 'active', 'failed', 'disabled')),
  is_featured     boolean not null default false,   -- ana sayfadaki büyük kanallar
  display_order   smallint,
  fail_count      integer not null default 0,
  last_error      text,
  last_fetched_at timestamptz,
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now()
);
comment on table public.sources is 'Taranan haber siteleri; kullanıcıların eklediği siteler de burada ortak tutulur';
create index sources_status_idx on public.sources (status);
create index sources_featured_idx on public.sources (display_order) where is_featured;
create index sources_created_by_idx on public.sources (created_by);

-- Haberler. 14 gün sonra otomatik silinir (cleanup_old_data).
create table public.articles (
  id            uuid primary key default gen_random_uuid(),
  source_id     uuid not null references public.sources(id) on delete cascade,
  url           text not null unique,          -- aynı haber iki kez girmez
  title         text not null,
  summary       text,
  image_url     text,
  published_at  timestamptz,
  fetched_at    timestamptz not null default now(),
  search        tsvector generated always as (
                  to_tsvector('turkish',
                    public.tr_normalize(title) || ' ' || public.tr_normalize(summary))
                ) stored
);
comment on table public.articles is 'Toplanan haberler: yalnızca başlık, kısa özet ve link (tam metin yok)';
create index articles_published_idx on public.articles (published_at desc);
create index articles_source_published_idx on public.articles (source_id, published_at desc);
create index articles_fetched_idx on public.articles (fetched_at desc);
create index articles_search_idx on public.articles using gin (search);

-- Anahtar kelimeler. Ortak havuz: "galatasaray" bir kez saklanır, bir kez aranır.
create table public.keywords (
  id            uuid primary key default gen_random_uuid(),
  term          text not null unique,      -- normalleştirilmiş hali: "galatasaray"
  display_term  text not null,             -- ilk ekleyenin yazdığı hali: "Galatasaray"
  created_at    timestamptz not null default now(),
  constraint keywords_term_normalized check (term = public.tr_normalize(term)),
  constraint keywords_term_length check (char_length(term) between 2 and 50)
);

-- Haber <-> anahtar kelime eşleşmeleri
create table public.article_keywords (
  article_id  uuid not null references public.articles(id) on delete cascade,
  keyword_id  uuid not null references public.keywords(id) on delete cascade,
  matched_at  timestamptz not null default now(),
  primary key (article_id, keyword_id)
);
create index article_keywords_keyword_idx on public.article_keywords (keyword_id, matched_at desc);

-- Haber <-> şehir eşleşmeleri
create table public.article_cities (
  article_id  uuid not null references public.articles(id) on delete cascade,
  city_id     smallint not null references public.cities(id) on delete cascade,
  matched_at  timestamptz not null default now(),
  primary key (article_id, city_id)
);
create index article_cities_city_idx on public.article_cities (city_id, matched_at desc);

-- Yapay zeka ile üretilen akşam şehir özetleri. Şehir başına günde bir tane.
create table public.city_digests (
  id           uuid primary key default gen_random_uuid(),
  city_id      smallint not null references public.cities(id) on delete cascade,
  digest_date  date not null,
  items        jsonb not null default '[]'::jsonb,   -- [{ "text": "...", "article_url": "...", "source": "..." }]
  model        text,
  created_at   timestamptz not null default now(),
  unique (city_id, digest_date)
);

-- Döviz ve altın kurları. Sunucu periyodik olarak günceller.
create table public.market_rates (
  code        text primary key,         -- 'USD', 'EUR', 'GBP', 'GRAM_ALTIN', 'CEYREK_ALTIN'
  name        text not null,
  buying      numeric(14, 4),
  selling     numeric(14, 4),
  change_pct  numeric(7, 2),
  source      text not null,
  updated_at  timestamptz not null default now()
);

-- Gündemdeki konular. Son saatlerdeki haberlerden hesaplanır.
create table public.trending_topics (
  id             uuid primary key default gen_random_uuid(),
  term           text not null,
  article_count  integer not null,
  score          real not null,
  computed_at    timestamptz not null default now()
);
create index trending_topics_computed_idx on public.trending_topics (computed_at desc, score desc);
