# Study Planner (Calendário de Estudos) — Docker + Node.js + SQLite

Aplicação web **local** para planejar e executar um cronograma de estudos com foco em **constância**:
- ✅ **Calendário mensal** com meta diária e “dia verde” quando bate a meta
- ⏱️ **Contador (Start/Stop)** para registrar tempo de estudo
- 🍅 **Pomodoro (25/5)** com registro automático do foco
- ☑️ **Checklist por dia** (tarefas com done/não done)
- 📝 **Anotações por dia** com **autosave**
- 📚 **Cadastro de curso** e **geração automática de cronograma**
- 💾 Persistência em **SQLite** (arquivo) via volume Docker

> Projeto ideal para rodar em servidor/VM local (Linux) e acessar via navegador na rede interna.

---

## 1) Demonstração rápida (o essencial)

1. Suba com Docker:
   ```bash
   docker compose up -d --build
   ```

2. Acesse:
   - **Calendário:** `http://localhost:3000`
   - **Cursos:** `http://localhost:3000/courses.html`
   - **Config (capacidade diária):** `http://localhost:3000/settings.html`

3. Cadastre um curso em **Cursos** (nome + horas + data de início).  
4. No calendário, selecione o dia e use **Start/Stop** ou **Pomodoro**.  
5. Ao atingir a meta planejada do dia, o dia fica **verde**.

---

## 2) Requisitos

- Docker Engine + Docker Compose (plugin)
- Navegador (Chrome/Edge/Firefox)

Opcional (para inspecionar banco):
- `sqlite3` no host

---

## 3) Arquitetura (alto nível)

**Componentes:**
- **Frontend (static):** `public/` (HTML/CSS/JS)
- **Backend (API):** Node.js + Express (`src/server.js`)
- **Banco:** SQLite (`data/app.db`)
- **Scheduler:** lógica de geração de cronograma (`src/scheduler.js`)

**Fluxo principal:**
1. Você cadastra um curso (nome + horas + data de início).
2. O backend gera o cronograma (minutos planejados por dia) respeitando sua capacidade diária.
3. Você registra tempo (timer/pomodoro) e marca tarefas.
4. O calendário consolida “planejado vs realizado” e pinta o dia de verde quando bate a meta.

---

## 4) Estrutura do projeto

```
study-planner/
  docker-compose.yml
  Dockerfile
  package.json

  data/
    app.db               # SQLite persistente (criado e mantido pelo volume)
    app.db-wal           # pode aparecer (WAL)
    app.db-shm           # pode aparecer (WAL)

  src/
    server.js            # API + static server
    db.js                # inicialização/seed do DB
    scheduler.js         # geração de cronograma

  public/
    index.html           # calendário + painel do dia
    app.js               # lógica do frontend (calendário, timer, pomodoro, tasks, notes)
    courses.html         # cadastro do curso
    courses.js
    settings.html        # capacidade diária
    settings.js
    styles.css
```

---

## 5) Persistência (banco de dados)

O sistema **guarda tudo no SQLite** em `./data/app.db` (host) montado como `/data/app.db` no container.

No `docker-compose.yml`:
```yaml
volumes:
  - ./data:/data
```

Isso garante que os dados permanecem mesmo que o container seja removido e criado novamente.

---

## 6) Regra de geração automática de cronograma

Quando você cadastra um curso, você informa apenas:

- **Horas do curso (conteúdo)** = `X` horas

O sistema planeja automaticamente:
- **Conteúdo:** `X`
- **Revisão + anotações:** `2X`
- **Laboratório:** `0,5X`

Total planejado: **`3,5X`** horas (convertido para minutos).

### Respeito à “capacidade diária”
A capacidade diária vem de `availability` (configurável em `settings.html`).  
A geração preenche dia a dia até consumir todo o total planejado, sem ultrapassar a capacidade.

---

## 7) Funcionalidades (detalhamento)

### 7.1) Calendário (index)
- Mostra cada dia com:
  - **Planejado** (📌)
  - **Registrado** (✅)
  - **Checklist** (☑️)
- Dia fica **verde** quando:
  - `logged_minutes >= planned_minutes` **e** `planned_minutes > 0`
- Mostra **Streak (🔥)**: quantos dias seguidos (a partir de hoje, indo para trás) bateram meta.

### 7.2) Timer (Start/Stop)
- Botão **Start** inicia contagem no topo
- Botão **Stop** registra os minutos no dia selecionado
- Pode associar o registro a um **curso** (dropdown)

### 7.3) Pomodoro
- **Start 25**: registra automaticamente 25 min no final do ciclo
- **Break 5**: pausa (não registra foco)
- **Parar**: interrompe

### 7.4) Checklist do dia
- Criar tarefas com título e (opcional) minutos planejados
- Marcar done/não done
- Botão “Próxima ação” destaca a primeira tarefa pendente

### 7.5) Anotações por dia
- Campo de texto com **autosave**
- Salva no backend a cada pausa de digitação

### 7.6) Config (capacidade diária)
- Ajusta `minutos disponíveis` por dia da semana (Dom..Sáb)
- A geração de cronograma depende disso

---

## 8) Endpoints da API

Base URL: `http://localhost:3000/api`

### 8.1) Mês (resumo)
**GET** `/month?year=YYYY&month=MM`

Resposta (exemplo):
```json
{
  "start": "2026-03-01",
  "endExclusive": "2026-04-01",
  "days": [
    {"date":"2026-03-02","planned_minutes":150,"logged_minutes":50,"tasks_total":1,"tasks_done":0}
  ]
}
```

### 8.2) Dia (detalhe)
**GET** `/day?date=YYYY-MM-DD`

Retorna tarefas, notas, planejamento, logs e streak:
```json
{
  "date":"2026-03-02",
  "tasks":[...],
  "note":"...",
  "schedule":[...],
  "loggedByCourse":[...],
  "dailyPlanned":150,
  "dailyLogged":50,
  "streak":2
}
```

### 8.3) Cursos
- **GET** `/courses`
- **POST** `/courses`

Payload do POST:
```json
{
  "name": "LPIC-1 (Semana 1)",
  "contentHours": 5,
  "startDate": "2026-03-02"
}
```

### 8.4) Capacidade diária
- **GET** `/availability`
- **POST** `/availability`

Payload:
```json
{ "weekday": 1, "capacityMinutes": 150 }
```

### 8.5) Tarefas
- **POST** `/tasks`
- **PATCH** `/tasks/:id`

Criar:
```json
{ "date":"2026-03-02","title":"Revisar comandos básicos","plannedMinutes":30,"courseId":null }
```

Marcar done:
```json
{ "done": true }
```

### 8.6) Notas
- **POST** `/notes`
```json
{ "date":"2026-03-02","content":"Minhas anotações..." }
```

### 8.7) Registro de tempo
- **POST** `/time-log`
```json
{
  "date":"2026-03-02",
  "courseId": 1,
  "minutes": 25,
  "kind": "pomodoro",
  "startedAt": "2026-03-02T23:00:00.000Z",
  "endedAt": "2026-03-02T23:25:00.000Z"
}
```

---

## 9) Modelo de dados (SQLite)

Tabela | Finalidade
---|---
`courses` | Cursos cadastrados (nome e horas de conteúdo)
`availability` | Capacidade diária por dia da semana (0=Dom..6=Sáb)
`schedule` | Planejamento por dia e curso (minutos planejados)
`tasks` | Checklist por dia (done + minutos planejados)
`notes` | Nota por dia (texto)
`time_logs` | Registros de tempo (focus/pomodoro)

---

## 10) Operação (comandos úteis)

### 10.1) Subir / parar
```bash
docker compose up -d --build
docker compose ps
docker compose logs -f
docker compose down
```

### 10.2) Ver o banco no host
```bash
ls -l data/app.db
sqlite3 data/app.db ".tables"
```

### 10.3) Consultas úteis
Listar cursos:
```bash
sqlite3 data/app.db "select id, name, content_hours, created_at from courses order by created_at desc;"
```

Planejamento do mês (exemplo):
```bash
sqlite3 data/app.db "select date, sum(planned_minutes) as planned from schedule where date like '2026-03-%' group by date order by date;"
```

Tempo registrado por dia:
```bash
sqlite3 data/app.db "select date, sum(minutes) as logged from time_logs group by date order by date desc limit 30;"
```

### 10.4) Backup
Backup seguro:
```bash
sqlite3 data/app.db ".backup 'data/app_backup.db'"
```

---

## 11) Segurança (recomendação mínima)

Este projeto é para uso interno/local. Se for publicar:
- Coloque atrás de reverse proxy (Nginx/Traefik)
- Adicione autenticação (login)
- Restrinja acesso por rede/VPN
- Faça backup do `data/app.db` com rotina

---

## 12) Troubleshooting

### 12.1) “Terminal fica preso nos logs”
Suba em segundo plano:
```bash
docker compose up -d
```
Ou pressione **d** (detach) na tela do compose.

### 12.2) Arquivos `*:Zone.Identifier`
Sobras do Windows (pode apagar):
```bash
find . -name '*:Zone.Identifier' -type f -print -delete
```

### 12.3) Porta 3000 ocupada
Edite `docker-compose.yml` e troque:
```yaml
ports:
  - "3000:3000"
```
para:
```yaml
ports:
  - "3001:3000"
```

Acesse em `http://localhost:3001`.

### 12.4) Permissão no diretório `data/`
Se o container não conseguir gravar:
```bash
sudo chown -R $USER:$USER data
chmod -R u+rwX data
```

---

## 13) IDE (VS Code) — recomendação

1. **File → Open Folder…** → abra a pasta do projeto.
2. Terminal integrado:
   ```bash
   docker compose up -d --build
   ```

Extensões úteis:
- Docker
- SQLite Viewer

---

## 14) Roadmap (melhorias futuras)

- Timer persistente (continuar após refresh)
- Gráficos simples (meta semanal por curso)
- Dividir automaticamente tarefas por tipo (Conteúdo / Revisão / Lab)
- Exportação CSV/JSON de logs
- Autenticação (login) para acesso remoto
- API para importar cursos em lote

---

## Licença
Uso interno/educacional.
