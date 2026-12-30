-- Muhbir: bildirimler (Talimat 21)
-- Konu = kullanıcının bildirimi açık bir kelimesi, sitesi, şehri ya da şehir özeti. Konu başına tek bekleyen bildirim olur.
-- Akış: build_notifications (üretir/günceller) → claim_notifications (gönderim için sahiplenir) → record_push_round (sonucu yazar).
-- Süre ve sayı sınırları send-notifications/config.ts'ten parametreyle gelir.

-- 1) Yetki temizliği: şimdiye kadar yalnızca RLS koruyordu
revoke all on table public.devices, public.notifications from anon, authenticated;

-- push_token uygulamaya okunur dönmez: kayıt ve silme yalnızca fonksiyonla
drop policy "Kendi cihazlarını gör" on public.devices;
drop policy "Cihazını kaldır" on public.devices;

create or replace function public.register_device(p_push_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_push_token is null or p_push_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$' then
    raise exception 'invalid_push_token';
  end if;

  -- Aynı telefonda hesap değiştiyse kayıt yeni kullanıcıya geçer
  insert into public.devices (user_id, push_token, platform)
  values (v_uid, p_push_token, p_platform)
  on conflict (push_token) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
        last_seen_at = now();
end;
$$;

-- security definer: uygulamanın devices tablosunda hiçbir yetkisi yok; koşul fonksiyonda
create function public.unregister_device(p_push_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.devices where push_token = p_push_token and user_id = (select auth.uid());
$$;
comment on function public.unregister_device(text) is 'Çıkışta yalnızca bu telefonun kaydını siler.';
revoke execute on function public.unregister_device(text) from public, anon;
grant execute on function public.unregister_device(text) to authenticated;

-- 2) Konular: kullanıcının açık bildirimleri. Satır ilk görüldüğünde eklenir; kapatılınca silinir, yeniden açılınca sıfırdan başlar.
create table public.notification_topics (
  user_id uuid not null references public.profiles (id) on delete cascade,
  topic_key text not null,
  -- Bundan önce yayımlanmış haber sayılmaz (eski haber yağmaz)
  started_at timestamptz not null,
  -- Bundan sonra eşleşenler yenidir; bildirim gönderime alınınca ilerler
  since timestamptz not null,
  last_at timestamptz,
  primary key (user_id, topic_key)
);
alter table public.notification_topics enable row level security;
revoke all on table public.notification_topics from anon, authenticated;
grant select, insert, update, delete on table public.notification_topics to service_role;

-- 3) Bildirimler: konu, sayı, okunma ve gönderim durumu
alter table public.notifications
  add column topic_key text not null,
  add column topic_name text not null,
  add column article_count integer not null default 0,
  add column read_at timestamptz,
  add column covers_until timestamptz not null default now(),
  add column claimed_at timestamptz,
  add column attempts smallint not null default 0,
  -- Aynı telefon bildirimiyle giden kayıtların ortak kimliği (günlük sınır bununla sayılır)
  add column push_id uuid,
  drop constraint notifications_status_check,
  add constraint notifications_status_check check (status in ('pending', 'sending', 'sent', 'failed', 'skipped'));

-- Aynı kullanıcı + konu için aynı anda tek bekleyen kayıt
create unique index notifications_open_topic_key on public.notifications (user_id, topic_key) where status in ('pending', 'sending');
-- Uygulamadaki liste
create index notifications_user_time_idx on public.notifications (user_id, scheduled_for desc, id desc);
drop index public.notifications_user_idx;

grant select (id, user_id, type, title, body, topic_key, topic_name, article_count, scheduled_for, read_at)
  on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy "Kendi bildirimini okundu yap" on public.notifications
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 4) Bildirimin haberleri: liste ekranı ve "bir haber yalnızca bir bildirimde sayılır" kuralı için
create table public.notification_articles (
  notification_id uuid not null references public.notifications (id) on delete cascade,
  article_id uuid not null references public.articles (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (notification_id, article_id)
);
create index notification_articles_user_idx on public.notification_articles (user_id, article_id);
create index notification_articles_article_idx on public.notification_articles (article_id);
alter table public.notification_articles enable row level security;
revoke all on table public.notification_articles from anon, authenticated;
grant select on table public.notification_articles to authenticated;
grant select, insert, update, delete on table public.notification_articles to service_role;
create policy "Kendi bildirimlerinin haberleri" on public.notification_articles
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- 5) Expo biletleri: makbuz denetlenince silinir
create table public.push_tickets (
  id text primary key,
  device_id uuid not null references public.devices (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index push_tickets_created_idx on public.push_tickets (created_at);
create index push_tickets_device_idx on public.push_tickets (device_id);
alter table public.push_tickets enable row level security;
revoke all on table public.push_tickets from anon, authenticated;
grant select, insert, update, delete on table public.push_tickets to service_role;

-- Site haberleri için: kaynağın son turdan sonra gelen haberleri
create index articles_source_fetched_idx on public.articles (source_id, fetched_at desc);

-- 6) Şu an bildirimi açık konular (tek tanım: üretim de gönderim de buna bakar)
create function public.active_notification_topics()
returns table (user_id uuid, topic_key text, type text, keyword_id uuid, source_id uuid, city_id smallint,
               name text, many_title text, followed_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select uk.user_id, 'keyword:' || k.id, 'keyword', k.id, null::uuid, null::smallint,
         k.display_term, k.display_term || ' hakkında %s yeni haber', uk.created_at
    from public.user_keywords uk
    join public.keywords k on k.id = uk.keyword_id
   where uk.notify
  union all
  select us.user_id, 'source:' || s.id, 'source', null, s.id, null, s.name, s.name || ': %s yeni haber', us.created_at
    from public.user_sources us
    join public.sources s on s.id = us.source_id
   where us.notify
  union all
  select p.id, case p.city_mode when 'instant' then 'city:' else 'digest:' end || c.id,
         case p.city_mode when 'instant' then 'city_instant' else 'city_digest' end,
         null, null, c.id, c.name,
         case p.city_mode when 'instant' then c.name_from || ' %s yeni haber' else c.name_from || ' bugünün özeti hazır' end,
         null
    from public.profiles p
    join public.cities c on c.id = p.city_id
   where p.city_mode in ('instant', 'digest');
$$;
revoke execute on function public.active_notification_topics() from public, anon, authenticated;
grant execute on function public.active_notification_topics() to service_role;

-- Bildirimi açık kullanıcıların sessiz saatleri: gönderim zamanını send-notifications hesaplar
create function public.notification_users()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', p.id, 'quiet', p.quiet_hours_enabled, 'start', p.quiet_start, 'end', p.quiet_end)), '[]'::jsonb)
    from public.profiles p
   where p.id in (select t.user_id from public.active_notification_topics() t);
$$;
revoke execute on function public.notification_users() from public, anon, authenticated;
grant execute on function public.notification_users() to service_role;

-- 7) Üretim. p_schedule: {"<kullanıcı>": {"at": zaman, "digest_at": zaman}}; listede olmayan kullanıcı sonraki tura kalır.
create function public.build_notifications(p_schedule jsonb, p_gap interval)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  -- Eşleşme yazan işlem henüz bitmemiş olabilir: son bir dakika sonraki tura kalır
  v_cutoff timestamptz := now() - interval '1 minute';
  v_created integer;
  v_updated integer;
  v_digests integer;
  v_removed integer;
begin
  -- Aynı anda tek üretim
  perform pg_advisory_xact_lock(hashtext('muhbir:build_notifications'));

  drop table if exists pg_temp.topics_now, pg_temp.fresh, pg_temp.saved;
  create temp table topics_now on commit drop as select * from public.active_notification_topics();

  -- Kapatılan bildirimin, bırakılan takibin, değişen şehrin bekleyen kaydı gönderilmez
  delete from public.notification_topics t
   where not exists (select 1 from pg_temp.topics_now n where n.user_id = t.user_id and n.topic_key = t.topic_key);
  delete from public.notifications x
   where x.status = 'pending' and x.attempts = 0
     and not exists (select 1 from public.notification_topics t where t.user_id = x.user_id and t.topic_key = x.topic_key);
  get diagnostics v_removed = row_count;
  -- Bir kez denenmiş kayıt uygulamada görünüyor: silinmez, yalnızca telefona gitmez
  update public.notifications x
     set status = 'skipped', error = 'topic_off'
   where x.status = 'pending' and x.attempts > 0
     and not exists (select 1 from public.notification_topics t where t.user_id = x.user_id and t.topic_key = x.topic_key);

  -- Yeni konu: az önce takip edildiyse takip anından, yoksa (bildirim sonradan açıldı) şimdiden başlar
  insert into public.notification_topics (user_id, topic_key, started_at, since)
  select n.user_id, n.topic_key, x.start, x.start
    from pg_temp.topics_now n
    cross join lateral (
      select case when n.followed_at > now() - interval '20 minutes' then n.followed_at else now() end as start) x
  on conflict do nothing;

  -- Haber konuları: her haber kullanıcı başına yalnızca bir konuda (kelime, site, şehir sırasıyla)
  create temp table fresh on commit drop as
  with ready as (
    select n.*, t.since, t.started_at,
           case n.type when 'keyword' then 1 when 'source' then 2 else 3 end as rank
      from pg_temp.topics_now n
      join public.notification_topics t on t.user_id = n.user_id and t.topic_key = n.topic_key
      left join public.notifications o
        on o.user_id = n.user_id and o.topic_key = n.topic_key and o.status in ('pending', 'sending')
     where n.type <> 'city_digest'
       and p_schedule ? n.user_id::text
       and case when o.id is null then t.last_at is null or t.last_at <= now() - p_gap
                else o.status = 'pending' and o.attempts = 0 end
  ),
  hits as (
    select r.user_id, r.topic_key, r.type, r.rank, r.started_at, ak.article_id
      from ready r
      join public.article_keywords ak
        on ak.keyword_id = r.keyword_id and ak.matched_at > r.since and ak.matched_at <= v_cutoff
     where r.type = 'keyword'
    union all
    select r.user_id, r.topic_key, r.type, r.rank, r.started_at, a.id
      from ready r
      join public.articles a on a.source_id = r.source_id and a.fetched_at > r.since and a.fetched_at <= v_cutoff
     where r.type = 'source'
    union all
    select r.user_id, r.topic_key, r.type, r.rank, r.started_at, ac.article_id
      from ready r
      join public.article_cities ac
        on ac.city_id = r.city_id and ac.matched_at > r.since and ac.matched_at <= v_cutoff
     where r.type = 'city_instant'
  )
  select distinct on (h.user_id, h.article_id)
         h.user_id, h.topic_key, h.article_id, a.title,
         least(coalesce(a.published_at, a.fetched_at), a.fetched_at) as sort_at
    from hits h
    join public.articles a on a.id = h.article_id
    join public.sources s on s.id = a.source_id
   where least(coalesce(a.published_at, a.fetched_at), a.fetched_at) > h.started_at
     -- Y42: öne çıkan ya da bu kullanıcının takip ettiği kaynak; şehirde şehir akışının kaynakları
     and case when h.type = 'city_instant' then s.is_featured or s.is_city_source
              else s.is_featured or exists (select 1 from public.user_sources us
                                             where us.user_id = h.user_id and us.source_id = s.id) end
     and not exists (select 1 from public.read_articles ra where ra.user_id = h.user_id and ra.article_id = h.article_id)
     -- Daha önce gitmiş bir bildirimde sayıldıysa yeniden sayılmaz
     and not exists (select 1
                       from public.notification_articles na
                       join public.notifications x on x.id = na.notification_id
                      where na.user_id = h.user_id and na.article_id = h.article_id
                        and not (x.status = 'pending' and x.attempts = 0))
   order by h.user_id, h.article_id, h.rank, h.topic_key;

  -- Bekleyen kaydın bütün haberleri bu arada okunduysa kayıt düşer
  delete from public.notifications x
   where x.status = 'pending' and x.attempts = 0 and x.type <> 'city_digest'
     and p_schedule ? x.user_id::text
     and not exists (select 1 from pg_temp.fresh f where f.user_id = x.user_id and f.topic_key = x.topic_key);

  create temp table saved on commit drop as
  with grouped as (
    select f.user_id, f.topic_key, count(*)::integer as total,
           (array_agg(f.title order by f.sort_at desc, f.article_id desc))[1] as newest
      from pg_temp.fresh f
     group by f.user_id, f.topic_key
  ),
  written as (
    insert into public.notifications as x
           (user_id, type, topic_key, topic_name, title, body, article_count, scheduled_for, covers_until)
    select g.user_id, n.type, g.topic_key, n.name,
           case when g.total = 1 then n.name else replace(n.many_title, '%s', g.total::text) end,
           g.newest, g.total, (p_schedule -> g.user_id::text ->> 'at')::timestamptz, v_cutoff
      from grouped g
      join pg_temp.topics_now n on n.user_id = g.user_id and n.topic_key = g.topic_key
    on conflict (user_id, topic_key) where status in ('pending', 'sending') do update
      set title = excluded.title, body = excluded.body, topic_name = excluded.topic_name,
          article_count = excluded.article_count, scheduled_for = excluded.scheduled_for, covers_until = excluded.covers_until
      where x.status = 'pending' and x.attempts = 0
    returning x.id, x.user_id, x.topic_key, x.created_at = now() as is_new
  )
  select * from written;

  delete from public.notification_articles na using pg_temp.saved s where na.notification_id = s.id;
  insert into public.notification_articles (notification_id, article_id, user_id)
  select s.id, f.article_id, f.user_id
    from pg_temp.fresh f
    join pg_temp.saved s on s.user_id = f.user_id and s.topic_key = f.topic_key;

  -- Akşam özeti: bugünün, konu başladıktan ve son bildirimden sonra yazılmış özeti
  insert into public.notifications as x
         (user_id, type, topic_key, topic_name, title, body, article_count, scheduled_for, covers_until)
  select n.user_id, n.type, n.topic_key, n.name, n.many_title, d.items -> 0 ->> 'text', jsonb_array_length(d.items),
         (p_schedule -> n.user_id::text ->> 'digest_at')::timestamptz, d.created_at
    from pg_temp.topics_now n
    join public.notification_topics t on t.user_id = n.user_id and t.topic_key = n.topic_key
    join public.city_digests d
      on d.city_id = n.city_id and d.digest_date = (now() at time zone 'Europe/Istanbul')::date
     and d.created_at > t.since and jsonb_array_length(d.items) > 0
   where n.type = 'city_digest' and p_schedule ? n.user_id::text
  on conflict (user_id, topic_key) where status in ('pending', 'sending') do update
    set title = excluded.title, body = excluded.body, article_count = excluded.article_count,
        scheduled_for = excluded.scheduled_for, covers_until = excluded.covers_until
    where x.status = 'pending' and x.attempts = 0;
  get diagnostics v_digests = row_count;

  select count(*) filter (where is_new), count(*) filter (where not is_new) into v_created, v_updated from pg_temp.saved;
  return jsonb_build_object('created', v_created, 'updated', v_updated, 'digests', v_digests, 'removed', v_removed);
end;
$$;
comment on function public.build_notifications(jsonb, interval) is
  'Bekleyen bildirimleri üretir ve günceller. Yalnızca send-notifications çağırır.';
revoke execute on function public.build_notifications(jsonb, interval) from public, anon, authenticated;
grant execute on function public.build_notifications(jsonb, interval) to service_role;

-- 8) Sahiplenme: zamanı gelen kayıtlar "sending" olur, konu saati ilerler. Aynı kaydı iki tur alamaz.
-- Şu an sessiz saatte olan kullanıcı alınmaz (gecikmiş ya da yeniden denenecek kayıt gece gitmesin).
create function public.claim_notifications(p_schedule jsonb, p_users integer)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  -- Yarıda kalmış gönderim: gidip gitmediği bilinmiyor, ikinci kez gönderilmez (uygulamadaki listede durur)
  update public.notifications
     set status = 'failed', error = 'unknown_outcome'
   where status = 'sending' and claimed_at < now() - interval '10 minutes';

  with due as (
    select x.user_id
      from public.notifications x
     where x.status = 'pending' and x.scheduled_for <= now()
       and (p_schedule -> x.user_id::text ->> 'at')::timestamptz <= now()
     group by x.user_id
     order by min(x.scheduled_for)
     limit p_users
  ),
  locked as (
    select x.id
      from public.notifications x
     where x.user_id in (select d.user_id from due d)
       and x.status = 'pending' and x.scheduled_for <= now()
       -- Üretimden sonra kapatılmış olabilir
       and exists (select 1 from public.active_notification_topics() n
                    where n.user_id = x.user_id and n.topic_key = x.topic_key)
       for update skip locked
  ),
  claimed as (
    update public.notifications x
       set status = 'sending', claimed_at = now(), attempts = x.attempts + 1
      from locked l
     where x.id = l.id
    returning x.id, x.user_id, x.type, x.topic_key, x.topic_name, x.title, x.body, x.article_count, x.attempts, x.covers_until
  ),
  moved as (
    update public.notification_topics t
       set since = greatest(t.since, c.covers_until), last_at = now()
      from claimed c
     where t.user_id = c.user_id and t.topic_key = c.topic_key
  )
  select jsonb_agg(jsonb_build_object(
           'user_id', u.user_id,
           'sent_today', (select count(distinct x.push_id)
                            from public.notifications x
                           where x.user_id = u.user_id and x.status = 'sent'
                             and x.sent_at >= date_trunc('day', now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul'),
           'devices', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'token', d.push_token))
                                  from public.devices d where d.user_id = u.user_id), '[]'::jsonb),
           'items', u.items))
    into v_result
    from (select c.user_id, jsonb_agg(to_jsonb(c) - 'user_id' - 'covers_until' order by c.topic_key) as items
            from claimed c group by c.user_id) u;
  return coalesce(v_result, '[]'::jsonb);
end;
$$;
revoke execute on function public.claim_notifications(jsonb, integer) from public, anon, authenticated;
grant execute on function public.claim_notifications(jsonb, integer) to service_role;

-- 9) Sonuç. p_items: [{id, status: sent|skipped|failed|retry, push_id, error}]; p_tickets: [{id, device_id}]; p_dead: silinecek cihazlar
create function public.record_push_round(p_items jsonb, p_tickets jsonb, p_dead uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.notifications x
     set status = case i.status when 'retry' then 'pending' else i.status end,
         push_id = i.push_id,
         error = i.error,
         sent_at = case when i.status = 'sent' then now() end
    from jsonb_to_recordset(p_items) as i (id uuid, status text, push_id uuid, error text)
   where x.id = i.id and x.status = 'sending';

  insert into public.push_tickets (id, device_id)
  select t.id, t.device_id
    from jsonb_to_recordset(p_tickets) as t (id text, device_id uuid)
    join public.devices d on d.id = t.device_id
  on conflict do nothing;

  delete from public.devices where id = any (p_dead);
end;
$$;
revoke execute on function public.record_push_round(jsonb, jsonb, uuid[]) from public, anon, authenticated;
grant execute on function public.record_push_round(jsonb, jsonb, uuid[]) to service_role;

-- 10) Uygulama. Hepsi security invoker: tablo yetkisi dar, RLS "kendi satırı" der, koşul fonksiyonda da açık yazılır.
create function public.get_notifications(
  p_limit integer default 20,
  p_before_at timestamptz default null,
  p_before_id uuid default null,
  p_id uuid default null
)
returns table (id uuid, type text, title text, body text, topic_name text, article_count integer, at timestamptz,
               is_read boolean, article_id uuid, article_url text)
language sql
stable
security invoker
set search_path = ''
as $$
  select x.id, x.type, x.title, x.body, x.topic_name, x.article_count, x.scheduled_for, x.read_at is not null, one.id, one.url
    from public.notifications x
    left join lateral (
      -- Tek haberlik bildirim doğrudan habere gider; haber silindiyse ya da artık görünmüyorsa boş
      select a.id, a.url
        from public.notification_articles na
        join public.articles a on a.id = na.article_id
        join public.sources s on s.id = a.source_id
       where x.article_count = 1 and x.type <> 'city_digest' and na.notification_id = x.id
         and case when x.type = 'city_instant' then s.is_featured or s.is_city_source
                  else s.is_featured or exists (select 1 from public.user_sources us
                                                 where us.user_id = (select auth.uid()) and us.source_id = s.id) end
       limit 1
    ) one on true
   where x.user_id = (select auth.uid())
     and x.scheduled_for <= now()
     and (p_id is null or x.id = p_id)
     and (p_before_at is null or (x.scheduled_for, x.id) < (p_before_at, p_before_id))
   order by x.scheduled_for desc, x.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;
revoke execute on function public.get_notifications(integer, timestamptz, uuid, uuid) from public, anon;
grant execute on function public.get_notifications(integer, timestamptz, uuid, uuid) to authenticated;

create function public.get_unread_notification_count()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
    from public.notifications x
   where x.user_id = (select auth.uid()) and x.scheduled_for <= now() and x.read_at is null;
$$;
revoke execute on function public.get_unread_notification_count() from public, anon;
grant execute on function public.get_unread_notification_count() to authenticated;

create function public.mark_notifications_read(p_id uuid default null)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.notifications x
     set read_at = now()
   where x.user_id = (select auth.uid()) and x.scheduled_for <= now() and x.read_at is null
     and (p_id is null or x.id = p_id);
$$;
comment on function public.mark_notifications_read(uuid) is 'p_id verilirse o bildirimi, verilmezse görünen hepsini okundu yapar.';
revoke execute on function public.mark_notifications_read(uuid) from public, anon;
grant execute on function public.mark_notifications_read(uuid) to authenticated;

create function public.get_notification_feed(
  p_notification_id uuid,
  p_limit integer default 20,
  p_before_sort_at timestamptz default null,
  p_before_id uuid default null
)
returns table (id uuid, title text, summary text, image_url text, url text, sort_at timestamptz, source_name text,
               feed_type text, matched_keywords text[], is_read boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select f.id, f.title, f.summary, f.image_url, f.url, f.sort_at, f.source_name, f.feed_type, '{}'::text[],
         exists (select 1 from public.read_articles r where r.user_id = (select auth.uid()) and r.article_id = f.id)
    from (
      -- Bildirimin en yeni 50 haberi; görünürlük (Y42) yeniden uygulanır
      select a.id, a.title, a.summary, a.image_url, a.url, s.name as source_name, s.feed_type,
             least(coalesce(a.published_at, a.fetched_at), a.fetched_at) as sort_at
        from public.notifications x
        join public.notification_articles na on na.notification_id = x.id
        join public.articles a on a.id = na.article_id
        join public.sources s on s.id = a.source_id
       where x.id = p_notification_id
         and x.user_id = (select auth.uid())
         and x.scheduled_for <= now()
         and case when x.type = 'city_instant' then s.is_featured or s.is_city_source
                  else s.is_featured or exists (select 1 from public.user_sources us
                                                 where us.user_id = (select auth.uid()) and us.source_id = s.id) end
       order by 8 desc, a.id desc
       limit 50
    ) f
   where p_before_sort_at is null or (f.sort_at, f.id) < (p_before_sort_at, p_before_id)
   order by f.sort_at desc, f.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;
revoke execute on function public.get_notification_feed(uuid, integer, timestamptz, uuid) from public, anon;
grant execute on function public.get_notification_feed(uuid, integer, timestamptz, uuid) to authenticated;

-- 11) Görevler. Bildirim görevi KAPALI kurulur (elle doğrulanınca ayrı migration açar): 20.02'de özet, sonra 15 dakikada bir.
-- Akşam özetinin son turu gövdesinde "last" taşır: yapay zeka hata verirse yedek yalnızca o turda yazılır.
do $$
declare
  v_command constant text := $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/%s',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-ingest-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'muhbir_ingest_secret')
    ),
    body := %L::jsonb,
    timeout_milliseconds := 145000
  );
  $job$;
  v_jobid bigint;
begin
  select jobid into v_jobid from cron.job where jobname = 'muhbir-city-digest-last';
  if v_jobid is null then
    raise exception 'muhbir-city-digest-last görevi bulunamadı';
  end if;
  perform cron.alter_job(v_jobid, command := format(v_command, 'city-digest', '{"task":"digest","last":true}'));

  v_jobid := cron.schedule('muhbir-send-notifications', '2,17,32,47 * * * *', format(v_command, 'send-notifications', '{}'));
  perform cron.alter_job(v_jobid, active := false);
end;
$$;
