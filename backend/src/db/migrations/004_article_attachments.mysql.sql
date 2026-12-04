-- Pièces jointes d'articles (PDF et autres documents publics)
create table article_attachments (
  id          char(36)     primary key default (uuid()),
  article_id  char(36)     not null references articles(id) on delete cascade,
  file_id     char(36)     not null references files(id) on delete restrict,
  label       varchar(300) not null,
  sort        int          not null default 0,
  created_at  datetime     not null default current_timestamp
);
create index article_attachments_article_ix on article_attachments(article_id, sort);
