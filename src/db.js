const Database = require("better-sqlite3");

function initDb(dbPath) {
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      content_hours REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS availability (
      weekday INTEGER PRIMARY KEY,      -- 0=Dom ... 6=Sáb
      capacity_minutes INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schedule (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      date TEXT NOT NULL,               -- YYYY-MM-DD
      planned_minutes INTEGER NOT NULL,
      FOREIGN KEY(course_id) REFERENCES courses(id) ON DELETE CASCADE,
      UNIQUE(course_id, date)
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      course_id INTEGER,
      title TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      planned_minutes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(course_id) REFERENCES courses(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS notes (
      date TEXT PRIMARY KEY,
      content TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS time_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      course_id INTEGER,
      minutes INTEGER NOT NULL,
      kind TEXT NOT NULL,               -- focus | pomodoro
      started_at TEXT,
      ended_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(course_id) REFERENCES courses(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_date ON tasks(date);
    CREATE INDEX IF NOT EXISTS idx_schedule_date ON schedule(date);
    CREATE INDEX IF NOT EXISTS idx_time_logs_date ON time_logs(date);
  `);

  // Seed padrão de disponibilidade (ajustável na tela /settings)
  const count = db.prepare("SELECT COUNT(*) AS c FROM availability").get().c;
  if (count === 0) {
    const ins = db.prepare("INSERT INTO availability (weekday, capacity_minutes) VALUES (?, ?)");
    // Padrão: seg-sex 2h30 (150), sáb 4h (240), dom 1h (60)
    ins.run(0, 60);
    ins.run(1, 150);
    ins.run(2, 150);
    ins.run(3, 150);
    ins.run(4, 150);
    ins.run(5, 150);
    ins.run(6, 240);
  }

  return db;
}

module.exports = { initDb };
