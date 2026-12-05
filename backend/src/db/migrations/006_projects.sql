-- Projets UJAM
create table projects (
  id            uuid         primary key default gen_random_uuid(),
  country_id    uuid         references countries(id),
  territory_id  uuid         references territories(id),
  author_id     uuid         references users(id),
  title         varchar(255) not null,
  slug          varchar(255) not null unique,
  excerpt       text,
  body          text         not null default '',
  image_url     text,
  scope_type    text         not null default 'global'
                             check (scope_type in ('global','country','territory')),
  status        text         not null default 'draft'
                             check (status in ('draft','review','published','completed','archived')),
  start_date    date,
  end_date      date,
  published_at  timestamptz,
  created_at    timestamptz  not null default now(),
  updated_at    timestamptz  not null default now()
);

create index projects_pub_ix      on projects(status, published_at desc);
create index projects_country_ix  on projects(country_id, scope_type);
create index projects_slug_ix     on projects(slug);

-- Pièces jointes PDF de projets
create table project_attachments (
  id          uuid         primary key default gen_random_uuid(),
  project_id  uuid         not null references projects(id) on delete cascade,
  file_id     uuid         not null references files(id) on delete restrict,
  label       text         not null,
  sort        int          not null default 0,
  created_at  timestamptz  not null default now()
);

create index project_attachments_project_ix on project_attachments(project_id, sort);
