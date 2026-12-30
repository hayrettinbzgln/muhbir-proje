-- Muhbir: ana sayfanın üst bölümü (kurlar, hava, manşet) + Bianet beslemesi
-- Tabloları yalnızca refresh-home Edge Function'ı (service_role) yazar; uygulama get_home_header() ile okur.
-- Zamanlanmış görev KAPALI kurulur; fonksiyon yüklenip elle doğrulandıktan sonra ayrı migration açar.

-- 1) Kurlar: kaynağın kendi güncelleme zamanı + yetkiler (giriş yapan yalnızca okur, anon hiç)
alter table public.market_rates add column source_updated_at timestamptz;
comment on column public.market_rates.source_updated_at is 'Kaynağın kendi güncelleme zamanı (TCMB: bülten günü 15:30). updated_at: bizim son başarılı okumamız.';
comment on column public.market_rates.source is 'Fiyatın o an gerçekten geldiği kaynak: TCMB, Gramhane ya da Trunçgil. Ekranda gösterilmesi zorunlu.';
revoke all on public.market_rates from public, anon, authenticated;
grant select on public.market_rates to authenticated;

-- 2) Hava: şehir başına tek satır
create table public.city_weather (
  city_id      smallint    primary key references public.cities (id) on delete cascade,
  temperature  numeric     not null,
  weather_code smallint    not null,
  is_day       boolean     not null,
  temp_max     numeric     not null,
  temp_min     numeric     not null,
  observed_at  timestamptz not null,
  updated_at   timestamptz not null default now()
);
comment on table public.city_weather is 'İllerin şu anki havası (Open-Meteo, CC BY 4.0). weather_code: WMO kodu.';
alter table public.city_weather enable row level security;
create policy "Hava giriş yapanlara açık" on public.city_weather for select to authenticated using (true);
revoke all on public.city_weather from public, anon, authenticated;
grant select on public.city_weather to authenticated;
grant select, insert, update, delete on public.city_weather to service_role;

-- 3) Manşet: en fazla 8 satır. Haber silinince satırı da silinir, öbürleri kalır.
create table public.headlines (
  rank          smallint    primary key check (rank between 1 and 8),
  article_id    uuid        not null unique references public.articles (id) on delete cascade,
  channel_count smallint    not null check (channel_count >= 3),
  article_ids   uuid[]      not null,
  computed_at   timestamptz not null default now()
);
comment on table public.headlines is 'Gündem: öne çıkan kanalların son 12 saatinde en az 3 farklı kanalın yazdığı olaylar. article_id: temsil eden haber, article_ids: kümenin tamamı.';
alter table public.headlines enable row level security;
create policy "Manşet giriş yapanlara açık" on public.headlines for select to authenticated using (true);
revoke all on public.headlines from public, anon, authenticated;
grant select on public.headlines to authenticated;
grant select, insert, update, delete on public.headlines to service_role;

-- Listeyi tek işlemde yeniler: okuyan ya eski listeyi ya yenisini görür.
-- p_items: [{article_id, channel_count, article_ids}], sıra = manşet sırası. Bu arada silinmiş haber atlanır.
create function public.replace_headlines(p_items jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from public.headlines where rank > 0;
  insert into public.headlines (rank, article_id, channel_count, article_ids)
  select row_number() over (order by i.ord),
         a.id,
         (i.item ->> 'channel_count')::smallint,
         array(select jsonb_array_elements_text(i.item -> 'article_ids')::uuid)
    from jsonb_array_elements(p_items) with ordinality as i (item, ord)
    join public.articles a on a.id = (i.item ->> 'article_id')::uuid
    join public.sources s on s.id = a.source_id and s.is_featured;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.replace_headlines(jsonb) from public, anon, authenticated;
grant execute on function public.replace_headlines(jsonb) to service_role;

-- 4) Uygulamanın tek çağrısı. Boş bölüm null / [] döner, öbürleri etkilenmez.
create function public.get_home_header()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'city', (
      select jsonb_build_object('id', c.id, 'name', c.name)
        from public.profiles p
        join public.cities c on c.id = p.city_id
       where p.id = (select auth.uid())
    ),
    'weather', (
      select jsonb_build_object(
               'temperature', w.temperature, 'weather_code', w.weather_code, 'is_day', w.is_day,
               'temp_max', w.temp_max, 'temp_min', w.temp_min, 'updated_at', w.updated_at)
        from public.profiles p
        join public.city_weather w on w.city_id = p.city_id
       where p.id = (select auth.uid())
    ),
    'rates', coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', r.code, 'name', r.name, 'buying', r.buying, 'selling', r.selling,
               'change_pct', r.change_pct, 'source', r.source,
               'source_updated_at', r.source_updated_at, 'updated_at', r.updated_at)
             order by array_position(array['USD', 'EUR', 'GBP', 'GRAM_ALTIN', 'CEYREK_ALTIN'], r.code))
        from public.market_rates r
       where r.selling is not null
    ), '[]'::jsonb),
    -- 3 saatten eski manşet artık gündem değildir
    'headlines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'title', a.title, 'url', a.url, 'image_url', a.image_url,
               'source_name', s.name, 'channel_count', h.channel_count,
               'is_read', exists (
                 select 1 from public.read_articles ra
                  where ra.user_id = (select auth.uid()) and ra.article_id = a.id))
             order by h.rank)
        from public.headlines h
        join public.articles a on a.id = h.article_id
        join public.sources s on s.id = a.source_id
       where s.is_featured
         and h.computed_at > now() - interval '3 hours'
    ), '[]'::jsonb)
  );
$$;
comment on function public.get_home_header() is
  'Ana sayfanın üst bölümü: {city, weather, rates, headlines}. Manşetler yalnızca öne çıkan kanallardandır.';
revoke execute on function public.get_home_header() from public, anon;
grant execute on function public.get_home_header() to authenticated;

-- 5) Bianet: "biamag" hafta sonu ekiydi; günlük haberlerin resmî beslemesi "bianet"
do $$
declare
  v_count integer;
begin
  update public.sources
     set feed_url = 'https://bianet.org/rss/bianet', etag = null, last_modified = null
   where site_key = 'bianet.org' and feed_url = 'https://bianet.org/rss/biamag';
  get diagnostics v_count = row_count;
  if v_count <> 1 then
    raise exception 'Bianet satırı beklenen durumda değil (% satır)', v_count;
  end if;
end;
$$;

-- 6) Zamanlanmış görev: 15 dakikada bir, ingest-news'in (5'in katları) arasına denk gelir.
-- Gizli değer yok: adres ve anahtar çalışma anında Vault'tan okunur.
select cron.schedule(
  'muhbir-refresh-home',
  '7,22,37,52 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/refresh-home',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-ingest-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'muhbir_ingest_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
select cron.alter_job(
  (select jobid from cron.job where jobname = 'muhbir-refresh-home'),
  active := false
);
