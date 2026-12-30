-- Muhbir: kullanıcıya ait tablolar
-- Hepsi auth.users'a bağlı ve "on delete cascade": hesap silinince her şey zincirleme silinir.

create table public.profiles (
  id                    uuid primary key references auth.users(id) on delete cascade,
  display_name          text check (char_length(display_name) <= 50),
  city_id               smallint references public.cities(id) on delete set null,
  city_mode             text not null default 'digest'
                        check (city_mode in ('digest', 'instant', 'off')),
  quiet_hours_enabled   boolean not null default true,
  quiet_start           time not null default '23:00',
  quiet_end             time not null default '08:00',
  theme                 text not null default 'system'
                        check (theme in ('system', 'light', 'dark')),
  onboarding_completed  boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
comment on column public.profiles.city_mode is 'digest = 20:00 yapay zeka özeti, instant = anlık gruplanmış bildirim, off = kapalı';
create index profiles_city_idx on public.profiles (city_id);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Takip edilen siteler
create table public.user_sources (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  source_id   uuid not null references public.sources(id) on delete cascade,
  notify      boolean not null default false,  -- site bildirimleri varsayılan kapalı (çok gürültülü olur)
  created_at  timestamptz not null default now(),
  primary key (user_id, source_id)
);
create index user_sources_source_idx on public.user_sources (source_id);

-- Takip edilen anahtar kelimeler
create table public.user_keywords (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  keyword_id  uuid not null references public.keywords(id) on delete cascade,
  notify      boolean not null default true,
  created_at  timestamptz not null default now(),
  primary key (user_id, keyword_id)
);
create index user_keywords_keyword_idx on public.user_keywords (keyword_id);

-- Bildirim gönderilecek cihazlar
create table public.devices (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  push_token    text not null unique,
  platform      text not null check (platform in ('ios', 'android')),
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);
create index devices_user_idx on public.devices (user_id);

-- Kaydedilen haberler. Haberin kopyasını tutar; asıl haber silinse bile kalır.
create table public.saved_articles (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  article_id   uuid references public.articles(id) on delete set null,
  url          text not null,
  title        text not null,
  source_name  text,
  image_url    text,
  saved_at     timestamptz not null default now(),
  unique (user_id, url)
);
create index saved_articles_user_idx on public.saved_articles (user_id, saved_at desc);
create index saved_articles_article_idx on public.saved_articles (article_id);

-- Okunan haberler. Haber silinince bu kayıt da silinir.
create table public.read_articles (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  article_id  uuid not null references public.articles(id) on delete cascade,
  read_at     timestamptz not null default now(),
  primary key (user_id, article_id)
);
create index read_articles_article_idx on public.read_articles (article_id);

-- Bildirim kayıtları. Sessiz saatlerde biriken bildirimler 'pending' olarak bekler.
create table public.notifications (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles(id) on delete cascade,
  type           text not null
                 check (type in ('keyword', 'source', 'city_digest', 'city_instant')),
  title          text not null,
  body           text not null,
  payload        jsonb not null default '{}'::jsonb,  -- ekranı açmak için: { "keyword_id": ..., "article_ids": [...] }
  status         text not null default 'pending'
                 check (status in ('pending', 'sent', 'failed', 'skipped')),
  scheduled_for  timestamptz not null default now(),
  sent_at        timestamptz,
  error          text,
  created_at     timestamptz not null default now()
);
create index notifications_queue_idx on public.notifications (scheduled_for) where status = 'pending';
create index notifications_user_idx on public.notifications (user_id, created_at desc);
