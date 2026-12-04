-- Pièces jointes d'articles (PDF et autres documents publics)
create table article_attachments (
  id          uuid primary key default gen_random_uuid(),
  article_id  uuid not null references articles(id) on delete cascade,
  file_id     uuid not null references files(id) on delete restrict,
  label       text not null,                  -- nom affiché (ex. "Rapport annuel 2024")
  sort        int  not null default 0,
  created_at  timestamptz not null default now()
);
create index article_attachments_article_ix on article_attachments(article_id, sort);
