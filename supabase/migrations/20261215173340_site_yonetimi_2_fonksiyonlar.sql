-- Site yönetimi, Migration 2: fonksiyonlar (rapor Bölüm 4 §2b, §2c, §2d, §2e, §7f; Y64).
-- Yalnızca EKLEME: altı yeni fonksiyon; cleanup_old_data'ya yeni tabloyu temizleyen tek silme eklenir.
-- Mevcut uygulama ve ingest-news bu fonksiyonları henüz çağırmıyor.
-- Yeni her fonksiyonda search_path = '' ve yetkiler açıkça yazılı (varsayılan yetkiler anon'a da verdiği için, §1d).
-- Geri dönüş (yeni migration): altı fonksiyonu drop function (önce ingest-news eski sürüme);
--   cleanup_old_data'yı son silme ifadesi olmadan yeniden yaz (rapor Ek A).

-- b) Deneme sayacı: consume_add_attempt, record_add_attempt_result (yalnızca service_role)
create or replace function public.consume_add_attempt(p_user_id uuid, p_site_key text)
returns table (allowed boolean, reason text, attempt_id bigint)
language plpgsql
set search_path = ''
as $$
declare
  v_neg  text;
  v_hour bigint;
  v_day  bigint;
  v_id   bigint;
begin
  -- Aynı kullanıcının eş zamanlı denemeleri sıraya girer (sayım yarışını önler); kilit işlem sonunda kalkar
  perform pg_advisory_xact_lock(hashtextextended('add_attempt:' || p_user_id::text, 0));

  -- Olumsuz önbellek (Y16): aynı site son 30 dk'da no_feed / feed_stale aldıysa siteye gidilmez, deneme SAYILMAZ
  select a.result into v_neg
    from public.source_add_attempts a
   where a.site_key = p_site_key
     and a.result in ('no_feed', 'feed_stale')
     and a.created_at > now() - interval '30 minutes'
   order by a.created_at desc
   limit 1;
  if v_neg is not null then
    return query select false, v_neg, null::bigint;
    return;
  end if;

  -- Kullanıcı sınırı (Y16): saatte 10, günde 30
  select count(*) filter (where a.created_at > now() - interval '1 hour'), count(*)
    into v_hour, v_day
    from public.source_add_attempts a
   where a.user_id = p_user_id
     and a.created_at > now() - interval '1 day';
  if v_hour >= 10 or v_day >= 30 then
    return query select false, 'rate_limited'::text, null::bigint;
    return;
  end if;

  insert into public.source_add_attempts (user_id, site_key)
  values (p_user_id, p_site_key)
  returning id into v_id;
  return query select true, null::text, v_id;
end;
$$;

-- Keşif bitince Edge Function sonucu yazar. Yalnızca henüz sonucu olmayan satır güncellenir.
create or replace function public.record_add_attempt_result(p_attempt_id bigint, p_result text)
returns void
language sql
set search_path = ''
as $$
  update public.source_add_attempts
     set result = p_result
   where id = p_attempt_id and result is null;
$$;

revoke execute on function public.consume_add_attempt(uuid, text)         from public, anon, authenticated;
revoke execute on function public.record_add_attempt_result(bigint, text) from public, anon, authenticated;
grant  execute on function public.consume_add_attempt(uuid, text)         to service_role;
grant  execute on function public.record_add_attempt_result(bigint, text) to service_role;

-- b) cleanup_old_data: canlı tanım (2026-12-15 SELECT) + son silme ifadesi. create or replace yetkileri korur.
create or replace function public.cleanup_old_data()
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  delete from public.articles
    where coalesce(published_at, fetched_at) < now() - interval '14 days';
  delete from public.notifications
    where status <> 'pending' and created_at < now() - interval '30 days';
  delete from public.city_digests
    where digest_date < (now() at time zone 'Europe/Istanbul')::date - 30;
  delete from public.trending_topics
    where computed_at < now() - interval '2 days';
  -- kimse takip etmeyen kelimeleri havuzdan çıkar
  delete from public.keywords k
    where not exists (select 1 from public.user_keywords uk where uk.keyword_id = k.id)
      and k.created_at < now() - interval '1 day';
  -- deneme sayacı: pencere 1 gün, daha eskisi gereksiz (Y16)
  delete from public.source_add_attempts
    where created_at < now() - interval '1 day';
end;
$function$;

-- c) register_discovered_source (yalnızca service_role)
create or replace function public.register_discovered_source(
  p_site_url   text,
  p_site_key   text,
  p_feed_url   text,
  p_name       text,
  p_created_by uuid default null
)
returns table (source_id uuid, created boolean, status text)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_id     uuid;
  v_status text;
  v_name   text := left(btrim(coalesce(p_name, '')), 60);
begin
  if p_site_url is null or p_feed_url is null or p_site_key is null
     or p_site_url !~ '^https?://' or p_feed_url !~ '^https?://' then
    raise exception 'invalid_url';
  end if;
  if char_length(v_name) < 1 then
    raise exception 'invalid_name';
  end if;

  -- 1) Zaten havuzda mı: önce feed_url (asıl teklik, Y10), sonra site_url
  select s.id, s.status into v_id, v_status from public.sources s where s.feed_url = p_feed_url;
  if not found then
    select s.id, s.status into v_id, v_status from public.sources s where s.site_url = p_site_url;
  end if;
  if found then
    return query select v_id, false, v_status;     -- yeni satır açılmaz; disabled ise durumu da döner
    return;
  end if;

  -- 2) Yeni kaynak (Y1): active + hemen taranabilir; google_news yok (Y2)
  insert into public.sources (name, site_url, site_key, feed_url, feed_type, status, next_fetch_at, created_by)
  values (v_name, p_site_url, p_site_key, p_feed_url, 'rss', 'active', now(), p_created_by)
  on conflict do nothing          -- hedefsiz: site_url, feed_url ve pkey teklik kısıtlarının hepsini kapsar
  returning id into v_id;
  if v_id is not null then
    return query select v_id, true, 'active'::text;
    return;
  end if;

  -- 3) Eş zamanlı başka istek aynı siteyi ekledi: kazananın satırı bulunur (yeni ifade = yeni anlık görüntü)
  select s.id, s.status into v_id, v_status from public.sources s where s.feed_url = p_feed_url;
  if not found then
    select s.id, s.status into v_id, v_status from public.sources s where s.site_url = p_site_url;
  end if;
  if not found then
    raise exception 'register_conflict';     -- kazanan arada silindi: çok nadir; Edge Function server_error döner
  end if;
  return query select v_id, false, v_status;
end;
$$;

revoke execute on function public.register_discovered_source(text, text, text, text, uuid) from public, anon, authenticated;
grant  execute on function public.register_discovered_source(text, text, text, text, uuid) to service_role;

-- d) follow_source (authenticated; kimlik yalnızca auth.uid())
create or replace function public.follow_source(p_source_id uuid, p_notify boolean default false)
returns table (source_id uuid, notify boolean, already_following boolean)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid      uuid := auth.uid();
  v_notify   boolean;
  v_status   text;
  v_featured boolean;
  v_feed     text;
  v_idle     boolean;
  v_inserted boolean;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_source_id is null then raise exception 'invalid_source'; end if;
  if p_notify is null then raise exception 'invalid_notify'; end if;

  -- 1) Y30: zaten takipteyse ÖNCE bu bakılır. 20 sınırı dolu olsa da hata yok, tetikleyiciye gidilmez.
  select us.notify into v_notify
    from public.user_sources us
   where us.user_id = v_uid and us.source_id = p_source_id;
  if found then
    return query select p_source_id, v_notify, true;
    return;
  end if;

  -- 2) Kaynak takip edilebilir mi (Y9): var, active/failed, feed_url dolu. pending/disabled takip edilemez.
  select s.status, s.is_featured, s.feed_url into v_status, v_featured, v_feed
    from public.sources s where s.id = p_source_id;
  if not found then raise exception 'source_not_found'; end if;
  if v_status not in ('active', 'failed') or v_feed is null then
    raise exception 'source_unavailable';
  end if;

  -- 3) Ekleme ÖNCESİ: hiç takipçisi yok ve öne çıkan değil mi? (Y4: böyle kaynak taranmıyordu)
  v_idle := not v_featured
            and not exists (select 1 from public.user_sources us where us.source_id = p_source_id);

  -- 4) Ekle. 20 sınırı BEFORE INSERT tetikleyicisinde: aşılırsa 'follow_limit_reached'
  begin
    insert into public.user_sources (user_id, source_id, notify)
    values (v_uid, p_source_id, p_notify)
    on conflict (user_id, source_id) do nothing;
    v_inserted := found;
  exception when raise_exception then
    -- Çok dar yarış: aynı kullanıcının başka isteği bu arada aynı kaynağı ekledi ve sınır doldu
    if sqlerrm = 'follow_limit_reached' then
      select us.notify into v_notify
        from public.user_sources us
       where us.user_id = v_uid and us.source_id = p_source_id;
      if found then
        return query select p_source_id, v_notify, true;
        return;
      end if;
    end if;
    raise;
  end;
  if not v_inserted then
    -- Aynı anda ikinci istek aynı satırı ekledi
    select us.notify into v_notify
      from public.user_sources us
     where us.user_id = v_uid and us.source_id = p_source_id;
    return query select p_source_id, v_notify, true;
    return;
  end if;

  -- 5) Duraklamış kaynak uyansın: hemen taransın; 3 gün kuralı yeniden başlasın (Y19)
  if v_idle then
    update public.sources s
       set next_fetch_at = now(),
           resumed_at    = now()
     where s.id = p_source_id;
  end if;

  return query select p_source_id, p_notify, false;
end;
$$;

revoke execute on function public.follow_source(uuid, boolean) from public, anon;
grant  execute on function public.follow_source(uuid, boolean) to authenticated;

comment on function public.follow_source(uuid, boolean) is
  'Site takibi. Bilinçli olarak security definer: user_sources ekleme ve duraklamış kaynağı uyandırma '
  '(sources.next_fetch_at, resumed_at) kullanıcıya açık değil; fonksiyon yalnızca çağıranın auth.uid() satırını yazar, '
  'kaynağın takip edilebilir olduğunu doğrular. Zaten takipteyse sınır dolu olsa da already_following döner (Y30).';

-- e) get_my_sources (authenticated)
create or replace function public.get_my_sources()
returns table (source_id uuid, name text, site_url text, is_featured boolean,
               notify boolean, followed_at timestamptz, has_problem boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.name, s.site_url, s.is_featured, us.notify, us.created_at,
         -- Y18: ilk 1 saat gösterilmez; sonra failed/active dışı ya da son başarı 6 saatten eski
         (greatest(s.created_at, s.resumed_at) < now() - interval '1 hour'
          and (s.status <> 'active'
               or s.last_success_at is null
               or s.last_success_at < now() - interval '6 hours')) as has_problem
    from public.user_sources us
    join public.sources s on s.id = us.source_id
   where us.user_id = (select auth.uid())
   order by us.created_at desc, s.id;
$$;

revoke execute on function public.get_my_sources() from public, anon;
grant  execute on function public.get_my_sources() to authenticated;

comment on function public.get_my_sources() is
  'Kullanıcının takip ettiği siteler ve has_problem (Y18). Bilinçli olarak security definer: status, last_success_at, '
  'resumed_at sütunları kullanıcıya kapalı (Y23); yalnızca çağıranın auth.uid() satırları döner, iç sütunlar döndürülmez.';

-- 7f) release_urls_for_featured (Y43, Y48; yalnızca service_role, ingest-news çağırır)
create or replace function public.release_urls_for_featured(p_source_id uuid, p_urls text[])
returns integer
language sql
set search_path = ''
as $$
  with released as (
    delete from public.articles a
     using public.sources cur
     where a.url = any (p_urls[1:200])          -- MAX_ITEMS_PER_FEED = 150
       and cur.id = a.source_id
       and not cur.is_featured                  -- yalnızca kullanıcı kaynağının satırı silinir
       and exists (select 1
                     from public.sources f
                    where f.id = p_source_id
                      and f.is_featured)        -- çağıran gerçekten öne çıkan olmalı
    returning 1
  )
  select count(*)::integer from released;
$$;
revoke all on function public.release_urls_for_featured(uuid, text[]) from public, anon, authenticated;
grant execute on function public.release_urls_for_featured(uuid, text[]) to service_role;
