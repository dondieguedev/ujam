-- UJAM : schéma complet (phases 1 à 6)
create table settings (
  key text primary key, value jsonb not null, updated_by uuid, updated_at timestamptz not null default now()
);
create table settings_history (
  id bigserial primary key, key text not null, old_value jsonb, new_value jsonb, changed_by uuid, reason text, changed_at timestamptz not null default now()
);
create table counters (name text primary key, last bigint not null default 0);

create table countries (
  id uuid primary key default gen_random_uuid(),
  iso2 char(2) not null unique, name text not null, currency text not null default 'XOF',
  phone_prefix text not null, lang text not null default 'fr',
  level_labels jsonb not null default '["Département","Commune","Arrondissement"]',
  active boolean not null default false, visible boolean not null default true,
  fee_amount numeric(14,2), deactivated_reason text, bank_instructions text,
  created_at timestamptz not null default now()
);
create table territories (
  id uuid primary key default gen_random_uuid(),
  country_id uuid not null references countries(id),
  parent_id uuid references territories(id),
  level smallint not null check (level between 1 and 3),
  name text not null, code text not null, active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index territories_code_uq on territories (country_id, coalesce(parent_id,'00000000-0000-0000-0000-000000000000'::uuid), code);
create index territories_parent_ix on territories(parent_id);

create table users (
  id uuid primary key default gen_random_uuid(),
  email text, phone text, email_verified_at timestamptz, phone_verified_at timestamptz,
  first_name text, last_name text, sex text check (sex in ('F','M','X')), birth_date date,
  nationality text, profession text, situation text, id_doc_number text, bio text,
  photo_file_id uuid, show_public boolean not null default false,
  country_id uuid references countries(id), territory_id uuid references territories(id),
  member_number text unique, google_sub text unique,
  status text not null default 'prospect' check (status in ('prospect','pending_confirmation','active','suspended','blocked','archived','deleted')),
  is_root boolean not null default false,
  lang text not null default 'fr', theme text not null default 'auto',
  created_via text not null default 'adhesion', consent_at timestamptz,
  created_at timestamptz not null default now(), activated_at timestamptz, last_login_at timestamptz,
  check (is_root or (country_id is not null and territory_id is not null)),
  check (email is not null or phone is not null or status = 'deleted')
);
create unique index users_email_uq on users (lower(email)) where email is not null and status <> 'deleted';
create unique index users_phone_uq on users (phone) where phone is not null and status <> 'deleted';
create table member_counters (territory_id uuid primary key references territories(id), last int not null default 0);

create table otp_codes (
  id uuid primary key default gen_random_uuid(), purpose text not null, target text not null, channel text not null,
  code_hash text not null, user_id uuid references users(id), ref text, attempts int not null default 0,
  expires_at timestamptz not null, consumed_at timestamptz, created_at timestamptz not null default now()
);
create index otp_target_ix on otp_codes(target, purpose, created_at desc);
create table rate_limits (key text not null, window_start timestamptz not null, count int not null default 0, primary key (key, window_start));
create table sessions (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id),
  token_hash text not null unique, method text not null, user_agent text, ip text,
  created_at timestamptz not null default now(), expires_at timestamptz not null, last_seen_at timestamptz not null default now(),
  stepup_at timestamptz, revoked_at timestamptz
);
create table passkeys (
  id text primary key, user_id uuid not null references users(id), public_key bytea not null, counter bigint not null default 0,
  transports jsonb, name text, created_at timestamptz not null default now(), last_used_at timestamptz
);
create table webauthn_challenges (
  id uuid primary key default gen_random_uuid(), user_id uuid, challenge text not null, purpose text not null, expires_at timestamptz not null
);

create table role_assignments (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id),
  role text not null, scope_type text not null check (scope_type in ('global','country','territory')), scope_id uuid,
  extra_permissions jsonb not null default '{"grant":[],"deny":[]}',
  source text not null default 'manual', mandate_id uuid, granted_by uuid, reason text,
  created_at timestamptz not null default now(), revoked_at timestamptz, revoked_by uuid
);
create index role_assign_user_ix on role_assignments(user_id) where revoked_at is null;

create table audit_log (
  id bigserial primary key, at timestamptz not null default now(), actor_id uuid, actor_label text,
  action text not null, resource_type text, resource_id text, country_id uuid, meta jsonb, reason text, ip text,
  prev_hash text, hash text
);
create or replace function audit_immutable() returns trigger as $$
begin raise exception 'audit_log est en ajout seul'; end; $$ language plpgsql;
create trigger audit_no_update before update or delete on audit_log for each row execute function audit_immutable();
create trigger audit_no_truncate before truncate on audit_log for each statement execute function audit_immutable();

create table files (
  id uuid primary key default gen_random_uuid(), path text not null, original_name text, mime text, size bigint,
  owner_id uuid, purpose text, encrypted boolean not null default false, created_at timestamptz not null default now()
);

create table bureaus (
  id uuid primary key default gen_random_uuid(),
  level text not null check (level in ('leadership','coordination','national','departmental','communal','territorial')),
  country_id uuid references countries(id), territory_id uuid references territories(id),
  name text not null, status text not null default 'active' check (status in ('active','provisional','archived')),
  max_members int, term_years int, max_renewals int, created_at timestamptz not null default now()
);
create unique index bureaus_unit_uq on bureaus (level, coalesce(country_id,'00000000-0000-0000-0000-000000000000'::uuid), coalesce(territory_id,'00000000-0000-0000-0000-000000000000'::uuid)) where status <> 'archived';
create table positions (
  id uuid primary key default gen_random_uuid(), bureau_id uuid not null references bureaus(id) on delete cascade,
  key text not null, title text not null, seats int not null default 1, sort int not null default 0, grants_role text
);
create table mandates (
  id uuid primary key default gen_random_uuid(), bureau_id uuid not null references bureaus(id), position_id uuid not null references positions(id),
  user_id uuid not null references users(id), start_date date not null, end_date date not null, term_number int not null default 1,
  status text not null default 'active' check (status in ('active','ended','revoked')),
  appointed_by uuid, call_id uuid, candidacy_id uuid, override_reason text, end_reason text,
  created_at timestamptz not null default now(), ended_at timestamptz
);
create index mandates_user_ix on mandates(user_id);
create index mandates_bureau_ix on mandates(bureau_id) where status = 'active';

create table payments (
  id uuid primary key default gen_random_uuid(), user_id uuid references users(id), country_id uuid references countries(id),
  purpose text not null check (purpose in ('adhesion','study_fee','other')), ref_type text, ref_id uuid,
  amount numeric(14,2) not null, currency text not null,
  status text not null default 'pending' check (status in ('pending','proof_submitted','paid','failed','expired','cancelled','refunded')),
  provider text, provider_ref text, checkout_url text,
  payer_name text, payer_email text, payer_phone text,
  receipt_number text unique, paid_at timestamptz,
  link_token_hash text unique, link_code_hash text, link_expires_at timestamptz, link_attempts int not null default 0, link_sent_count int not null default 0,
  reminders_sent int not null default 0, last_reminder_at timestamptz, meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index payments_user_ix on payments(user_id);
create index payments_status_ix on payments(status);
create unique index payments_provider_uq on payments(provider, provider_ref) where provider_ref is not null;
create table payment_events (id bigserial primary key, payment_id uuid not null references payments(id), type text not null, payload jsonb, at timestamptz not null default now());
create table payment_proofs (
  id uuid primary key default gen_random_uuid(), payment_id uuid not null references payments(id), file_id uuid references files(id),
  reference text, note text, status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid, reviewed_at timestamptz, review_note text, created_at timestamptz not null default now()
);
create table provider_coverage (
  id uuid primary key default gen_random_uuid(), country_id uuid not null references countries(id), provider text not null,
  active boolean not null default true, priority int not null default 10, methods jsonb not null default '[]', note text,
  unique (country_id, provider)
);

create table notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid references users(id), channel text not null check (channel in ('email','whatsapp','inapp')),
  to_addr text, template text not null, subject text, body text not null, payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  attempts int not null default 0, error text, provider_ref text, send_after timestamptz not null default now(), sent_at timestamptz,
  read_at timestamptz, dedupe_key text unique, created_at timestamptz not null default now()
);
create index notifications_user_ix on notifications(user_id, created_at desc);
create index notifications_pending_ix on notifications(status, send_after);

create table articles (
  id uuid primary key default gen_random_uuid(), country_id uuid references countries(id),
  category text not null check (category in ('communique','compte_rendu','discours','point_presse','actualite')),
  title text not null, slug text not null unique, excerpt text, body text not null default '', image_url text,
  status text not null default 'draft' check (status in ('draft','review','published','archived')),
  published_at timestamptz, scheduled_at timestamptz, author_id uuid, reviewer_id uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table pages (
  id uuid primary key default gen_random_uuid(), slug text not null unique, country_id uuid references countries(id),
  title text not null, body text not null default '', menu_group text, sort int not null default 0,
  hidden boolean not null default false, is_system boolean not null default false, updated_at timestamptz not null default now()
);
create table heroes (
  id uuid primary key default gen_random_uuid(), country_id uuid references countries(id), title text not null, subtitle text,
  image_url text, link_label text, link_url text, sort int not null default 0, active boolean not null default true,
  created_by uuid, created_at timestamptz not null default now()
);
create table contact_messages (
  id uuid primary key default gen_random_uuid(), name text, email text, subject text, message text not null, country_id uuid,
  status text not null default 'new', handled_by uuid, created_at timestamptz not null default now()
);

create table call_campaigns (
  id uuid primary key default gen_random_uuid(), title text not null, type text not null check (type in ('A','B')),
  scope jsonb not null default '{}', status text not null default 'open', created_by uuid, created_at timestamptz not null default now()
);
create table calls (
  id uuid primary key default gen_random_uuid(), campaign_id uuid references call_campaigns(id), type text not null check (type in ('A','B')),
  title text not null, description text, country_id uuid references countries(id), territory_id uuid references territories(id),
  bureau_level text, bureau_id uuid references bureaus(id),
  status text not null default 'draft' check (status in ('draft','open','closed','decided','cancelled')),
  opens_at timestamptz, closes_at timestamptz, decision_deadline timestamptz,
  confirm_days int not null default 7, study_fee numeric(14,2) not null default 0, currency text,
  require_adhesion_on_confirm boolean not null default true, decision_rule text not null default 'authority' check (decision_rule in ('authority','majority')),
  multi_post_limit int not null default 1, refund_study_fee boolean not null default false,
  config jsonb not null default '{}', created_by uuid, created_at timestamptz not null default now()
);
create table call_posts (
  id uuid primary key default gen_random_uuid(), call_id uuid not null references calls(id) on delete cascade, title text not null,
  position_key text, seats int not null default 1, mode text not null default 'single' check (mode in ('single','multiple')),
  sort int not null default 0, position_id uuid references positions(id)
);
create table call_requirements (
  id uuid primary key default gen_random_uuid(), call_id uuid not null references calls(id) on delete cascade,
  key text not null, label text not null, kind text not null default 'file' check (kind in ('file','text')),
  required boolean not null default true, formats jsonb not null default '["pdf","jpg","jpeg","png"]', max_mb int not null default 5,
  template_url text, sort int not null default 0, unique (call_id, key)
);
create table call_criteria (
  id uuid primary key default gen_random_uuid(), call_id uuid not null references calls(id) on delete cascade,
  type text not null, params jsonb not null default '{}', label text
);
create table call_steps (
  id uuid primary key default gen_random_uuid(), call_id uuid not null references calls(id) on delete cascade,
  key text not null, label text not null, sort int not null default 0, required boolean not null default true, due_days int, unique (call_id, key)
);
create table committee_members (
  id uuid primary key default gen_random_uuid(), call_id uuid not null references calls(id) on delete cascade, user_id uuid not null references users(id),
  role text not null default 'member', unique (call_id, user_id)
);
create table candidacies (
  id uuid primary key default gen_random_uuid(), call_id uuid not null references calls(id), post_id uuid references call_posts(id),
  user_id uuid references users(id), applicant jsonb not null default '{}', contact_email text, contact_phone text, contact_verified_at timestamptz,
  token_hash text unique,
  status text not null default 'draft' check (status in ('draft','submitted','awaiting_payment','paid','under_review','accepted','rejected','waitlist','awaiting_confirmation','confirmed','expired','ineligible','withdrawn','closed_post')),
  payment_id uuid references payments(id), data jsonb not null default '{}', eligibility jsonb, waitlist_pos int,
  accepted_at timestamptz, confirm_deadline timestamptz, confirmed_at timestamptz, decision_reason text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), submitted_at timestamptz
);
create unique index candidacies_contact_uq on candidacies (call_id, lower(contact_email)) where contact_email is not null and status not in ('withdrawn');
create index candidacies_call_ix on candidacies(call_id, status);
create table candidacy_documents (
  id uuid primary key default gen_random_uuid(), candidacy_id uuid not null references candidacies(id) on delete cascade,
  requirement_key text not null, file_id uuid not null references files(id), created_at timestamptz not null default now(), unique (candidacy_id, requirement_key)
);
create table candidacy_steps_done (candidacy_id uuid not null references candidacies(id) on delete cascade, step_key text not null, done_at timestamptz not null default now(), primary key (candidacy_id, step_key));
create table candidacy_votes (
  id uuid primary key default gen_random_uuid(), candidacy_id uuid not null references candidacies(id) on delete cascade, voter_id uuid not null references users(id),
  decision text not null check (decision in ('accept','reject','abstain')), score int, comment text, created_at timestamptz not null default now(), unique (candidacy_id, voter_id)
);
