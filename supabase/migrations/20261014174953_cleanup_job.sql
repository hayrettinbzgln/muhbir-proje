-- Muhbir: gece temizlik görevi
-- DURUM: HENÜZ UYGULANMADI. Silme komutu içerdiği için Supabase onay istiyor;
-- onay ekranı sohbet içinden iptal oldu. Claude Code kurulunca terminalden uygulanacak.

-- Eski verinin temizliği (her gece çalışır)
create or replace function public.cleanup_old_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
end;
$$;

revoke execute on function public.cleanup_old_data() from public, anon, authenticated;

-- Zamanlanmış görevler için pg_cron
create extension if not exists pg_cron;

-- Her gece 03:00 (Türkiye saati) = 00:00 UTC: 14 günden eski haberleri ve eski kayıtları sil
select cron.schedule(
  'muhbir-cleanup-old-data',
  '0 0 * * *',
  $$select public.cleanup_old_data();$$
);
