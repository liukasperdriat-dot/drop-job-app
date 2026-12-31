-- À exécuter UNE FOIS dans Supabase → SQL Editor (après conversion-events.sql).
--
-- Autorise l'événement « ats_tested » : une analyse réussie dans l'outil Score ATS.
-- Aucune donnée existante n'est modifiée. Tant que ce script n'est pas exécuté,
-- le site fonctionne normalement (ces analyses ne sont simplement pas comptées).

begin;
alter table public.conversion_events drop constraint if exists conversion_events_event_check;
alter table public.conversion_events add constraint conversion_events_event_check
  check (event in ('ats_tested', 'signup', 'profile_completed', 'cv_generated', 'checkout_opened', 'subscription_paid'));
commit;

-- Score ATS sur 30 jours (à lancer dans le SQL Editor) :
-- select event, metadata ->> 'origin' as provenance, count(*) as total
-- from public.conversion_events
-- where event in ('ats_tested', 'signup') and created_at > now() - interval '30 days'
-- group by 1, 2 order by 1, 3 desc;
