-- Muhbir: şehir haberi toplama ve akşam özeti görevlerini AÇAR
-- Görevler sehir_haberleri migration'ında kapalı kuruldu; city-digest elle çalıştırılıp doğrulandı.
-- Görevlerden biri bulunamazsa hata verir; sessizce geçmez.

do $$
declare
  v_name text;
  v_jobid bigint;
begin
  foreach v_name in array array['muhbir-city-collect', 'muhbir-city-digest', 'muhbir-city-digest-last'] loop
    select jobid into v_jobid from cron.job where jobname = v_name;
    if v_jobid is null then
      raise exception '% görevi bulunamadı', v_name;
    end if;
    perform cron.alter_job(v_jobid, active := true);
  end loop;
end;
$$;
