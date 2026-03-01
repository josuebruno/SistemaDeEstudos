const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const elCalendar = document.getElementById("calendar");
const elMonthTitle = document.getElementById("monthTitle");
const elPrevMonth = document.getElementById("prevMonth");
const elNextMonth = document.getElementById("nextMonth");
const elGoToday = document.getElementById("goToday");

const elSelectedDateTitle = document.getElementById("selectedDateTitle");
const elSelectedSummary = document.getElementById("selectedSummary");

const elTasks = document.getElementById("tasks");
const elNewTaskTitle = document.getElementById("newTaskTitle");
const elNewTaskMinutes = document.getElementById("newTaskMinutes");
const elAddTaskBtn = document.getElementById("addTaskBtn");

const elNotes = document.getElementById("notes");
const elNotesStatus = document.getElementById("notesStatus");

const elTodayLabel = document.getElementById("todayLabel");
const elGoalLabel = document.getElementById("goalLabel");
const elDoneLabel = document.getElementById("doneLabel");
const elStreakLabel = document.getElementById("streakLabel");

const elDayProgress = document.getElementById("dayProgress");
const elDayProgressLabel = document.getElementById("dayProgressLabel");

const elTimerLabel = document.getElementById("timerLabel");
const elStartBtn = document.getElementById("startBtn");
const elStopBtn = document.getElementById("stopBtn");
const elTimerCourse = document.getElementById("timerCourse");

const elPomodoroLabel = document.getElementById("pomodoroLabel");
const elPomodoroStart = document.getElementById("pomodoroStart");
const elPomodoroBreak = document.getElementById("pomodoroBreak");
const elPomodoroStop = document.getElementById("pomodoroStop");

const elNextActionBtn = document.getElementById("nextActionBtn");

let state = {
  viewYear: null,
  viewMonth: null, // 1..12
  selectedDate: null,
  monthMap: new Map(), // date -> {planned_minutes, logged_minutes, tasks_total, tasks_done}
  courses: []
};

function pad2(n) { return String(n).padStart(2, "0"); }
function ymd(date) {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  return `${y}-${m}-${d}`;
}
function hours(mins) { return (mins / 60).toFixed(1); }

function monthName(year, month1) {
  const dt = new Date(year, month1 - 1, 1);
  return dt.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

async function apiGet(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error((await r.json()).error || "Erro API");
  return r.json();
}
async function apiPost(url, body) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Erro API");
  return j;
}
async function apiPatch(url, body) {
  const r = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Erro API");
  return j;
}

// ===== Calendar render =====
function buildCalendarSkeleton() {
  elCalendar.innerHTML = "";
  for (const d of DOW) {
    const div = document.createElement("div");
    div.className = "dow";
    div.textContent = d;
    elCalendar.appendChild(div);
  }
}

function renderCalendar() {
  buildCalendarSkeleton();

  const year = state.viewYear;
  const month = state.viewMonth;

  elMonthTitle.textContent = monthName(year, month);

  const first = new Date(year, month - 1, 1);
  const last = new Date(year, month, 0);
  const startDow = first.getDay(); // 0..6
  const daysInMonth = last.getDate();

  const todayStr = ymd(new Date());

  // fillers antes do dia 1
  for (let i = 0; i < startDow; i++) {
    const filler = document.createElement("div");
    filler.className = "day";
    filler.style.opacity = "0.25";
    filler.style.pointerEvents = "none";
    elCalendar.appendChild(filler);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${pad2(month)}-${pad2(day)}`;
    const info = state.monthMap.get(dateStr) || { planned_minutes: 0, logged_minutes: 0, tasks_total: 0, tasks_done: 0 };

    const div = document.createElement("div");
    div.className = "day";
    if (dateStr === todayStr) div.classList.add("today");

    const planned = info.planned_minutes || 0;
    const logged = info.logged_minutes || 0;

    if (planned > 0 && logged >= planned) div.classList.add("done");

    div.innerHTML = `
      <div class="num">${day}</div>
      <div class="meta">
        <div class="pill">📌 ${hours(planned)}h</div>
        <div class="pill">✅ ${hours(logged)}h</div>
        <div class="pill">☑️ ${info.tasks_done || 0}/${info.tasks_total || 0}</div>
      </div>
    `;

    div.addEventListener("click", () => selectDate(dateStr));
    elCalendar.appendChild(div);
  }
}

async function loadMonth(year, month) {
  const data = await apiGet(`/api/month?year=${year}&month=${month}`);
  state.monthMap = new Map();
  for (const d of data.days) state.monthMap.set(d.date, d);
}

async function refreshMonth() {
  await loadMonth(state.viewYear, state.viewMonth);
  renderCalendar();
  if (state.selectedDate) await loadDay(state.selectedDate);
  updateTopToday();
}

// ===== Courses dropdown =====
async function loadCourses() {
  const data = await apiGet("/api/courses");
  state.courses = data.courses;

  elTimerCourse.innerHTML = "";
  const opt0 = document.createElement("option");
  opt0.value = "";
  opt0.textContent = "Sem curso (livre)";
  elTimerCourse.appendChild(opt0);

  for (const c of state.courses) {
    const opt = document.createElement("option");
    opt.value = String(c.id);
    opt.textContent = c.name;
    elTimerCourse.appendChild(opt);
  }
}

// ===== Day panel =====
let notesSaveTimer = null;

async function selectDate(dateStr) {
  state.selectedDate = dateStr;
  await loadDay(dateStr);
}

function setDayHeader(dateStr, dailyPlanned, dailyLogged, streak) {
  elSelectedDateTitle.textContent = `Dia: ${dateStr}`;
  const plannedH = hours(dailyPlanned);
  const loggedH = hours(dailyLogged);

  const pct = dailyPlanned > 0 ? Math.min(100, Math.round((dailyLogged / dailyPlanned) * 100)) : 0;
  elDayProgress.style.width = `${pct}%`;
  elDayProgressLabel.textContent = dailyPlanned > 0
    ? `Progresso do dia: ${loggedH}h / ${plannedH}h (${pct}%)`
    : `Sem meta planejada para este dia (você pode adicionar tarefas).`;

  elStreakLabel.textContent = String(streak || 0);

  elSelectedSummary.textContent = dailyPlanned > 0
    ? `Meta do dia: ${plannedH}h. Feito: ${loggedH}h. Ao bater a meta, o dia fica verde no calendário.`
    : `Dica: planeje pelo menos 30–60 min (ou gere pelo cadastro de curso) para criar tração.`;
}

function renderTasks(tasks) {
  elTasks.innerHTML = "";

  if (!tasks.length) {
    const p = document.createElement("div");
    p.className = "helper";
    p.textContent = "Sem tarefas ainda. Adicione uma tarefa acima (ou gere pelo curso).";
    elTasks.appendChild(p);
    return;
  }

  for (const t of tasks) {
    const div = document.createElement("div");
    div.className = "task" + (t.done ? " done" : "");
    div.innerHTML = `
      <input type="checkbox" ${t.done ? "checked" : ""} style="margin-top:2px; width:18px; height:18px;">
      <div style="flex:1;">
        <div><b>${escapeHtml(t.title)}</b></div>
        <small>${t.planned_minutes ? `Planejado: ${hours(t.planned_minutes)}h` : "Sem minutos planejados"}</small>
      </div>
    `;
    const chk = div.querySelector("input");
    chk.addEventListener("change", async () => {
      await apiPatch(`/api/tasks/${t.id}`, { done: chk.checked });
      await refreshMonth();
    });
    elTasks.appendChild(div);
  }
}

function escapeHtml(s) {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

async function loadDay(dateStr) {
  const data = await apiGet(`/api/day?date=${dateStr}`);
  setDayHeader(dateStr, data.dailyPlanned, data.dailyLogged, data.streak);

  renderTasks(data.tasks);

  elNotes.value = data.note || "";
  elNotesStatus.textContent = "Autosave...";
}

// Notes autosave
elNotes.addEventListener("input", () => {
  if (!state.selectedDate) return;
  elNotesStatus.textContent = "Digitando...";
  if (notesSaveTimer) clearTimeout(notesSaveTimer);
  notesSaveTimer = setTimeout(async () => {
    await apiPost("/api/notes", { date: state.selectedDate, content: elNotes.value });
    elNotesStatus.textContent = "Salvo ✅";
  }, 600);
});

// Add task
elAddTaskBtn.addEventListener("click", async () => {
  if (!state.selectedDate) return alert("Selecione um dia no calendário.");
  const title = elNewTaskTitle.value.trim();
  const plannedMinutes = Number(elNewTaskMinutes.value || 0);
  if (!title) return;

  await apiPost("/api/tasks", { date: state.selectedDate, title, plannedMinutes: Number.isFinite(plannedMinutes) ? plannedMinutes : 0, courseId: null });
  elNewTaskTitle.value = "";
  elNewTaskMinutes.value = "";
  await refreshMonth();
});

// Next action (reduz atrito e inicia fácil)
elNextActionBtn.addEventListener("click", () => {
  const firstUnchecked = Array.from(elTasks.querySelectorAll(".task")).find(t => !t.classList.contains("done"));
  if (firstUnchecked) {
    firstUnchecked.scrollIntoView({ behavior: "smooth", block: "center" });
    firstUnchecked.style.outline = "2px solid rgba(245,158,11,0.6)";
    setTimeout(() => firstUnchecked.style.outline = "", 1200);
  } else {
    alert("Sem tarefas pendentes neste dia.");
  }
});

// ===== Timer (Start/Stop) =====
let timerInterval = null;
let timerStart = null;

function setTimerLabel(ms) {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  elTimerLabel.textContent = `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

function startFocusTimer() {
  if (!state.selectedDate) {
    state.selectedDate = ymd(new Date());
  }
  if (timerInterval) return;

  timerStart = Date.now();
  elStartBtn.disabled = true;
  elStopBtn.disabled = false;

  timerInterval = setInterval(() => {
    setTimerLabel(Date.now() - timerStart);
  }, 250);
}

async function stopFocusTimer(kind = "focus") {
  if (!timerInterval) return;
  clearInterval(timerInterval);
  timerInterval = null;

  const elapsedMs = Date.now() - timerStart;
  timerStart = null;

  elStartBtn.disabled = false;
  elStopBtn.disabled = true;
  setTimerLabel(0);

  const minutes = Math.round(elapsedMs / 60000);
  if (minutes <= 0) return;

  const courseId = elTimerCourse.value ? Number(elTimerCourse.value) : null;

  await apiPost("/api/time-log", {
    date: state.selectedDate,
    courseId,
    minutes,
    kind,
    startedAt: new Date(Date.now() - elapsedMs).toISOString(),
    endedAt: new Date().toISOString()
  });

  await refreshMonth();
}

elStartBtn.addEventListener("click", startFocusTimer);
elStopBtn.addEventListener("click", () => stopFocusTimer("focus"));

// ===== Pomodoro =====
let pomoInterval = null;
let pomoEndsAt = null;
let pomoMode = null; // "focus" | "break"

function setPomodoroLabelFromRemaining(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  elPomodoroLabel.textContent = `${pad2(m)}:${pad2(s)}`;
}

function startPomodoro(minutes, mode) {
  if (!state.selectedDate) state.selectedDate = ymd(new Date());
  stopPomodoroInternal();

  pomoMode = mode;
  pomoEndsAt = Date.now() + minutes * 60000;

  pomoInterval = setInterval(async () => {
    const rem = pomoEndsAt - Date.now();
    setPomodoroLabelFromRemaining(rem);

    if (rem <= 0) {
      stopPomodoroInternal();
      if (mode === "focus") {
        const courseId = elTimerCourse.value ? Number(elTimerCourse.value) : null;
        await apiPost("/api/time-log", {
          date: state.selectedDate,
          courseId,
          minutes,
          kind: "pomodoro",
          startedAt: new Date(Date.now() - minutes * 60000).toISOString(),
          endedAt: new Date().toISOString()
        });
        await refreshMonth();
        alert("Pomodoro concluído ✅ Faça 5 min de pausa.");
      } else {
        alert("Pausa concluída ✅ Volte para o foco.");
      }
    }
  }, 250);

  setPomodoroLabelFromRemaining(minutes * 60000);
}

function stopPomodoroInternal() {
  if (pomoInterval) clearInterval(pomoInterval);
  pomoInterval = null;
  pomoEndsAt = null;
  pomoMode = null;
}

elPomodoroStart.addEventListener("click", () => startPomodoro(25, "focus"));
elPomodoroBreak.addEventListener("click", () => startPomodoro(5, "break"));
elPomodoroStop.addEventListener("click", () => {
  stopPomodoroInternal();
  elPomodoroLabel.textContent = "25:00";
});

// ===== Top today stats =====
function updateTopToday() {
  const today = new Date();
  const todayStr = ymd(today);
  elTodayLabel.textContent = todayStr;

  const info = state.monthMap.get(todayStr) || { planned_minutes: 0, logged_minutes: 0 };
  elGoalLabel.textContent = `${hours(info.planned_minutes || 0)}h`;
  elDoneLabel.textContent = `${hours(info.logged_minutes || 0)}h`;
}

// ===== Month navigation =====
elPrevMonth.addEventListener("click", async () => {
  let y = state.viewYear, m = state.viewMonth;
  m -= 1;
  if (m <= 0) { m = 12; y -= 1; }
  state.viewYear = y; state.viewMonth = m;
  await refreshMonth();
});

elNextMonth.addEventListener("click", async () => {
  let y = state.viewYear, m = state.viewMonth;
  m += 1;
  if (m >= 13) { m = 1; y += 1; }
  state.viewYear = y; state.viewMonth = m;
  await refreshMonth();
});

elGoToday.addEventListener("click", async () => {
  const t = new Date();
  state.viewYear = t.getFullYear();
  state.viewMonth = t.getMonth() + 1;
  await refreshMonth();
  await selectDate(ymd(t));
});

// ===== Boot =====
(async function boot() {
  const t = new Date();
  state.viewYear = t.getFullYear();
  state.viewMonth = t.getMonth() + 1;

  await loadCourses();
  await refreshMonth();
  await selectDate(ymd(new Date()));
  setTimerLabel(0);
  updateTopToday();
})();
