const DOW = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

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

const elGrid = document.getElementById("grid");
const elStatus = document.getElementById("status");

function hoursFromMin(min) { return (min/60).toFixed(1); }

async function render() {
  const data = await apiGet("/api/availability");
  elGrid.innerHTML = "";

  for (const row of data.rows) {
    const wrap = document.createElement("div");
    wrap.className = "task";
    wrap.innerHTML = `
      <div style="flex:1;">
        <div><b>${DOW[row.weekday]}</b></div>
        <small>${row.capacity_minutes} min (${hoursFromMin(row.capacity_minutes)}h)</small>
      </div>
      <div style="width: 140px;">
        <input type="number" min="0" max="1440" value="${row.capacity_minutes}" />
        <button class="btn primary" style="margin-top:8px; width:100%;">Salvar</button>
      </div>
    `;
    const inp = wrap.querySelector("input");
    const btn = wrap.querySelector("button");

    btn.addEventListener("click", async () => {
      try {
        elStatus.textContent = "Salvando...";
        await apiPost("/api/availability", { weekday: row.weekday, capacityMinutes: Number(inp.value) });
        elStatus.textContent = "Salvo ✅";
        await render();
      } catch (e) {
        elStatus.textContent = String(e.message || e);
      }
    });

    elGrid.appendChild(wrap);
  }
}

render();
