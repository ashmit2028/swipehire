// Opens the database and gives the services one small, uniform interface:
//   await db.get(sql, params)   -> first row or undefined
//   await db.all(sql, params)   -> array of rows
//   await db.run(sql, params)   -> { id, changes }
//   await db.tx(async (db) => { ... })  -> runs the function inside a transaction
//
// SQLite (default): a single file, swipehire.db, no setup needed.
// MySQL / MariaDB: set DATABASE_URL=mysql://user:password@host:3306/swipehire
const path = require('path');
const fs = require('fs');
const schemaSqlite = require('./core/schema');
const schemaMysql = require('./core/schema.mysql');
const { seed } = require('./core/seed');

const clean = (params) => (Array.isArray(params) ? params : [params])
  .map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));

// ---------- SQLite (better-sqlite3) ----------
function wrapSqlite(raw) {
  let depth = 0;
  const db = {
    kind: 'sqlite',
    serial: true, // one connection: dispatch.js runs requests one at a time
    get: async (sql, p = []) => raw.prepare(sql).get(...clean(p)),
    all: async (sql, p = []) => raw.prepare(sql).all(...clean(p)),
    run: async (sql, p = []) => {
      const r = raw.prepare(sql).run(...clean(p));
      return { id: Number(r.lastInsertRowid), changes: r.changes };
    },
    exec: async (sql) => raw.exec(sql),
    async tx(fn) {
      if (depth > 0) return fn(db);
      depth += 1;
      raw.exec('BEGIN');
      try {
        const result = await fn(db);
        raw.exec('COMMIT');
        return result;
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      } finally {
        depth -= 1;
      }
    },
    close: async () => raw.close(),
  };
  return db;
}

async function openSqlite(file) {
  const Database = require('better-sqlite3');
  const raw = new Database(file);
  if (file !== ':memory:') raw.pragma('journal_mode = WAL');
  raw.pragma('foreign_keys = ON');
  const db = wrapSqlite(raw);
  await db.exec(schemaSqlite);
  await migrateSqlite(raw);
  return db;
}

// Add columns that older databases (from the first version) don't have yet.
async function migrateSqlite(raw) {
  const cols = (table) => raw.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  const add = (table, col, def) => { if (!cols(table).includes(col)) raw.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`); };
  add('users', 'email_verified', 'INTEGER NOT NULL DEFAULT 1');
  add('users', 'password_changed_at', 'TEXT');
  add('student_profiles', 'verification_status', "TEXT NOT NULL DEFAULT 'verified'");
  add('student_profiles', 'verification_note', 'TEXT');
  add('applications', 'reminder_sent', 'INTEGER NOT NULL DEFAULT 0');
  if (cols('settings').includes('key')) raw.exec('DROP TABLE settings; CREATE TABLE settings (setting_key TEXT PRIMARY KEY, value TEXT NOT NULL);');
}

// ---------- MySQL / MariaDB (mysql2) ----------
function wrapMysql(q, pool) {
  const db = {
    kind: 'mysql',
    serial: false,
    get: async (sql, p = []) => (await q.query(sql, clean(p)))[0][0],
    all: async (sql, p = []) => (await q.query(sql, clean(p)))[0],
    run: async (sql, p = []) => {
      const [r] = await q.query(sql, clean(p));
      return { id: r.insertId, changes: r.affectedRows };
    },
    exec: async (sql) => {
      for (const stmt of sql.split(';').map((s) => s.trim()).filter(Boolean)) await q.query(stmt);
    },
    async tx(fn) {
      if (!pool) return fn(db); // already inside a transaction
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const result = await fn(wrapMysql(conn, null));
        await conn.commit();
        return result;
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    },
    close: async () => pool && pool.end(),
  };
  return db;
}

async function openMysql(config) {
  const mysql = require('mysql2/promise');
  const pool = mysql.createPool({ ...config, connectionLimit: 10, decimalNumbers: true, supportBigNumbers: true, bigNumberStrings: false });
  const db = wrapMysql(pool, pool);
  try {
    await db.exec(schemaMysql);
    return db;
  } catch (err) {
    await db.close();
    throw err;
  }
}

async function openDb(file = process.env.DB_PATH || path.join(__dirname, '..', 'swipehire.db'), {
  withSeed = true, url = process.env.DATABASE_URL, mysql,
} = {}) {
  const config = mysql || (url && /^mysql:\/\//.test(url) ? { uri: url } : null);
  const db = config ? await openMysql(config) : await openSqlite(file);
  if (withSeed) await seed(db);
  return db;
}

function rdsConfig(env) {
  if (!env.RDS_HOSTNAME || !env.RDS_USERNAME || !env.RDS_PASSWORD || !env.RDS_CA_FILE) {
    throw new Error('Cloud mode requires RDS_HOSTNAME, RDS_USERNAME, RDS_PASSWORD and RDS_CA_FILE.');
  }
  return {
    host: env.RDS_HOSTNAME,
    port: Number(env.RDS_PORT || 3306),
    database: env.RDS_DB_NAME || 'swipehire',
    user: env.RDS_USERNAME,
    password: env.RDS_PASSWORD,
    ssl: { ca: fs.readFileSync(env.RDS_CA_FILE), rejectUnauthorized: true, verifyIdentity: true },
  };
}

module.exports = { openDb, rdsConfig };
