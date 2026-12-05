-- Partenaires UJAM (MySQL/MariaDB)
CREATE TABLE IF NOT EXISTS partners (
  id           CHAR(36)      PRIMARY KEY DEFAULT (UUID()),
  country_id   CHAR(36)      NULL,
  name         VARCHAR(200)  NOT NULL,
  logo_url     TEXT,
  description  TEXT,
  website_url  TEXT,
  scope_type   VARCHAR(10)   NOT NULL DEFAULT 'global',
  active       TINYINT(1)    NOT NULL DEFAULT 1,
  sort         INT           NOT NULL DEFAULT 0,
  created_by   CHAR(36)      NULL,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX partners_scope_ix ON partners(scope_type, country_id, active, sort);
