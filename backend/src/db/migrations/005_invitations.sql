-- Invitations administrateur (lien unique 72h)
create table invitations (
  id            uuid primary key default gen_random_uuid(),
  token         text not null unique,
  invited_by    uuid not null references users(id),
  email         text,
  phone         text,
  territory_id  uuid references territories(id),
  require_payment boolean not null default true,
  note          text,
  status        text not null default 'pending'
                  check (status in ('pending','accepted','expired','cancelled')),
  expires_at    timestamptz not null default now() + interval '72 hours',
  accepted_at   timestamptz,
  created_user_id uuid references users(id),
  created_at    timestamptz not null default now(),
  check (email is not null or phone is not null)
);
create index invitations_token_ix on invitations(token) where status = 'pending';
create index invitations_inviter_ix on invitations(invited_by, created_at desc);
