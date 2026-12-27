-- À exécuter UNE FOIS dans Supabase → SQL Editor (après conversion-events.sql).
--
-- Relances automatiques par e-mail (route /api/cron/email-reminders) :
--   profile_incomplete_d1  J+1 après l'inscription, profil incomplet et aucun CV
--   checkout_abandoned_d1  J+1 après l'ouverture du paiement, sans abonnement
--   premium_d1             J+1 après le CV gratuit, sans abonnement
--   premium_d3             J+3 après le CV gratuit, sans abonnement
--
-- Tant que ce script n'est pas exécuté, la route n'envoie rien.

-- 1. Journal des relances : une seule ligne par compte et par étape.
--    La ligne est créée AVANT l'envoi (réservation) : deux exécutions
--    simultanées ne peuvent pas envoyer deux fois le même e-mail.
create table if not exists public.email_reminders (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('profile_incomplete_d1', 'checkout_abandoned_d1', 'premium_d1', 'premium_d3')),
  status      text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  provider_id text,
  error       text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  unique (user_id, kind)
);

create index if not exists email_reminders_kind_date on public.email_reminders (kind, created_at desc);

alter table public.email_reminders enable row level security;
revoke all on table public.email_reminders from anon, authenticated;

-- 2. Désinscription des relances (lien présent dans chaque e-mail).
--    Renseignée = plus aucune relance ; les e-mails de service (paiement,
--    sécurité du compte) ne sont pas concernés.
alter table public.profiles
  add column if not exists email_reminders_opt_out_at timestamptz;

-- Suivi (à lancer dans le SQL Editor) :
-- select kind, status, count(*) from public.email_reminders group by kind, status order by kind;
-- select count(*) from public.profiles where email_reminders_opt_out_at is not null;
