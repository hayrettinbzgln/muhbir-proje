-- Muhbir: haber toplama altyapısı (ingest-news Edge Function'ı için)
-- 1) pg_net (pg_cron'un Edge Function'ı çağırması için)
-- 2) sources: koşullu istek (etag / last_modified) ve geri çekilme (next_fetch_at / last_success_at) sütunları
-- 3) claim_sources_for_fetch, record_source_result, verify_ingest_secret — yalnızca service_role çağırabilir

create extension if not exists pg_net with schema extensions;

-- ---------- sources: yeni sütunlar ----------
alter table public.sources
  add column etag            text,                              -- son yanıtın ETag başlığı
  add column last_modified   text,                              -- son yanıtın Last-Modified başlığı
  add column next_fetch_at   timestamptz not null default now(), -- bu zamandan önce taranmaz (geri çekilme)
  add column last_success_at timestamptz;                       -- son başarılı tarama

comment on column public.sources.next_fetch_at is
  'Bir sonraki taramanın en erken zamanı. Başarıda +4 dk; hatada 4 dk x 2^(hata-1), en fazla 6 saat; failed ise +1 gün.';

-- Taranma sırası gelen kaynakları hızlı bulmak için (yalnızca taranan durumlar)
create index sources_due_idx on public.sources (next_fetch_at)
  where status in ('active', 'failed');

-- ---------- 1) Taranacak kaynakları sahiplen ----------
-- Sırası gelen kaynakları seçer ve hemen "sahiplenir": next_fetch_at = şimdi + 10 dk.
-- Böylece üst üste binen ikinci bir tur aynı kaynağı alamaz. Gerçek değer record_source_result ile yazılır;
-- fonksiyon yarıda kalırsa kaynak en geç 10 dk sonra yeniden seçilebilir.
-- security invoker: service_role tabloya zaten erişebiliyor, fazladan yetki gerekmez.
create or replace function public.claim_sources_for_fetch(p_limit integer)
returns table (
  id            uuid,
  name          text,
  feed_url      text,
  feed_type     text,
  etag          text,
  last_modified text,
  is_featured   boolean,
  status        text
)
language sql
security invoker
set search_path = ''
as $$
  with picked as (
    select s.id
    from public.sources s
    where s.status in ('active', 'failed')
      and s.feed_url is not null
      and s.next_fetch_at <= now()
    order by s.last_fetched_at asc nulls first
    limit least(greatest(p_limit, 1), 100)
    for update skip locked
  )
  update public.sources s
     set last_fetched_at = now(),
         next_fetch_at   = now() + interval '10 minutes'
    from picked
   where s.id = picked.id
  returning s.id, s.name, s.feed_url, s.feed_type, s.etag, s.last_modified, s.is_featured, s.status;
$$;

-- ---------- 2) Tarama sonucunu yaz ----------
-- Başarı (304 dahil): hata sayacı sıfırlanır, kaynak active olur, 4 dk sonra yeniden taranır.
-- Hata: fail_count + 1; bekleme 4 dk x 2^(fail_count-1), en fazla 6 saat.
--       3 gün boyunca hiç başarı yoksa (hiç olmadıysa eklenme tarihinden beri) status = 'failed'
--       ve günde bir kez denenir.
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
                             when coalesce(s.last_success_at, s.created_at) < now() - interval '3 days' then 'failed'
                             else s.status
                           end,
           next_fetch_at = case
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

-- ---------- 3) pg_cron çağrısının gizli anahtarını doğrula ----------
-- Anahtar yalnızca Vault'ta durur ('muhbir_ingest_secret'); Edge Function'a kopyalanmaz.
-- İki değerin sha256 özeti karşılaştırılır (doğrudan metin karşılaştırmasının zamanlama sızıntısını önler).
-- security definer: Vault'u okumak için gerekli. Yalnızca service_role çağırabilir.
create or replace function public.verify_ingest_secret(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select extensions.digest(ds.decrypted_secret, 'sha256')
              = extensions.digest(coalesce(p_secret, ''), 'sha256')
       from vault.decrypted_secrets ds
      where ds.name = 'muhbir_ingest_secret'
      limit 1),
    false
  );
$$;

-- ---------- Yetkiler: yalnızca service_role ----------
revoke execute on function public.claim_sources_for_fetch(integer) from public, anon, authenticated;
revoke execute on function public.record_source_result(uuid, boolean, text, text, text) from public, anon, authenticated;
revoke execute on function public.verify_ingest_secret(text) from public, anon, authenticated;
grant execute on function public.claim_sources_for_fetch(integer) to service_role;
grant execute on function public.record_source_result(uuid, boolean, text, text, text) to service_role;
grant execute on function public.verify_ingest_secret(text) to service_role;
