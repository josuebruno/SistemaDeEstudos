function weekdayFromDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCDay(); // 0..6
}

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

// total planejado = conteúdo + (2x revisão/anotações) + (0.5x lab) = 3.5x
function computePlannedMinutes(contentHours) {
  const content = Math.round(contentHours * 60);
  const review = content * 2;
  const lab = Math.round(content * 0.5);
  return { content, review, lab, total: content + review + lab };
}

function generateScheduleForCourse({ db, courseId, startDate }) {
  const course = db.prepare("SELECT * FROM courses WHERE id=?").get(courseId);
  if (!course) throw new Error("Curso não encontrado.");

  const availRows = db.prepare("SELECT weekday, capacity_minutes FROM availability").all();
  const capacityByWeekday = new Map(availRows.map(r => [r.weekday, r.capacity_minutes]));

  const planned = computePlannedMinutes(course.content_hours);
  let remaining = planned.total;

  const plannedSumForDate = db.prepare(`
    SELECT COALESCE(SUM(planned_minutes), 0) AS s
    FROM schedule
    WHERE date = ?
  `);

  const upsertSchedule = db.prepare(`
    INSERT INTO schedule (course_id, date, planned_minutes)
    VALUES (?, ?, ?)
    ON CONFLICT(course_id, date) DO UPDATE SET planned_minutes = planned_minutes + excluded.planned_minutes
  `);

  const findTask = db.prepare(`
    SELECT id, planned_minutes FROM tasks
    WHERE date = ? AND course_id = ? AND title = ?
  `);

  const insertTask = db.prepare(`
    INSERT INTO tasks (date, course_id, title, planned_minutes, done)
    VALUES (?, ?, ?, ?, 0)
  `);

  const updateTaskPlanned = db.prepare(`
    UPDATE tasks SET planned_minutes = ? WHERE id = ?
  `);

  let day = startDate;
  let safety = 0;

  while (remaining > 0) {
    safety++;
    if (safety > 4000) throw new Error("Loop de agendamento excedeu limite de segurança.");

    const wd = weekdayFromDate(day);
    const cap = capacityByWeekday.get(wd) ?? 0;

    const used = plannedSumForDate.get(day).s;
    const free = Math.max(0, cap - used);

    if (free > 0) {
      const allocate = Math.min(free, remaining);
      upsertSchedule.run(courseId, day, allocate);

      // Gera/atualiza uma tarefa diária do curso
      const title = `Estudar: ${course.name}`;
      const existing = findTask.get(day, courseId, title);
      if (!existing) {
        insertTask.run(day, courseId, title, allocate);
      } else {
        updateTaskPlanned.run(existing.planned_minutes + allocate, existing.id);
      }

      remaining -= allocate;
    }

    day = addDays(day, 1);
  }

  return { planned };
}

module.exports = { generateScheduleForCourse, computePlannedMinutes };
