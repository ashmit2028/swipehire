// The same tables as schema.js, written for MySQL 8 / MariaDB 10.5+.
// Timestamps are stored as ISO text (e.g. 2026-11-28T10:00:00.000Z) exactly like on SQLite,
// so all the queries work unchanged on both databases.
module.exports = `
CREATE TABLE IF NOT EXISTS companies (
  id     INT AUTO_INCREMENT PRIMARY KEY,
  name   VARCHAR(120) NOT NULL UNIQUE,
  type   VARCHAR(10) NOT NULL DEFAULT 'company' CHECK (type IN ('company','campus')),
  about  TEXT,
  color  VARCHAR(10)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  name                VARCHAR(120) NOT NULL,
  email               VARCHAR(190) NOT NULL UNIQUE,
  password_hash       VARCHAR(100) NOT NULL,
  role                VARCHAR(10) NOT NULL CHECK (role IN ('student','recruiter','admin','senior')),
  company_id          INT NULL,
  approved            TINYINT NOT NULL DEFAULT 1,
  email_verified      TINYINT NOT NULL DEFAULT 1,
  password_changed_at VARCHAR(30),
  created_at          VARCHAR(30) NOT NULL,
  FOREIGN KEY (company_id) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS student_profiles (
  user_id             INT PRIMARY KEY,
  roll_no             VARCHAR(20),
  branch              VARCHAR(10),
  batch               INT,
  cgpa                DOUBLE,
  backlogs            INT NOT NULL DEFAULT 0,
  skills              VARCHAR(2000) NOT NULL DEFAULT '[]',
  projects            TEXT,
  resume_text         TEXT,
  bio                 VARCHAR(300),
  interned_at         VARCHAR(500) NOT NULL DEFAULT '[]',
  verification_status VARCHAR(10) NOT NULL DEFAULT 'none' CHECK (verification_status IN ('none','pending','verified','rejected')),
  verification_note   VARCHAR(500),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS jobs (
  id                     INT AUTO_INCREMENT PRIMARY KEY,
  company_id             INT NOT NULL,
  posted_by              INT,
  title                  VARCHAR(120) NOT NULL,
  type                   VARCHAR(12) NOT NULL CHECK (type IN ('job','internship','gig')),
  pay                    VARCHAR(80),
  location               VARCHAR(80),
  description            TEXT,
  skills                 VARCHAR(1000) NOT NULL DEFAULT '[]',
  min_cgpa               DOUBLE NOT NULL DEFAULT 0,
  branches               VARCHAR(200) NOT NULL DEFAULT '[]',
  max_backlogs           INT,
  batches                VARCHAR(100) NOT NULL DEFAULT '[]',
  deadline               VARCHAR(30) NOT NULL,
  status                 VARCHAR(10) NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  shortlist_published_at VARCHAR(30),
  created_at             VARCHAR(30) NOT NULL,
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (posted_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS swipes (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  student_id  INT NOT NULL,
  job_id      INT NOT NULL,
  direction   VARCHAR(6) NOT NULL CHECK (direction IN ('left','up','right','super')),
  swiped_at   VARCHAR(30) NOT NULL,
  UNIQUE KEY uq_swipe (student_id, job_id),
  FOREIGN KEY (student_id) REFERENCES users(id),
  FOREIGN KEY (job_id) REFERENCES jobs(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS applications (
  id                 INT AUTO_INCREMENT PRIMARY KEY,
  student_id         INT NOT NULL,
  job_id             INT NOT NULL,
  cover_letter       TEXT,
  is_super           TINYINT NOT NULL DEFAULT 0,
  status             VARCHAR(12) NOT NULL DEFAULT 'applied'
                     CHECK (status IN ('applied','shortlisted','oa','interview','offer','rejected','withdrawn')),
  recruiter_decision VARCHAR(10),
  applied_at         VARCHAR(30) NOT NULL,
  responded_at       VARCHAR(30),
  oa_date            VARCHAR(30),
  interview_date     VARCHAR(30),
  reminder_sent      TINYINT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_app (student_id, job_id),
  KEY idx_apps_job (job_id),
  FOREIGN KEY (student_id) REFERENCES users(id),
  FOREIGN KEY (job_id) REFERENCES jobs(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS offers (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  app_id        INT NOT NULL UNIQUE,
  amount        DOUBLE NOT NULL,
  unit          VARCHAR(6) NOT NULL CHECK (unit IN ('month','year')),
  joining_bonus DOUBLE DEFAULT 0,
  location      VARCHAR(80),
  start_date    VARCHAR(20),
  ppo           TINYINT NOT NULL DEFAULT 0,
  status        VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
  created_at    VARCHAR(30) NOT NULL,
  FOREIGN KEY (app_id) REFERENCES applications(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS messages (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  thread     VARCHAR(30) NOT NULL,
  sender_id  INT NULL,
  text       TEXT NOT NULL,
  sent_at    VARCHAR(30) NOT NULL,
  KEY idx_msgs_thread (thread),
  FOREIGN KEY (sender_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notifications (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  user_id    INT NOT NULL,
  text       VARCHAR(500) NOT NULL,
  link       VARCHAR(100),
  is_read    TINYINT NOT NULL DEFAULT 0,
  created_at VARCHAR(30) NOT NULL,
  KEY idx_notif_user (user_id),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS referrals (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  student_id  INT NOT NULL,
  senior_id   INT NOT NULL,
  company_id  INT NOT NULL,
  message     TEXT NOT NULL,
  status      VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
  reply       TEXT,
  created_at  VARCHAR(30) NOT NULL,
  FOREIGN KEY (student_id) REFERENCES users(id),
  FOREIGN KEY (senior_id) REFERENCES users(id),
  FOREIGN KEY (company_id) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS experiences (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  company_id  INT NOT NULL,
  author_id   INT NOT NULL,
  role        VARCHAR(80) NOT NULL,
  year        INT NOT NULL,
  rounds      TEXT NOT NULL,
  verdict     VARCHAR(10) NOT NULL CHECK (verdict IN ('selected','rejected','pending')),
  tips        TEXT,
  created_at  VARCHAR(30) NOT NULL,
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (author_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS team_swipes (
  student_id  INT NOT NULL,
  target_id   INT NOT NULL,
  direction   VARCHAR(6) NOT NULL CHECK (direction IN ('left','right')),
  swiped_at   VARCHAR(30) NOT NULL,
  PRIMARY KEY (student_id, target_id),
  FOREIGN KEY (student_id) REFERENCES users(id),
  FOREIGN KEY (target_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS team_matches (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  student_a   INT NOT NULL,
  student_b   INT NOT NULL,
  created_at  VARCHAR(30) NOT NULL,
  FOREIGN KEY (student_a) REFERENCES users(id),
  FOREIGN KEY (student_b) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS settings (
  setting_key VARCHAR(40) PRIMARY KEY,
  value       VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS documents (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  kind        VARCHAR(10) NOT NULL CHECK (kind IN ('resume','marksheet')),
  file_name   VARCHAR(200) NOT NULL,
  mime        VARCHAR(60) NOT NULL,
  size        INT NOT NULL,
  data        LONGTEXT NOT NULL,
  uploaded_at VARCHAR(30) NOT NULL,
  UNIQUE KEY uq_doc (user_id, kind),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tokens (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  kind        VARCHAR(10) NOT NULL CHECK (kind IN ('verify','reset')),
  token_hash  VARCHAR(64) NOT NULL,
  expires_at  VARCHAR(30) NOT NULL,
  used_at     VARCHAR(30),
  KEY idx_tokens_hash (token_hash),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS emails (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  to_email    VARCHAR(190) NOT NULL,
  subject     VARCHAR(300) NOT NULL,
  body        TEXT NOT NULL,
  link        VARCHAR(200),
  status      VARCHAR(10) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','logged','failed')),
  error       VARCHAR(500),
  created_at  VARCHAR(30) NOT NULL,
  sent_at     VARCHAR(30)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS login_attempts (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  email       VARCHAR(190) NOT NULL,
  success     TINYINT NOT NULL,
  at          VARCHAR(30) NOT NULL,
  KEY idx_login_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS audit_log (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  actor_id    INT NULL,
  action      VARCHAR(60) NOT NULL,
  details     VARCHAR(500),
  created_at  VARCHAR(30) NOT NULL,
  FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`;
