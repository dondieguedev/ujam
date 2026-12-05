-- Projets UJAM (MySQL/MariaDB)
CREATE TABLE IF NOT EXISTS projects (
  id            CHAR(36)      PRIMARY KEY DEFAULT (UUID()),
  country_id    CHAR(36)      NULL,
  territory_id  CHAR(36)      NULL,
  author_id     CHAR(36)      NULL,
  title         VARCHAR(255)  NOT NULL,
  slug          VARCHAR(255)  NOT NULL UNIQUE,
  excerpt       TEXT,
  body          LONGTEXT      NOT NULL DEFAULT '',
  image_url     TEXT,
  scope_type    VARCHAR(20)   NOT NULL DEFAULT 'global',
  status        VARCHAR(20)   NOT NULL DEFAULT 'draft',
  start_date    DATE,
  end_date      DATE,
  published_at  DATETIME,
  created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX projects_pub_ix     ON projects(status, published_at DESC);
CREATE INDEX projects_country_ix ON projects(country_id, scope_type);

-- Pièces jointes PDF de projets
CREATE TABLE IF NOT EXISTS project_attachments (
  id          CHAR(36)      PRIMARY KEY DEFAULT (UUID()),
  project_id  CHAR(36)      NOT NULL,
  file_id     CHAR(36)      NOT NULL,
  label       VARCHAR(300)  NOT NULL,
  sort        INT           NOT NULL DEFAULT 0,
  created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX project_attachments_project_ix ON project_attachments(project_id, sort);
