-- Invitations administrateur (lien unique 72h) - MySQL
create table invitations (
  id              char(36)     primary key default (uuid()),
  token           varchar(100) not null unique,
  invited_by      char(36)     not null references users(id),
  email           varchar(255),
  phone           varchar(30),
  territory_id    char(36)     references territories(id),
  require_payment tinyint(1)   not null default 1,
  note            text,
  status          varchar(20)  not null default 'pending',
  expires_at      datetime     not null default (date_add(now(), interval 72 hour)),
  accepted_at     datetime,
  created_user_id char(36)     references users(id),
  created_at      datetime     not null default current_timestamp
);
create index invitations_token_ix on invitations(token);
create index invitations_inviter_ix on invitations(invited_by, created_at);
