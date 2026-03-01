async function apiGet(url) {
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Erro API");
  return j;
}
async function apiPost(url, body) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Erro API");
  return j;
}

function pad2(n) { return String(n).padStart(2, "0"); }
function todayYmd() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;
}
function hours(mins) { return (mins/60).toFixed(1); }

const elName = document.getElementById("name");
const elHours = document.getElementById("hours");
const elStartDate = document.getElementById("startDate");
const elCreateBtn = document.getElementById("createBtn");
const elStatus = document.getElementById("status");
const elList = document.getElementById("list");

elStartDate.value = todayYmd();

async function refreshList() {
  const data = await apiGet("/api/courses");
  if (!data.courses.length) {
    elList.textContent = "Nenhum curso cadastrado ainda.";
    return;
  }
  elList.innerHTML = data.courses.map(c => `
    <div class="task">
      <div style="flex:1;">
        <div><b>${escapeHtml(c.name)}</b></div>
        <small>Horas do curso: ${c.content_hours}h | Planejado: ${hours(c.content_hours * 60 * 3.5)}h</small>
      </div>
    </div>
  `).join("");
}

function escapeHtml(s) {
  return s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
}

elCreateBtn.addEventListener("click", async () => {
  try {
    elStatus.textContent = "Gerando cronograma...";
    const name = elName.value.trim();
    const contentHours = Number(elHours.value);
    const startDate = elStartDate.value;

    await apiPost("/api/courses", { name, contentHours, startDate });
    elStatus.textContent = "Curso criado e cronograma gerado ✅ Volte ao calendário.";
    await refreshList();
  } catch (e) {
    elStatus.textContent = String(e.message || e);
  }
});

refreshList();
