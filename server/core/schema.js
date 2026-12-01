// Database schema (matches the ER diagram, Figure 2.7 of the report).
// Plain SQL that works on SQLite and moves to MySQL/PostgreSQL with small type changes.
module.exports = `
CREATE TABLE IF NOT EXISTS companies (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL UNIQUE,
  type        TEXT NOT NULL DEFAULT 'company' CHECK (type IN ('company','campus')),
  about       TEXT,
  color       TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('student','recruiter','admin','senior')),
  company_id    INTEGER REFERENCES companies(id),
  approved      INTEGER NOT NULL DEFAULT 1,
  email_verified INTEGER NOT NULL DEFAULT 1,
  password_changed_at TEXT,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS student_profiles (
  user_id      INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  roll_no      TEXT,
  branch       TEXT,
  batch        INTEGER,
  cgpa         REAL,
  backlogs     INTEGER NOT NULL DEFAULT 0,
  skills       TEXT NOT NULL DEFAULT '[]',
  projects     TEXT,
  resume_text  TEXT,
  bio          TEXT,
  interned_at  TEXT NOT NULL DEFAULT '[]',
  verification_status TEXT NOT NULL DEFAULT 'none' CHECK (verification_status IN ('none','pending','verified','rejected')),
  verification_note   TEXT
);

CREATE TABLE IF NOT EXISTS jobs (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id             INTEGER NOT NULL REFERENCES companies(id),
  posted_by              INTEGER REFERENCES users(id),
  title                  TEXT NOT NULL,
  type                   TEXT NOT NULL CHECK (type IN ('job','internship','gig')),
  pay                    TEXT,
  location               TEXT,
  description            TEXT,
  skills                 TEXT NOT NULL DEFAULT '[]',
  min_cgpa               REAL NOT NULL DEFAULT 0,
  branches               TEXT NOT NULL DEFAULT '[]',
  max_backlogs           INTEGER,
  batches                TEXT NOT NULL DEFAULT '[]',
  deadline               TEXT NOT NULL,
  status                 TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  shortlist_published_at TEXT,
  created_at             TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS swipes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id  INTEGER NOT NULL REFERENCES users(id),
  job_id      INTEGER NOT NULL REFERENCES jobs(id),
  direction   TEXT NOT NULL CHECK (direction IN ('left','up','right','super')),
  swiped_at   TEXT NOT NULL,
  UNIQUE (student_id, job_id)
);

CREATE TABLE IF NOT EXISTS applications (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id         INTEGER NOT NULL REFERENCES users(id),
  job_id             INTEGER NOT NULL REFERENCES jobs(id),
  cover_letter       TEXT,
  is_super           INTEGER NOT NULL DEFAULT 0,
  status             TEXT NOT NULL DEFAULT 'applied'
                     CHECK (status IN ('applied','shortlisted','oa','interview','offer','rejected','withdrawn')),
  recruiter_decision TEXT,
  applied_at         TEXT NOT NULL,
  responded_at       TEXT,
  oa_date            TEXT,
  interview_date     TEXT,
  reminder_sent      INTEGER NOT NULL DEFAULT 0,
  UNIQUE (student_id, job_id)
);

CREATE TABLE IF NOT EXISTS offers (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  app_id        INTEGER NOT NULL UNIQUE REFERENCES applications(id),
  amount        REAL NOT NULL,
  unit          TEXT NOT NULL CHECK (unit IN ('month','year')),
  joining_bonus REAL DEFAULT 0,
  location      TEXT,
  start_date    TEXT,
  ppo           INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  thread     TEXT NOT NULL,
  sender_id  INTEGER REFERENCES users(id),
  text       TEXT NOT NULL,
  sent_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  text       TEXT NOT NULL,
  link       TEXT,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS referrals (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id  INTEGER NOT NULL REFERENCES users(id),
  senior_id   INTEGER NOT NULL REFERENCES users(id),
  company_id  INTEGER NOT NULL REFERENCES companies(id),
  message     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
  reply       TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS experiences (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id  INTEGER NOT NULL REFERENCES companies(id),
  author_id   INTEGER NOT NULL REFERENCES users(id),
  role        TEXT NOT NULL,
  year        INTEGER NOT NULL,
  rounds      TEXT NOT NULL,
  verdict     TEXT NOT NULL CHECK (verdict IN ('selected','rejected','pending')),
  tips        TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS team_swipes (
  student_id  INTEGER NOT NULL REFERENCES users(id),
  target_id   INTEGER NOT NULL REFERENCES users(id),
  direction   TEXT NOT NULL CHECK (direction IN ('left','right')),
  swiped_at   TEXT NOT NULL,
  PRIMARY KEY (student_id, target_id)
);

CREATE TABLE IF NOT EXISTS team_matches (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  student_a   INTEGER NOT NULL REFERENCES users(id),
  student_b   INTEGER NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  setting_key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  kind        TEXT NOT NULL CHECK (kind IN ('resume','marksheet')),
  file_name   TEXT NOT NULL,
  mime        TEXT NOT NULL,
  size        INTEGER NOT NULL,
  data        TEXT NOT NULL,
  uploaded_at TEXT NOT NULL,
  UNIQUE (user_id, kind)
);

CREATE TABLE IF NOT EXISTS tokens (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  kind        TEXT NOT NULL CHECK (kind IN ('verify','reset')),
  token_hash  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  used_at     TEXT
);

CREATE TABLE IF NOT EXISTS emails (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email    TEXT NOT NULL,
  subject     TEXT NOT NULL,
  body        TEXT NOT NULL,
  link        TEXT,
  status      TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','logged','failed')),
  error       TEXT,
  created_at  TEXT NOT NULL,
  sent_at     TEXT
);

CREATE TABLE IF NOT EXISTS login_attempts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  email       TEXT NOT NULL,
  success     INTEGER NOT NULL,
  at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id    INTEGER REFERENCES users(id),
  action      TEXT NOT NULL,
  details     TEXT,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_apps_job ON applications(job_id);
CREATE INDEX IF NOT EXISTS idx_apps_student ON applications(student_id);
CREATE INDEX IF NOT EXISTS idx_msgs_thread ON messages(thread);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_login_email ON login_attempts(email);
CREATE INDEX IF NOT EXISTS idx_tokens_hash ON tokens(token_hash);
`;
