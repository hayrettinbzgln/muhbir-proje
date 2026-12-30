-- Yeni takip edilen sitenin haberleri hemen gelsin (Talimat 33)
-- 1) claim_source_for_fetch: tek kaynağı sahiplenir (fetch-source Edge Function'ı)
-- 2) get_my_sources: yeni takipte ilk tarama hata verdiyse uyarı 1 saat beklemez
-- 3) follow_source: uyanan kaynağın eski hatası silinir, yeni takipte uyarı sayılmasın
-- 4) Uzun kalmış iki site adı kısaltılır

-- claim_sources_for_fetch ile aynı sütunlar ve kurallar, tek kaynak. Sırası (next_fetch_at) beklenmez;
-- 4 dakika içinde taranmış ya da şu an taranan kaynak verilmez.
create function public.claim_source_for_fetch(p_source_id uuid)
returns table (id uuid, name text, feed_url text, feed_type text, etag text, last_modified text,
               is_featured boolean, status text, category text)
language sql
set search_path = ''
as $$
  with picked as (
    select s.id
    from public.sources s
    where s.id = p_source_id
      and s.status in ('active', 'failed')
      and s.feed_url is not null
      and (s.is_featured
           or s.in_home
           or exists (select 1 from public.user_sources us where us.source_id = s.id))
      and (s.last_fetched_at is null
           or s.resumed_at > s.last_fetched_at
           or s.last_fetched_at < now() - interval '4 minutes')
    for update of s skip locked
  )
  update public.sources s
     set last_fetched_at = now(),
         next_fetch_at   = now() + interval '10 minutes'
    from picked
   where s.id = picked.id
  returning s.id, s.name, s.feed_url, s.feed_type, s.etag, s.last_modified, s.is_featured, s.status, s.category;
$$;

revoke all on function public.claim_source_for_fetch(uuid) from public, anon, authenticated;
grant execute on function public.claim_source_for_fetch(uuid) to service_role;

create or replace function public.get_my_sources()
returns table (source_id uuid, name text, site_url text, is_featured boolean, notify boolean,
               followed_at timestamptz, has_problem boolean)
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
               or s.last_success_at < now() - interval '6 hours'))
         -- Son takipten beri hiç başarılı tarama yok ve en az biri hata verdi: 1 saat beklenmez
         or (s.last_error is not null
             and (s.last_success_at is null
                  or s.last_success_at < greatest(s.created_at, s.resumed_at))) as has_problem
    from public.user_sources us
    join public.sources s on s.id = us.source_id
   where us.user_id = (select auth.uid())
   order by us.created_at desc, s.id;
$$;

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
           resumed_at    = now(),
           last_error    = null
     where s.id = p_source_id;
  end if;

  return query select p_source_id, p_notify, false;
end;
$$;

update public.sources set name = 'Bandırma Manşet'
 where site_key = 'bandirmamanset.com' and name like 'Bandırma Manşet - %'
   and not is_listed and not is_featured and not is_city_source;
update public.sources set name = 'Antalya Haber'
 where site_key = 'antalyahakkinda.com' and name like 'Antalya Haber - %'
   and not is_listed and not is_featured and not is_city_source;
