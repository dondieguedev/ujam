-- Partenaires UJAM
create table partners (
  id           uuid         primary key default gen_random_uuid(),
  country_id   uuid         references countries(id),
  name         varchar(200) not null,
  logo_url     text,
  description  text,
  website_url  text,
  scope_type   text         not null default 'global'
                            check (scope_type in ('global','country')),
  active       boolean      not null default true,
  sort         int          not null default 0,
  created_by   uuid         references users(id),
  created_at   timestamptz  not null default now(),
  updated_at   timestamptz  not null default now()
);

create index partners_scope_ix on partners(scope_type, country_id, active, sort);
