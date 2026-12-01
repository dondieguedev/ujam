-- UJAM : schéma complet adapté MariaDB / MySQL 8.0+
-- Colonnes virtuelles COALESCE remplacées par colonnes normales + triggers
-- (MariaDB ne supporte pas COALESCE dans GENERATED ALWAYS AS)
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS settings (
  `key` VARCHAR(255) PRIMARY KEY,
  value JSON NOT NULL,
  updated_by CHAR(36),
  updated_at DATETIME NOT NULL DEFAULT NOW()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS settings_history (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  `key` VARCHAR(255) NOT NULL,
  old_value JSON,
  new_value JSON,
  changed_by CHAR(36),
  reason TEXT,
  changed_at DATETIME NOT NULL DEFAULT NOW()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS counters (
  name VARCHAR(255) PRIMARY KEY,
  last BIGINT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS countries (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  iso2 CHAR(2) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'XOF',
  phone_prefix VARCHAR(20) NOT NULL,
  lang VARCHAR(10) NOT NULL DEFAULT 'fr',
  level_labels JSON NOT NULL DEFAULT ('["Département","Commune","Arrondissement"]'),
  active TINYINT(1) NOT NULL DEFAULT 0,
  visible TINYINT(1) NOT NULL DEFAULT 1,
  fee_amount DECIMAL(14,2),
  deactivated_reason TEXT,
  bank_instructions TEXT,
  created_at DATETIME NOT NULL DEFAULT NOW()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- territories : parent_id_nn est une colonne normale maintenue par trigger
CREATE TABLE IF NOT EXISTS territories (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  country_id CHAR(36) NOT NULL,
  parent_id CHAR(36),
  level SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 3),
  name VARCHAR(255) NOT NULL,
  code VARCHAR(20) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT NOW(),
  parent_id_nn VARCHAR(36) NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  CONSTRAINT fk_ter_country FOREIGN KEY (country_id) REFERENCES countries(id),
  CONSTRAINT fk_ter_parent  FOREIGN KEY (parent_id)  REFERENCES territories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE UNIQUE INDEX territories_code_uq ON territories (country_id, parent_id_nn, code);
CREATE INDEX territories_parent_ix ON territories(parent_id);

-- Trigger : maintenir parent_id_nn = COALESCE(parent_id, UUID_ZERO)
CREATE TRIGGER territories_before_insert
BEFORE INSERT ON territories FOR EACH ROW
BEGIN
  SET NEW.parent_id_nn = COALESCE(NEW.parent_id, '00000000-0000-0000-0000-000000000000');
END;

CREATE TRIGGER territories_before_update
BEFORE UPDATE ON territories FOR EACH ROW
BEGIN
  SET NEW.parent_id_nn = COALESCE(NEW.parent_id, '00000000-0000-0000-0000-000000000000');
END;

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  email VARCHAR(255),
  phone VARCHAR(50),
  email_verified_at DATETIME,
  phone_verified_at DATETIME,
  first_name VARCHAR(100),
  last_name VARCHAR(100),
  sex ENUM('F','M','X'),
  birth_date DATE,
  nationality VARCHAR(100),
  profession VARCHAR(200),
  situation VARCHAR(200),
  id_doc_number VARCHAR(100),
  bio TEXT,
  photo_file_id CHAR(36),
  show_public TINYINT(1) NOT NULL DEFAULT 0,
  country_id CHAR(36),
  territory_id CHAR(36),
  member_number VARCHAR(100) UNIQUE,
  google_sub VARCHAR(255) UNIQUE,
  status ENUM('prospect','pending_confirmation','active','suspended','blocked','archived','deleted') NOT NULL DEFAULT 'prospect',
  is_root TINYINT(1) NOT NULL DEFAULT 0,
  lang VARCHAR(10) NOT NULL DEFAULT 'fr',
  theme VARCHAR(20) NOT NULL DEFAULT 'auto',
  created_via VARCHAR(50) NOT NULL DEFAULT 'adhesion',
  consent_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT NOW(),
  activated_at DATETIME,
  last_login_at DATETIME,
  CONSTRAINT fk_user_country   FOREIGN KEY (country_id)   REFERENCES countries(id),
  CONSTRAINT fk_user_territory FOREIGN KEY (territory_id) REFERENCES territories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Index uniques sur email/phone (unicité gérée aussi en application pour les deleted)
CREATE UNIQUE INDEX users_email_uq ON users (email);
CREATE UNIQUE INDEX users_phone_uq ON users (phone);

CREATE TABLE IF NOT EXISTS member_counters (
  territory_id CHAR(36) PRIMARY KEY,
  last INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_mc_territory FOREIGN KEY (territory_id) REFERENCES territories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS otp_codes (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  purpose VARCHAR(50) NOT NULL,
  target VARCHAR(255) NOT NULL,
  channel VARCHAR(20) NOT NULL,
  code_hash VARCHAR(255) NOT NULL,
  user_id CHAR(36),
  ref VARCHAR(255),
  attempts INT NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  consumed_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_otp_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX otp_target_ix ON otp_codes(target, purpose, created_at DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  `key` VARCHAR(255) NOT NULL,
  window_start DATETIME NOT NULL,
  count INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`key`, window_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sessions (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36) NOT NULL,
  token_hash VARCHAR(255) NOT NULL UNIQUE,
  method VARCHAR(50) NOT NULL,
  user_agent TEXT,
  ip VARCHAR(45),
  created_at DATETIME NOT NULL DEFAULT NOW(),
  expires_at DATETIME NOT NULL,
  last_seen_at DATETIME NOT NULL DEFAULT NOW(),
  stepup_at DATETIME,
  revoked_at DATETIME,
  CONSTRAINT fk_sess_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS passkeys (
  id VARCHAR(255) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  public_key LONGBLOB NOT NULL,
  counter BIGINT NOT NULL DEFAULT 0,
  transports JSON,
  name VARCHAR(100),
  created_at DATETIME NOT NULL DEFAULT NOW(),
  last_used_at DATETIME,
  CONSTRAINT fk_pk_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS webauthn_challenges (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36),
  challenge TEXT NOT NULL,
  purpose VARCHAR(50) NOT NULL,
  expires_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS role_assignments (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36) NOT NULL,
  role VARCHAR(100) NOT NULL,
  scope_type ENUM('global','country','territory') NOT NULL,
  scope_id CHAR(36),
  extra_permissions JSON NOT NULL DEFAULT ('{"grant":[],"deny":[]}'),
  source VARCHAR(50) NOT NULL DEFAULT 'manual',
  mandate_id CHAR(36),
  granted_by CHAR(36),
  reason TEXT,
  created_at DATETIME NOT NULL DEFAULT NOW(),
  revoked_at DATETIME,
  revoked_by CHAR(36),
  CONSTRAINT fk_ra_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX role_assign_user_ix ON role_assignments(user_id, revoked_at);

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  at DATETIME NOT NULL DEFAULT NOW(),
  actor_id CHAR(36),
  actor_label VARCHAR(255),
  action VARCHAR(100) NOT NULL,
  resource_type VARCHAR(100),
  resource_id VARCHAR(255),
  country_id CHAR(36),
  meta JSON,
  reason TEXT,
  ip VARCHAR(45),
  prev_hash VARCHAR(255),
  hash VARCHAR(255)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS files (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  path TEXT NOT NULL,
  original_name VARCHAR(255),
  mime VARCHAR(100),
  size BIGINT,
  owner_id CHAR(36),
  purpose VARCHAR(100),
  encrypted TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT NOW()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- bureaus : country_id_nn et territory_id_nn sont des colonnes normales maintenues par trigger
CREATE TABLE IF NOT EXISTS bureaus (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  level ENUM('leadership','coordination','national','departmental','communal','territorial') NOT NULL,
  country_id CHAR(36),
  territory_id CHAR(36),
  name VARCHAR(255) NOT NULL,
  status ENUM('active','provisional','archived') NOT NULL DEFAULT 'provisional',
  max_members INT,
  term_years INT,
  max_renewals INT,
  created_at DATETIME NOT NULL DEFAULT NOW(),
  country_id_nn   VARCHAR(36) NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  territory_id_nn VARCHAR(36) NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  CONSTRAINT fk_bur_country   FOREIGN KEY (country_id)   REFERENCES countries(id),
  CONSTRAINT fk_bur_territory FOREIGN KEY (territory_id) REFERENCES territories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE UNIQUE INDEX bureaus_unit_uq ON bureaus (level, country_id_nn, territory_id_nn);

-- Triggers : maintenir country_id_nn et territory_id_nn
CREATE TRIGGER bureaus_before_insert
BEFORE INSERT ON bureaus FOR EACH ROW
BEGIN
  SET NEW.country_id_nn   = COALESCE(NEW.country_id,   '00000000-0000-0000-0000-000000000000');
  SET NEW.territory_id_nn = COALESCE(NEW.territory_id, '00000000-0000-0000-0000-000000000000');
END;

CREATE TRIGGER bureaus_before_update
BEFORE UPDATE ON bureaus FOR EACH ROW
BEGIN
  SET NEW.country_id_nn   = COALESCE(NEW.country_id,   '00000000-0000-0000-0000-000000000000');
  SET NEW.territory_id_nn = COALESCE(NEW.territory_id, '00000000-0000-0000-0000-000000000000');
END;

CREATE TABLE IF NOT EXISTS positions (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  bureau_id CHAR(36) NOT NULL,
  `key` VARCHAR(100) NOT NULL,
  title VARCHAR(255) NOT NULL,
  seats INT NOT NULL DEFAULT 1,
  sort INT NOT NULL DEFAULT 0,
  grants_role VARCHAR(100),
  CONSTRAINT fk_pos_bureau FOREIGN KEY (bureau_id) REFERENCES bureaus(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS mandates (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  bureau_id CHAR(36) NOT NULL,
  position_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  term_number INT NOT NULL DEFAULT 1,
  status ENUM('active','ended','revoked') NOT NULL DEFAULT 'active',
  appointed_by CHAR(36),
  call_id CHAR(36),
  candidacy_id CHAR(36),
  override_reason TEXT,
  end_reason TEXT,
  created_at DATETIME NOT NULL DEFAULT NOW(),
  ended_at DATETIME,
  CONSTRAINT fk_man_bureau   FOREIGN KEY (bureau_id)   REFERENCES bureaus(id),
  CONSTRAINT fk_man_position FOREIGN KEY (position_id) REFERENCES positions(id),
  CONSTRAINT fk_man_user     FOREIGN KEY (user_id)     REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX mandates_user_ix   ON mandates(user_id);
CREATE INDEX mandates_bureau_ix ON mandates(bureau_id, status);

CREATE TABLE IF NOT EXISTS payments (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36),
  country_id CHAR(36),
  purpose ENUM('adhesion','study_fee','other') NOT NULL,
  ref_type VARCHAR(50),
  ref_id CHAR(36),
  amount DECIMAL(14,2) NOT NULL,
  currency VARCHAR(10) NOT NULL,
  status ENUM('pending','proof_submitted','paid','failed','expired','cancelled','refunded') NOT NULL DEFAULT 'pending',
  provider VARCHAR(50),
  provider_ref VARCHAR(255),
  checkout_url TEXT,
  payer_name VARCHAR(255),
  payer_email VARCHAR(255),
  payer_phone VARCHAR(50),
  receipt_number VARCHAR(100) UNIQUE,
  paid_at DATETIME,
  link_token_hash VARCHAR(255) UNIQUE,
  link_code_hash VARCHAR(255),
  link_expires_at DATETIME,
  link_attempts INT NOT NULL DEFAULT 0,
  link_sent_count INT NOT NULL DEFAULT 0,
  reminders_sent INT NOT NULL DEFAULT 0,
  last_reminder_at DATETIME,
  meta JSON NOT NULL DEFAULT ('{}'),
  created_at DATETIME NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_pay_user    FOREIGN KEY (user_id)    REFERENCES users(id),
  CONSTRAINT fk_pay_country FOREIGN KEY (country_id) REFERENCES countries(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX payments_user_ix   ON payments(user_id);
CREATE INDEX payments_status_ix ON payments(status);
CREATE UNIQUE INDEX payments_provider_uq ON payments(provider, provider_ref);

CREATE TABLE IF NOT EXISTS payment_events (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  payment_id CHAR(36) NOT NULL,
  type VARCHAR(50) NOT NULL,
  payload JSON,
  at DATETIME NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_pe_payment FOREIGN KEY (payment_id) REFERENCES payments(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payment_proofs (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  payment_id CHAR(36) NOT NULL,
  file_id CHAR(36),
  reference VARCHAR(255),
  note TEXT,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  reviewed_by CHAR(36),
  reviewed_at DATETIME,
  review_note TEXT,
  created_at DATETIME NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_pp_payment FOREIGN KEY (payment_id) REFERENCES payments(id),
  CONSTRAINT fk_pp_file    FOREIGN KEY (file_id)    REFERENCES files(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS provider_coverage (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  country_id CHAR(36) NOT NULL,
  provider VARCHAR(50) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  priority INT NOT NULL DEFAULT 10,
  methods JSON NOT NULL DEFAULT ('[]'),
  note TEXT,
  UNIQUE KEY uq_prov_coverage (country_id, provider),
  CONSTRAINT fk_pc_country FOREIGN KEY (country_id) REFERENCES countries(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notifications (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36),
  channel ENUM('email','whatsapp','inapp') NOT NULL,
  to_addr TEXT,
  template VARCHAR(100) NOT NULL,
  subject TEXT,
  body LONGTEXT NOT NULL,
  payload JSON NOT NULL DEFAULT ('{}'),
  status ENUM('pending','sent','failed','skipped') NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  error TEXT,
  provider_ref VARCHAR(255),
  send_after DATETIME NOT NULL DEFAULT NOW(),
  sent_at DATETIME,
  read_at DATETIME,
  dedupe_key VARCHAR(255) UNIQUE,
  created_at DATETIME NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX notifications_user_ix    ON notifications(user_id, created_at DESC);
CREATE INDEX notifications_pending_ix ON notifications(status, send_after);

CREATE TABLE IF NOT EXISTS articles (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  country_id CHAR(36),
  territory_id CHAR(36),
  category ENUM('communique','compte_rendu','discours','point_presse','actualite') NOT NULL,
  title VARCHAR(255) NOT NULL,
  slug VARCHAR(255) NOT NULL UNIQUE,
  excerpt TEXT,
  body LONGTEXT NOT NULL DEFAULT '',
  image_url TEXT,
  status ENUM('draft','review','published','archived') NOT NULL DEFAULT 'draft',
  published_at DATETIME,
  scheduled_at DATETIME,
  author_id CHAR(36),
  reviewer_id CHAR(36),
  created_at DATETIME NOT NULL DEFAULT NOW(),
  updated_at DATETIME NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_art_country   FOREIGN KEY (country_id)   REFERENCES countries(id),
  CONSTRAINT fk_art_territory FOREIGN KEY (territory_id) REFERENCES territories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX articles_pub_ix     ON articles(status, published_at DESC);
CREATE INDEX articles_country_ix ON articles(country_id, category);

CREATE TABLE IF NOT EXISTS pages (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  slug VARCHAR(255) NOT NULL UNIQUE,
  country_id CHAR(36),
  title VARCHAR(255) NOT NULL,
  body LONGTEXT NOT NULL DEFAULT '',
  menu_group VARCHAR(100),
  sort INT NOT NULL DEFAULT 0,
  hidden TINYINT(1) NOT NULL DEFAULT 0,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_page_country FOREIGN KEY (country_id) REFERENCES countries(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS heroes (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  country_id CHAR(36),
  title VARCHAR(255) NOT NULL,
  subtitle TEXT,
  image_url TEXT,
  link_label VARCHAR(255),
  link_url TEXT,
  sort INT NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_by CHAR(36),
  created_at DATETIME NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_hero_country FOREIGN KEY (country_id) REFERENCES countries(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS contact_messages (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  name VARCHAR(255),
  email VARCHAR(255),
  subject VARCHAR(255),
  message LONGTEXT NOT NULL,
  country_id CHAR(36),
  status VARCHAR(50) NOT NULL DEFAULT 'new',
  handled_by CHAR(36),
  created_at DATETIME NOT NULL DEFAULT NOW()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS call_campaigns (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  title VARCHAR(255) NOT NULL,
  type ENUM('A','B') NOT NULL,
  scope JSON NOT NULL DEFAULT ('{}'),
  status VARCHAR(50) NOT NULL DEFAULT 'open',
  created_by CHAR(36),
  created_at DATETIME NOT NULL DEFAULT NOW()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS calls (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  campaign_id CHAR(36),
  type ENUM('A','B') NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  country_id CHAR(36),
  territory_id CHAR(36),
  bureau_level VARCHAR(50),
  bureau_id CHAR(36),
  status ENUM('draft','open','closed','decided','cancelled') NOT NULL DEFAULT 'draft',
  opens_at DATETIME,
  closes_at DATETIME,
  decision_deadline DATETIME,
  confirm_days INT NOT NULL DEFAULT 7,
  study_fee DECIMAL(14,2) NOT NULL DEFAULT 0,
  currency VARCHAR(10),
  require_adhesion_on_confirm TINYINT(1) NOT NULL DEFAULT 1,
  decision_rule ENUM('authority','majority') NOT NULL DEFAULT 'authority',
  multi_post_limit INT NOT NULL DEFAULT 1,
  refund_study_fee TINYINT(1) NOT NULL DEFAULT 0,
  config JSON NOT NULL DEFAULT ('{}'),
  created_by CHAR(36),
  created_at DATETIME NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_call_campaign  FOREIGN KEY (campaign_id)  REFERENCES call_campaigns(id),
  CONSTRAINT fk_call_country   FOREIGN KEY (country_id)   REFERENCES countries(id),
  CONSTRAINT fk_call_territory FOREIGN KEY (territory_id) REFERENCES territories(id),
  CONSTRAINT fk_call_bureau    FOREIGN KEY (bureau_id)    REFERENCES bureaus(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS call_posts (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  call_id CHAR(36) NOT NULL,
  title VARCHAR(255) NOT NULL,
  position_key VARCHAR(100),
  seats INT NOT NULL DEFAULT 1,
  mode ENUM('single','multiple') NOT NULL DEFAULT 'single',
  sort INT NOT NULL DEFAULT 0,
  position_id CHAR(36),
  CONSTRAINT fk_cp_call FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS call_requirements (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  call_id CHAR(36) NOT NULL,
  `key` VARCHAR(100) NOT NULL,
  label VARCHAR(255) NOT NULL,
  kind ENUM('file','text') NOT NULL DEFAULT 'file',
  required TINYINT(1) NOT NULL DEFAULT 1,
  formats JSON NOT NULL DEFAULT ('["pdf","jpg","jpeg","png"]'),
  max_mb INT NOT NULL DEFAULT 5,
  template_url TEXT,
  sort INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_cr_call_key (call_id, `key`),
  CONSTRAINT fk_cr_call FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS call_criteria (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  call_id CHAR(36) NOT NULL,
  type VARCHAR(50) NOT NULL,
  params JSON NOT NULL DEFAULT ('{}'),
  label VARCHAR(255),
  CONSTRAINT fk_cc_call FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS call_steps (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  call_id CHAR(36) NOT NULL,
  `key` VARCHAR(100) NOT NULL,
  label VARCHAR(255) NOT NULL,
  sort INT NOT NULL DEFAULT 0,
  required TINYINT(1) NOT NULL DEFAULT 1,
  due_days INT,
  UNIQUE KEY uq_cs_call_key (call_id, `key`),
  CONSTRAINT fk_cs_call FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS committee_members (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  call_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  role VARCHAR(50) NOT NULL DEFAULT 'member',
  UNIQUE KEY uq_cmt (call_id, user_id),
  CONSTRAINT fk_cmt_call FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE CASCADE,
  CONSTRAINT fk_cmt_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS candidacies (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  call_id CHAR(36) NOT NULL,
  post_id CHAR(36),
  user_id CHAR(36),
  applicant JSON NOT NULL DEFAULT ('{}'),
  contact_email VARCHAR(255),
  contact_phone VARCHAR(50),
  contact_verified_at DATETIME,
  token_hash VARCHAR(255) UNIQUE,
  status ENUM('draft','submitted','awaiting_payment','paid','under_review','accepted','rejected','waitlist','awaiting_confirmation','confirmed','expired','ineligible','withdrawn','closed_post') NOT NULL DEFAULT 'draft',
  payment_id CHAR(36),
  data JSON NOT NULL DEFAULT ('{}'),
  eligibility JSON,
  waitlist_pos INT,
  accepted_at DATETIME,
  confirm_deadline DATETIME,
  confirmed_at DATETIME,
  decision_reason TEXT,
  created_at DATETIME NOT NULL DEFAULT NOW(),
  updated_at DATETIME NOT NULL DEFAULT NOW(),
  submitted_at DATETIME,
  CONSTRAINT fk_cand_call    FOREIGN KEY (call_id)    REFERENCES calls(id),
  CONSTRAINT fk_cand_post    FOREIGN KEY (post_id)    REFERENCES call_posts(id),
  CONSTRAINT fk_cand_user    FOREIGN KEY (user_id)    REFERENCES users(id),
  CONSTRAINT fk_cand_payment FOREIGN KEY (payment_id) REFERENCES payments(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE UNIQUE INDEX candidacies_contact_uq ON candidacies (call_id, contact_email);
CREATE INDEX candidacies_call_ix ON candidacies(call_id, status);

CREATE TABLE IF NOT EXISTS candidacy_documents (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  candidacy_id CHAR(36) NOT NULL,
  requirement_key VARCHAR(100) NOT NULL,
  file_id CHAR(36) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT NOW(),
  UNIQUE KEY uq_cd (candidacy_id, requirement_key),
  CONSTRAINT fk_cd_candidacy FOREIGN KEY (candidacy_id) REFERENCES candidacies(id) ON DELETE CASCADE,
  CONSTRAINT fk_cd_file      FOREIGN KEY (file_id)      REFERENCES files(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS candidacy_steps_done (
  candidacy_id CHAR(36) NOT NULL,
  step_key VARCHAR(100) NOT NULL,
  done_at DATETIME NOT NULL DEFAULT NOW(),
  PRIMARY KEY (candidacy_id, step_key),
  CONSTRAINT fk_csd_candidacy FOREIGN KEY (candidacy_id) REFERENCES candidacies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS candidacy_votes (
  id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  candidacy_id CHAR(36) NOT NULL,
  voter_id CHAR(36) NOT NULL,
  decision ENUM('accept','reject','abstain') NOT NULL,
  score INT,
  comment TEXT,
  created_at DATETIME NOT NULL DEFAULT NOW(),
  UNIQUE KEY uq_cv (candidacy_id, voter_id),
  CONSTRAINT fk_cv_candidacy FOREIGN KEY (candidacy_id) REFERENCES candidacies(id) ON DELETE CASCADE,
  CONSTRAINT fk_cv_voter     FOREIGN KEY (voter_id)     REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET FOREIGN_KEY_CHECKS = 1;
