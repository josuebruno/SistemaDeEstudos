const express = require("express");
const path = require("path");

const { initDb } = require("./db");
const { generateScheduleForCourse } = require("./scheduler");

const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, "..", "data", "app.db");

const db = initDb(DB_PATH);
const app = express();

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "..", "public")));

// Helpers
function pad2(n) { return String(n).padStart(2, "0"); }
function ymdFromParts(y, m, d) { return `${y}-${pad2(m)}-${pad2(d)}`; }

function parseYearMonth(qYear, qMonth) {
  const year = Number(qYear);
  const month = Number(qMonth);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    throw new Error("Parâmetros year/month inválidos.");
  }
  return { year, month };
}

// ===== API =====

// Month summary
app.get("/api/month", (req, res) => {
  try {
    const { year, month } = parseYearMonth(req.query.year, req.query.month);
    const start = ymdFromParts(year, month, 1);
    const nextMonth = month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 };
    const endExclusive = ymdFromParts(nextMonth.y, nextMonth.m, 1);

    const scheduleByDay = db.prepare(`
      SELECT date, SUM(planned_minutes) AS planned_minutes
      FROM schedule
      WHERE date >= ? AND date < ?
      GROUP BY date
    `).all(start, endExclusive);

    const loggedByDay = db.prepare(`
      SELECT date, SUM(minutes) AS logged_minutes
      FROM time_logs
      WHERE date >= ? AND date < ?
      GROUP BY date
    `).all(start, endExclusive);

    const tasksByDay = db.prepare(`
      SELECT date,
        COUNT(*) AS tasks_total,
        SUM(CASE WHEN done=1 THEN 1 ELSE 0 END) AS tasks_done
      FROM tasks
      WHERE date >= ? AND date < ?
      GROUP BY date
    `).all(start, endExclusive);

    const map = new Map();
    for (const r of scheduleByDay) map.set(r.date, { date: r.date, planned_minutes: r.planned_minutes || 0, logged_minutes: 0, tasks_total: 0, tasks_done: 0 });
    for (const r of loggedByDay) {
      const o = map.get(r.date) || { date: r.date, planned_minutes: 0, logged_minutes: 0, tasks_total: 0, tasks_done: 0 };
      o.logged_minutes = r.logged_minutes || 0;
      map.set(r.date, o);
    }
    for (const r of tasksByDay) {
      const o = map.get(r.date) || { date: r.date, planned_minutes: 0, logged_minutes: 0, tasks_total: 0, tasks_done: 0 };
      o.tasks_total = r.tasks_total || 0;
      o.tasks_done = r.tasks_done || 0;
      map.set(r.date, o);
    }

    res.json({ start, endExclusive, days: Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date)) });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

// Day detail
app.get("/api/day", (req, res) => {
  const date = String(req.query.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: "date inválida (YYYY-MM-DD)" });

  const tasks = db.prepare(`
    SELECT id, title, done, planned_minutes, course_id
    FROM tasks
    WHERE date = ?
    ORDER BY done ASC, id ASC
  `).all(date);

  const noteRow = db.prepare(`SELECT content FROM notes WHERE date=?`).get(date);
  const note = noteRow ? noteRow.content : "";

  const schedule = db.prepare(`
    SELECT s.course_id, c.name, s.planned_minutes
    FROM schedule s
    JOIN courses c ON c.id = s.course_id
    WHERE s.date = ?
    ORDER BY c.name
  `).all(date);

  const loggedByCourse = db.prepare(`
    SELECT course_id, COALESCE(SUM(minutes), 0) AS logged_minutes
    FROM time_logs
    WHERE date = ?
    GROUP BY course_id
  `).all(date);

  const dailyPlanned = db.prepare(`SELECT COALESCE(SUM(planned_minutes), 0) AS m FROM schedule WHERE date=?`).get(date).m;
  const dailyLogged = db.prepare(`SELECT COALESCE(SUM(minutes), 0) AS m FROM time_logs WHERE date=?`).get(date).m;

  // Streak: dias consecutivos (até hoje) batendo meta (logged >= planned, planned > 0)
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, "0");
  const dd = String(today.getDate()).padStart(2, "0");
  const todayStr = `${yyyy}-${mm}-${dd}`;

  const streak = computeStreak(db, todayStr);

  res.json({ date, tasks, note, schedule, loggedByCourse, dailyPlanned, dailyLogged, streak });
});

function computeStreak(db, todayStr) {
  function subDays(dateStr, days) {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() - days);
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(dt.getUTCDate()).padStart(2, "0");
    return `${yy}-${mm}-${dd}`;
  }

  let streak = 0;
  for (let i = 0; i < 365; i++) {
    const day = subDays(todayStr, i);
    const planned = db.prepare(`SELECT COALESCE(SUM(planned_minutes), 0) AS m FROM schedule WHERE date=?`).get(day).m;
    const logged = db.prepare(`SELECT COALESCE(SUM(minutes), 0) AS m FROM time_logs WHERE date=?`).get(day).m;

    if (planned > 0 && logged >= planned) streak++;
    else break;
  }
  return streak;
}

// Courses
app.get("/api/courses", (req, res) => {
  const courses = db.prepare(`SELECT id, name, content_hours, created_at FROM courses ORDER BY created_at DESC`).all();
  res.json({ courses });
});

app.post("/api/courses", (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const contentHours = Number(req.body.contentHours);
    const startDate = String(req.body.startDate || "").trim();

    if (!name) return res.status(400).json({ error: "Nome do curso é obrigatório." });
    if (!Number.isFinite(contentHours) || contentHours <= 0) return res.status(400).json({ error: "Horas do curso inválidas." });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return res.status(400).json({ error: "startDate inválida (YYYY-MM-DD)." });

    const ins = db.prepare(`INSERT INTO courses (name, content_hours) VALUES (?, ?)`);
    const info = ins.run(name, contentHours);
    const courseId = info.lastInsertRowid;

    const planned = generateScheduleForCourse({ db, courseId, startDate });
    res.json({ ok: true, courseId, planned });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

// Availability
app.get("/api/availability", (req, res) => {
  const rows = db.prepare(`SELECT weekday, capacity_minutes FROM availability ORDER BY weekday`).all();
  res.json({ rows });
});

app.post("/api/availability", (req, res) => {
  const weekday = Number(req.body.weekday);
  const minutes = Number(req.body.capacityMinutes);
  if (!Number.isFinite(weekday) || weekday < 0 || weekday > 6) return res.status(400).json({ error: "weekday inválido (0..6)" });
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 24 * 60) return res.status(400).json({ error: "capacityMinutes inválido" });

  db.prepare(`
    INSERT INTO availability (weekday, capacity_minutes)
    VALUES (?, ?)
    ON CONFLICT(weekday) DO UPDATE SET capacity_minutes = excluded.capacity_minutes
  `).run(weekday, minutes);

  res.json({ ok: true });
});

// Tasks
app.post("/api/tasks", (req, res) => {
  const date = String(req.body.date || "");
  const title = String(req.body.title || "").trim();
  const courseId = req.body.courseId === null || req.body.courseId === undefined ? null : Number(req.body.courseId);
  const plannedMinutes = Number(req.body.plannedMinutes || 0);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: "date inválida" });
  if (!title) return res.status(400).json({ error: "title obrigatório" });
  if (!Number.isFinite(plannedMinutes) || plannedMinutes < 0) return res.status(400).json({ error: "plannedMinutes inválido" });

  const ins = db.prepare(`INSERT INTO tasks (date, course_id, title, planned_minutes, done) VALUES (?, ?, ?, ?, 0)`);
  const info = ins.run(date, Number.isFinite(courseId) ? courseId : null, title, Math.round(plannedMinutes));
  res.json({ ok: true, id: info.lastInsertRowid });
});

app.patch("/api/tasks/:id", (req, res) => {
  const id = Number(req.params.id);
  const done = req.body.done ? 1 : 0;
  if (!Number.isFinite(id)) return res.status(400).json({ error: "id inválido" });

  db.prepare(`UPDATE tasks SET done=? WHERE id=?`).run(done, id);
  res.json({ ok: true });
});

// Notes
app.post("/api/notes", (req, res) => {
  const date = String(req.body.date || "");
  const content = String(req.body.content || "");

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: "date inválida" });

  db.prepare(`
    INSERT INTO notes (date, content, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(date) DO UPDATE SET content=excluded.content, updated_at=datetime('now')
  `).run(date, content);

  res.json({ ok: true });
});

// Time log (Start/Stop e Pomodoro)
app.post("/api/time-log", (req, res) => {
  const date = String(req.body.date || "");
  const courseId = req.body.courseId === null || req.body.courseId === undefined ? null : Number(req.body.courseId);
  const minutes = Math.round(Number(req.body.minutes || 0));
  const kind = String(req.body.kind || "focus");
  const startedAt = req.body.startedAt ? String(req.body.startedAt) : null;
  const endedAt = req.body.endedAt ? String(req.body.endedAt) : null;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: "date inválida" });
  if (!Number.isFinite(minutes) || minutes <= 0) return res.status(400).json({ error: "minutes inválido" });
  if (!["focus", "pomodoro"].includes(kind)) return res.status(400).json({ error: "kind inválido" });

  db.prepare(`
    INSERT INTO time_logs (date, course_id, minutes, kind, started_at, ended_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(date, Number.isFinite(courseId) ? courseId : null, minutes, kind, startedAt, endedAt);

  // Se existir tarefa do curso no dia e já bateu o planejado, marca done
  if (Number.isFinite(courseId)) {
    const title = db.prepare(`SELECT name FROM courses WHERE id=?`).get(courseId)?.name;
    if (title) {
      const taskTitle = `Estudar: ${title}`;
      const task = db.prepare(`SELECT id, planned_minutes, done FROM tasks WHERE date=? AND course_id=? AND title=?`).get(date, courseId, taskTitle);
      if (task && task.done === 0) {
        const logged = db.prepare(`SELECT COALESCE(SUM(minutes),0) AS m FROM time_logs WHERE date=? AND course_id=?`).get(date, courseId).m;
        if (logged >= task.planned_minutes && task.planned_minutes > 0) {
          db.prepare(`UPDATE tasks SET done=1 WHERE id=?`).run(task.id);
        }
      }
    }
  }

  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Study Planner rodando em http://localhost:${PORT}`);
  console.log(`DB: ${DB_PATH}`);
});
