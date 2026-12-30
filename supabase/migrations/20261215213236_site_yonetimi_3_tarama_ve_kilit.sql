-- Site yönetimi, Migration 3: tarama ve kilit (rapor Bölüm 4 §2f, §2g; Y4, Y19, Y35)
-- 1) enforce_follow_limit: kullanıcı başına sıra (profiles satırında "for no key update"; 20 sınırı eşzamanlı eklemede aşılamaz)
-- 2) claim_sources_for_fetch: takipçisi kalmayan kullanıcı kaynağı taranmaz (Y4); kilit yalnızca sources satırında
-- 3) record_source_result: yeniden takip edilen kaynakta 3 gün resumed_at'ten sayılır (Y19)
-- create or replace mevcut EXECUTE yetkilerini korur (postgres + service_role); imza ve dönüş tipleri değişmez.

create or replace function public.enforce_follow_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit constant integer := 20;
  v_count integer;
begin
  -- Kullanıcı başına sıra: aynı kullanıcının eş zamanlı kelime/site eklemeleri sırayla sayılır.
  -- Kilit ayrı bir ifadedir; sayım ondan sonra yeni anlık görüntüyle çalışır (READ COMMITTED).
  perform 1 from public.profiles p where p.id = new.user_id for no key update;

  execute format('select count(*) from public.%I where user_id = $1', tg_table_name)
    into v_count
    using new.user_id;
  if v_count >= v_limit then
    raise exception 'follow_limit_reached'
      using detail = format('En fazla %s takip eklenebilir.', v_limit),
            errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function public.claim_sources_for_fetch(p_limit integer)
returns table(id uuid, name text, feed_url text, feed_type text, etag text,
              last_modified text, is_featured boolean, status text)
language sql
set search_path = ''
as $$
  with picked as (
    select s.id
    from public.sources s
    where s.status in ('active', 'failed')
      and s.feed_url is not null
      and s.next_fetch_at <= now()
      -- Y4: takipçisi kalmayan kullanıcı kaynağı taranmaz (öne çıkanlar hariç)
      and (s.is_featured
           or exists (select 1 from public.user_sources us where us.source_id = s.id))
    order by s.last_fetched_at asc nulls first
    limit least(greatest(p_limit, 1), 100)
    for update of s skip locked
  )
  update public.sources s
     set last_fetched_at = now(),
         next_fetch_at   = now() + interval '10 minutes'
    from picked
   where s.id = picked.id
  returning s.id, s.name, s.feed_url, s.feed_type, s.etag, s.last_modified, s.is_featured, s.status;
$$;

create or replace function public.record_source_result(
  p_source_id uuid, p_ok boolean, p_error text default null,
  p_etag text default null, p_last_modified text default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_ok then
    update public.sources
       set fail_count      = 0,
           last_error      = null,
           last_success_at = now(),
           status          = 'active',
           next_fetch_at   = now() + interval '4 minutes',
           etag            = p_etag,
           last_modified   = p_last_modified
     where id = p_source_id;
  else
    update public.sources s
       set fail_count    = s.fail_count + 1,
           last_error    = left(coalesce(nullif(btrim(p_error), ''), 'bilinmeyen hata'), 500),
           status        = case
                             -- öne çıkan rss: asla 'failed'a düşürülmez
                             when s.is_featured and s.feed_type = 'rss' then s.status
                             -- Y19: yeniden takip edilen kaynakta 3 gün, resumed_at'ten itibaren sayılır
                             when greatest(coalesce(s.last_success_at, s.created_at), s.resumed_at)
                                  < now() - interval '3 days' then 'failed'
                             else s.status
                           end,
           next_fetch_at = case
                             -- öne çıkan rss: aynı katlanan bekleme, ama en fazla 1 saat
                             when s.is_featured and s.feed_type = 'rss'
                               then now() + least(interval '4 minutes' * power(2, least(s.fail_count, 10)),
                                                  interval '1 hour')
                             when greatest(coalesce(s.last_success_at, s.created_at), s.resumed_at)
                                  < now() - interval '3 days'
                               then now() + interval '1 day'
                             -- yeni fail_count = eski + 1 olduğundan 2^(yeni-1) = 2^eski; üs taşmasın diye 10 ile sınırlı
                             else now() + least(interval '4 minutes' * power(2, least(s.fail_count, 10)),
                                                interval '6 hours')
                           end
     where s.id = p_source_id;
  end if;
end;
$$;
