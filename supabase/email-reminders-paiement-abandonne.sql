-- À exécuter UNE FOIS dans Supabase → SQL Editor, si email-reminders.sql a déjà été exécuté.
--
-- Autorise la relance « paiement abandonné » (checkout_abandoned_d1) dans le journal
-- des relances. Tant que ce script n'est pas exécuté, cette relance n'est pas envoyée
-- (les autres continuent normalement).

begin;
alter table public.email_reminders drop constraint if exists email_reminders_kind_check;
alter table public.email_reminders add constraint email_reminders_kind_check
  check (kind in ('profile_incomplete_d1', 'checkout_abandoned_d1', 'premium_d1', 'premium_d3'));
commit;
