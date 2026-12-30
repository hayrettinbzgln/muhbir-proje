-- Muhbir: ana sayfa yenileme görevini AÇAR
-- Görev 'muhbir-refresh-home' (ana_sayfa_bolumleri migration'ında kapalı kuruldu); refresh-home elle çalıştırılıp doğrulandı.
-- Görev bulunamazsa hata verir; sessizce geçmez.

do $$
declare
  v_jobid bigint;
begin
  select jobid into v_jobid from cron.job where jobname = 'muhbir-refresh-home';
  if v_jobid is null then
    raise exception 'muhbir-refresh-home görevi bulunamadı';
  end if;
  perform cron.alter_job(v_jobid, active := true);
end;
$$;
