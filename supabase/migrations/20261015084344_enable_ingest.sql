-- Muhbir: haber toplama görevini AÇAR
-- Görev 'muhbir-ingest-news' (schedule_ingest migration'ında kapalı kuruldu).
-- Görev bulunamazsa hata verir; sessizce geçmez.

do $$
declare
  v_jobid bigint;
begin
  select jobid into v_jobid from cron.job where jobname = 'muhbir-ingest-news';
  if v_jobid is null then
    raise exception 'muhbir-ingest-news görevi bulunamadı';
  end if;
  perform cron.alter_job(v_jobid, active := true);
end;
$$;
