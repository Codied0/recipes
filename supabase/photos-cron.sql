-- =====================================================================
-- Rezeptmanager – automatische Fotosuche alle 5 Minuten (pg_cron)
-- Erst ausführen, NACHDEM die Edge Function "photos" bereitgestellt ist
-- und die Secrets PEXELS_API_KEY und CRON_SECRET gesetzt sind.
--
-- Vorher unten <CRON_SECRET HIER EINSETZEN> durch denselben Wert ersetzen,
-- der in der Edge Function als Secret CRON_SECRET hinterlegt ist.
-- Das Skript kann gefahrlos mehrfach ausgeführt werden.
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Geheimnis im Vault speichern (bzw. aktualisieren, falls schon vorhanden)
do $$
declare
    sid uuid;
begin
    select s.id into sid from vault.secrets s where s.name = 'photos_cron_secret';
    if sid is null then
        perform vault.create_secret('<CRON_SECRET HIER EINSETZEN>', 'photos_cron_secret');
    else
        perform vault.update_secret(sid, '<CRON_SECRET HIER EINSETZEN>');
    end if;
end $$;

-- Alten Job gleichen Namens entfernen
select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'auto-photos';

-- Job anlegen: alle 5 Minuten bis zu 8 Rezepte mit Fotos versorgen
select cron.schedule(
    'auto-photos',
    '*/5 * * * *',
    $$
    select net.http_post(
        url     := 'https://chuyqqhxdptxscmojlbs.supabase.co/functions/v1/photos',
        headers := jsonb_build_object(
                       'Content-Type', 'application/json',
                       'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets
                                         where name = 'photos_cron_secret')),
        body    := '{"mode":"auto","limit":8}'::jsonb
    );
    $$
);


-- ---------------------------------------------------------------------
-- Kontrolle: letzte Läufe anzeigen
--   select * from cron.job_run_details order by start_time desc limit 20;
-- Antworten der Edge Function (Ergebnis von net.http_post):
--   select id, status_code, content, created from net._http_response order by created desc limit 20;
--
-- Anhalten:
--   select cron.unschedule('auto-photos');
-- ---------------------------------------------------------------------
