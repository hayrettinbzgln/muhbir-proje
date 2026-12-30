-- G1: Öne çıkan (is_featured) VE feed_type = 'rss' kaynaklar:
--   - hata beklemesi en fazla 1 saat (4, 8, 16, 32, 60, 60 … dk)
--   - 3 gün başarısızlıkta bile 'failed'a düşmez, günde bir denemeye geçmez (status olduğu gibi kalır)
-- Diğer tüm kaynaklar (google_news dahil, T24 dahil): davranış birebir aynı
--   (en fazla 6 saat; 3 gün başarı yoksa 'failed' + günde bir deneme).
-- Başarı yolu değişmedi. security invoker, search_path = '' ve yetkiler aynı.
create or replace function public.record_source_result(
  p_source_id     uuid,
  p_ok            boolean,
  p_error         text default null,
  p_etag          text default null,
  p_last_modified text default null
)
returns void
language plpgsql
security invoker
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
                             when coalesce(s.last_success_at, s.created_at) < now() - interval '3 days' then 'failed'
                             else s.status
                           end,
           next_fetch_at = case
                             -- öne çıkan rss: aynı katlanan bekleme, ama en fazla 1 saat
                             when s.is_featured and s.feed_type = 'rss'
                               then now() + least(interval '4 minutes' * power(2, least(s.fail_count, 10)),
                                                  interval '1 hour')
                             when coalesce(s.last_success_at, s.created_at) < now() - interval '3 days'
                               then now() + interval '1 day'
                             -- yeni fail_count = eski + 1 olduğundan 2^(yeni-1) = 2^eski; üs taşmasın diye 10 ile sınırlı
                             else now() + least(interval '4 minutes' * power(2, least(s.fail_count, 10)),
                                                interval '6 hours')
                           end
     where s.id = p_source_id;
  end if;
end;
$$;

-- Yetkiler bugünküyle aynı (create or replace yetkileri korur; açıkça yeniden yazılır)
revoke execute on function public.record_source_result(uuid, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.record_source_result(uuid, boolean, text, text, text) to service_role;
