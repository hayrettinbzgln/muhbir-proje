-- "Tümünü sil": bildirim listeden kaldırılır, satır silinmez.
-- claim_notifications günlük sayıyı, build_notifications "bu haber bildirildi mi"yi bu satırlardan okur;
-- satır silinseydi günlük sınır sıfırlanır ve aynı haber yeniden bildirilebilirdi. 30 günlük temizlik değişmez.

alter table public.notifications add column hidden_at timestamptz;
comment on column public.notifications.hidden_at is 'Kullanıcının listesinden kaldırdığı an. Yalnızca clear_notifications yazar.';
-- Liste fonksiyonları çağıranın yetkisiyle çalışır: okuma gerekir, yazma verilmez
grant select (hidden_at) on public.notifications to authenticated;

create function public.clear_notifications(p_until timestamptz)
returns void
language sql
security definer
set search_path = ''
as $$
  with cleared as (
    update public.notifications x
       set hidden_at = now(),
           read_at = coalesce(x.read_at, now()),
           -- Bekleyen telefona da gitmez. 'sending' gönderimin elindedir: durumuna dokunulmaz
           status = case x.status when 'pending' then 'skipped' else x.status end,
           error = case x.status when 'pending' then 'cleared' else x.error end
     where x.user_id = (select auth.uid())
       and x.hidden_at is null
       -- p_until boşsa hiçbir satır seçilmez (least boş değeri atlar, bu yüzden ayrıca yazılır)
       and p_until is not null
       and x.scheduled_for <= least(p_until, now())
    returning x.user_id, x.topic_key, x.status, x.error, x.covers_until
  )
  -- Konu ilerlemezse akşam özeti yeniden üretilir. last_at değişmez: telefona bir şey gitmedi
  update public.notification_topics t
     set since = greatest(t.since, c.covers_until)
    from cleared c
   where c.status = 'skipped' and c.error = 'cleared'
     and t.user_id = c.user_id and t.topic_key = c.topic_key;
$$;
comment on function public.clear_notifications(timestamptz) is 'Kullanıcının verilen ana kadarki bildirimlerini listesinden kaldırır; satırlar 30 günlük temizliğe kadar kalır.';
revoke execute on function public.clear_notifications(timestamptz) from public, anon;
grant execute on function public.clear_notifications(timestamptz) to authenticated;

create or replace function public.claim_notifications(p_schedule jsonb, p_users integer)
returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  -- Yarıda kalmış gönderim: gidip gitmediği bilinmiyor, ikinci kez gönderilmez (uygulamadaki listede durur)
  update public.notifications
     set status = 'failed', error = 'unknown_outcome'
   where status = 'sending' and claimed_at < now() - interval '10 minutes';

  -- Gönderilirken silinmiş, sonra yeniden denenmek üzere sıraya dönmüş kayıt gönderilmez.
  -- Beklemede kalsaydı benzersiz indeks o konunun yeni bildirimini engellerdi
  with cleared as (
    update public.notifications x
       set status = 'skipped', error = 'cleared'
     where x.status = 'pending' and x.hidden_at is not null
    returning x.user_id, x.topic_key, x.covers_until
  )
  update public.notification_topics t
     set since = greatest(t.since, c.covers_until)
    from cleared c
   where t.user_id = c.user_id and t.topic_key = c.topic_key;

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
$function$;

create or replace function public.get_notifications(
  p_limit integer default 20,
  p_before_at timestamptz default null,
  p_before_id uuid default null,
  p_id uuid default null
)
returns table (id uuid, type text, title text, body text, topic_name text, article_count integer, at timestamptz, is_read boolean, article_id uuid, article_url text)
language sql
stable
set search_path = ''
as $function$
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
     -- Listeden silinen, telefonun bildirim merkezinde durabilir: kimliğiyle istenince yine açılır
     and case when p_id is null then x.hidden_at is null else x.id = p_id end
     and (p_before_at is null or (x.scheduled_for, x.id) < (p_before_at, p_before_id))
   order by x.scheduled_for desc, x.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$function$;

create or replace function public.get_unread_notification_count()
returns integer
language sql
stable
set search_path = ''
as $function$
  select count(*)::integer
    from public.notifications x
   where x.user_id = (select auth.uid()) and x.scheduled_for <= now() and x.read_at is null and x.hidden_at is null;
$function$;
