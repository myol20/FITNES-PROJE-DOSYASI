function qs(id) {
  return document.getElementById(id);
}

async function workoutApi(path, options = {}) {
  const headers = Object.assign(
    { "Content-Type": "application/json" },
    options.headers || {},
  );
  const token = sessionStorage.getItem("fitnes_access");
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(path, {
    credentials: "include",
    ...options,
    headers,
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

function setOffline() {
  const banner = qs("offline-banner");
  if (!banner) return;
  banner.hidden = navigator.onLine;
}

window.addEventListener("online", setOffline);
window.addEventListener("offline", setOffline);
setOffline();

const MUSCLE_LABELS = {
  chest: "Göğüs",
  back: "Sırt",
  legs: "Bacak",
  shoulders: "Omuz",
  arms: "Kol",
  core: "Karın",
  full: "Tüm vücut",
  cardio: "Kardiyo",
};

const DAY_NAMES = [
  "",
  "Pazartesi",
  "Salı",
  "Çarşamba",
  "Perşembe",
  "Cuma",
  "Cumartesi",
  "Pazar",
];

function showError(id, message) {
  const el = qs(id);
  if (!el) return;
  el.hidden = !message;
  el.textContent = message || "";
}

async function requirePage() {
  const token = sessionStorage.getItem("fitnes_access");
  if (token) return true;
  const refreshed = await workoutApi("/auth/refresh", {
    method: "POST",
    body: "{}",
  });
  if (!refreshed.response.ok) {
    location.href = "/giris";
    return false;
  }
  if (refreshed.data.accessToken) {
    sessionStorage.setItem("fitnes_access", refreshed.data.accessToken);
  }
  return true;
}

async function loadMe() {
  const { response, data } = await workoutApi("/auth/me");
  if (!response.ok) {
    location.href = "/giris";
    return null;
  }
  return data;
}

function memberQuery(memberId) {
  return memberId ? "?memberId=" + encodeURIComponent(memberId) : "";
}

function requestedMemberId() {
  return new URLSearchParams(location.search).get("memberId") || "";
}

async function fillMemberSelect(select, selected) {
  const { response, data } = await workoutApi("/workouts/members");
  if (!response.ok) return;
  select.replaceChildren();
  for (const item of data.items || []) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = item.displayName || "Üye";
    select.appendChild(option);
  }
  const preferred = selected || requestedMemberId();
  if (preferred) {
    select.value = preferred;
    return;
  }
  const demo = [...select.options].find(
    (option) => option.textContent === "Member Demo",
  );
  if (demo) select.value = demo.value;
}

function setProgress(done, total) {
  const bar = qs("progress-bar");
  const label = qs("progress-label");
  if (!bar || !label) return;
  const safeTotal = total > 0 ? total : 0;
  const pct = safeTotal ? Math.min(100, Math.round((done / safeTotal) * 100)) : 0;
  bar.style.width = pct + "%";
  label.textContent =
    safeTotal > 0
      ? done + " / " + safeTotal + " set"
      : done + " set kaydedildi";
}

async function bootToday() {
  if (!(await requirePage())) return;
  const me = await loadMe();
  if (!me) return;
  const memberBox = qs("member-box");
  const select = qs("member-id");
  if (me.role !== "MEMBER" && memberBox && select) {
    memberBox.hidden = false;
    await fillMemberSelect(select);
    select.addEventListener("change", () => loadToday(select.value));
  }
  await loadToday(me.role === "MEMBER" ? "" : select && select.value);
}

async function loadToday(memberId) {
  qs("today-loading").hidden = false;
  qs("today-error").hidden = true;
  qs("today-retry").hidden = true;
  const { response, data } = await workoutApi("/plans/today" + memberQuery(memberId));
  qs("today-loading").hidden = true;
  if (!response.ok) {
    showError("today-error", data.error || "Plan yüklenemedi.");
    qs("today-retry").hidden = false;
    return;
  }
  const dayName = DAY_NAMES[data.dayOfWeek] || "Bugün";
  qs("today-day").textContent = dayName;
  const summary = qs("today-summary");
  if (summary) {
    if (!data.plan) {
      summary.textContent = "Plan henüz yok";
    } else if (!data.items.length) {
      summary.textContent = "Dinlenme günü";
    } else {
      summary.textContent = data.items.length + " hareket";
    }
  }
  const list = qs("today-list");
  list.replaceChildren();
  if (!data.plan) {
    qs("today-empty").hidden = false;
    qs("today-empty").textContent =
      "Henüz plan yok. Antrenörün plan atayınca burada görünür.";
    list.hidden = true;
  } else {
    qs("today-empty").hidden = data.items.length > 0;
    if (!data.items.length) {
      qs("today-empty").textContent =
        "Bugün dinlenme günü. Plandaki diğer günlere bak.";
    }
    list.hidden = data.items.length === 0;
  }
  for (const item of data.items) {
    const li = document.createElement("li");
    li.className = "card today-exercise";
    const name = document.createElement("h2");
    name.textContent = item.exerciseName;
    const meta = document.createElement("p");
    meta.className = "muted";
    meta.textContent = item.targetSets + " × " + item.targetReps;
    li.appendChild(name);
    li.appendChild(meta);
    list.appendChild(li);
  }
  const start = qs("start-session");
  const me = await loadMe();
  start.hidden = !me || me.role === "COACH";
  start.textContent = data.activeSessionId ? "Seansa dön" : "Seansı başlat";
  start.onclick = async () => {
    if (data.activeSessionId) {
      location.href = "/seans/" + data.activeSessionId;
      return;
    }
    start.disabled = true;
    const started = await workoutApi("/sessions", {
      method: "POST",
      body: JSON.stringify(memberId ? { memberId } : {}),
    });
    start.disabled = false;
    if (!started.response.ok) {
      showError("today-error", started.data.error || "Seans başlatılamadı.");
      return;
    }
    location.href = "/seans/" + started.data.id;
  };
}

async function bootPlan() {
  if (!(await requirePage())) return;
  const me = await loadMe();
  if (!me) return;
  const memberBox = qs("member-box");
  const select = qs("member-id");
  if (me.role !== "MEMBER" && memberBox && select) {
    memberBox.hidden = false;
    await fillMemberSelect(select);
    select.addEventListener("change", () => loadWeek(select.value));
  }
  qs("plan-retry").addEventListener("click", () =>
    loadWeek(me.role === "MEMBER" ? "" : select && select.value),
  );
  await loadWeek(me.role === "MEMBER" ? "" : select && select.value);
}

async function loadWeek(memberId) {
  qs("plan-loading").hidden = false;
  qs("plan-error").hidden = true;
  const { response, data } = await workoutApi("/plans" + memberQuery(memberId));
  qs("plan-loading").hidden = true;
  if (!response.ok) {
    showError("plan-error", data.error || "Plan yüklenemedi.");
    qs("plan-retry").hidden = false;
    return;
  }
  qs("plan-retry").hidden = true;
  const plan = (data.items || [])[0];
  const root = qs("week-list");
  root.replaceChildren();
  if (!plan) {
    qs("plan-empty").hidden = false;
    return;
  }
  qs("plan-empty").hidden = true;
  qs("plan-title").textContent = plan.title;
  for (let day = 1; day <= 7; day += 1) {
    const section = document.createElement("section");
    section.className = "card";
    const heading = document.createElement("h2");
    heading.textContent = DAY_NAMES[day];
    section.appendChild(heading);
    const items = plan.items.filter((item) => item.dayOfWeek === day);
    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "Dinlenme";
      section.appendChild(empty);
    } else {
      const ul = document.createElement("ul");
      ul.className = "session-list";
      for (const item of items) {
        const li = document.createElement("li");
        li.textContent =
          item.exerciseName + " · " + item.targetSets + " × " + item.targetReps;
        ul.appendChild(li);
      }
      section.appendChild(ul);
    }
    root.appendChild(section);
  }
}

async function bootSession() {
  if (!(await requirePage())) return;
  const id = location.pathname.split("/").pop();
  qs("session-retry").addEventListener("click", () => loadSession(id));
  await loadSession(id);
}

async function loadSession(id) {
  qs("session-loading").hidden = false;
  const { response, data } = await workoutApi("/sessions/" + id);
  qs("session-loading").hidden = true;
  if (!response.ok) {
    showError("session-error", data.error || "Seans yüklenemedi.");
    qs("session-retry").hidden = false;
    return;
  }
  qs("session-error").hidden = true;
  qs("session-retry").hidden = true;
  setProgress(data.completedSets, data.plannedSets);
  const today = await workoutApi(
    "/plans/today" + memberQuery(data.memberId),
  );
  const catalog = await workoutApi("/exercises?limit=50");
  const exercises = catalog.data.items || [];
  const planned = today.data.items || [];
  const root = qs("exercise-list");
  root.replaceChildren();
  const source = planned.length
    ? planned
    : exercises.slice(0, 8).map((item) => ({
        exerciseId: item.id,
        exerciseName: item.name,
        targetSets: 3,
        targetReps: 8,
      }));
  if (!source.length) {
    qs("session-empty").hidden = false;
    return;
  }
  qs("session-empty").hidden = true;
  for (const item of source) {
    const card = document.createElement("section");
    card.className = "card";
    const title = document.createElement("h2");
    title.textContent = item.exerciseName;
    card.appendChild(title);
    for (let setIndex = 1; setIndex <= item.targetSets; setIndex += 1) {
      const saved = (data.sets || []).find(
        (row) =>
          row.exerciseName === item.exerciseName && row.setIndex === setIndex,
      );
      const form = document.createElement("form");
      form.className = "stack";
      const label = document.createElement("p");
      label.className = "muted";
      label.textContent = "Set " + setIndex;
      const weight = document.createElement("input");
      weight.type = "number";
      weight.min = "0";
      weight.max = "500";
      weight.step = "0.5";
      weight.required = true;
      weight.setAttribute("aria-label", item.exerciseName + " set " + setIndex + " kg");
      if (saved) weight.value = String(saved.weightKg);
      const reps = document.createElement("input");
      reps.type = "number";
      reps.min = "0";
      reps.max = "200";
      reps.required = true;
      reps.setAttribute("aria-label", item.exerciseName + " set " + setIndex + " tekrar");
      if (saved) reps.value = String(saved.reps);
      const button = document.createElement("button");
      button.className = "primary";
      button.type = "submit";
      button.textContent = saved ? "Seti güncelle" : "Seti kaydet";
      form.appendChild(label);
      form.appendChild(weight);
      form.appendChild(reps);
      form.appendChild(button);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        button.disabled = true;
        const exerciseId =
          item.exerciseId ||
          (exercises.find((row) => row.name === item.exerciseName) || {}).id;
        const savedSet = await workoutApi("/sessions/" + id + "/sets", {
          method: "POST",
          body: JSON.stringify({
            exerciseId,
            setIndex,
            weightKg: Number(weight.value),
            reps: Number(reps.value),
          }),
        });
        button.disabled = false;
        if (!savedSet.response.ok) {
          showError("session-error", savedSet.data.error || "Set kaydedilemedi.");
          return;
        }
        await loadSession(id);
      });
      card.appendChild(form);
    }
    root.appendChild(card);
  }
  const finish = qs("finish-session");
  finish.hidden = Boolean(data.finishedAt);
  finish.onclick = async () => {
    finish.disabled = true;
    const done = await workoutApi("/sessions/" + id + "/finish", {
      method: "POST",
      body: "{}",
    });
    finish.disabled = false;
    if (!done.response.ok) {
      showError("session-error", done.data.error || "Seans bitirilemedi.");
      return;
    }
    location.href = "/gecmis";
  };
}

async function bootHistory() {
  if (!(await requirePage())) return;
  const me = await loadMe();
  if (!me) return;
  const memberBox = qs("member-box");
  const select = qs("member-id");
  if (me.role !== "MEMBER" && memberBox && select) {
    memberBox.hidden = false;
    await fillMemberSelect(select);
    select.addEventListener("change", () => loadHistory(select.value));
  }
  qs("history-retry").addEventListener("click", () =>
    loadHistory(me.role === "MEMBER" ? "" : select && select.value),
  );
  qs("load-more").addEventListener("click", () =>
    loadHistory(me.role === "MEMBER" ? "" : select && select.value, true),
  );
  await loadHistory(me.role === "MEMBER" ? "" : select && select.value);
}

let historyCursor = null;

async function loadHistory(memberId, more) {
  if (!more) historyCursor = null;
  qs("history-loading").hidden = false;
  const summary = await workoutApi("/sessions/summary" + memberQuery(memberId));
  const query =
    "/sessions?limit=20" +
    (memberId ? "&memberId=" + encodeURIComponent(memberId) : "") +
    (historyCursor ? "&cursor=" + encodeURIComponent(historyCursor) : "");
  const listed = await workoutApi(query);
  qs("history-loading").hidden = true;
  if (!summary.response.ok || !listed.response.ok) {
    showError(
      "history-error",
      listed.data.error || summary.data.error || "Geçmiş yüklenemedi.",
    );
    qs("history-retry").hidden = false;
    return;
  }
  qs("history-error").hidden = true;
  qs("history-retry").hidden = true;
  qs("session-count").textContent = String(summary.data.sessionCount || 0);
  const records = qs("record-list");
  records.replaceChildren();
  if (!(summary.data.records || []).length) {
    qs("record-empty").hidden = false;
  } else {
    qs("record-empty").hidden = true;
    for (const row of summary.data.records) {
      const li = document.createElement("li");
      li.textContent =
        row.exerciseName +
        " · " +
        row.maxWeightKg +
        " kg · " +
        row.maxReps +
        " tekrar";
      records.appendChild(li);
    }
  }
  const list = qs("history-list");
  if (!more) list.replaceChildren();
  const items = listed.data.items || [];
  if (!more && !items.length) {
    qs("history-empty").hidden = false;
    list.hidden = true;
  } else {
    qs("history-empty").hidden = true;
    list.hidden = false;
    for (const item of items) {
      const li = document.createElement("li");
      const link = document.createElement("a");
      link.href = "/seans/" + item.id;
      link.textContent =
        new Date(item.startedAt).toLocaleString("tr-TR") +
        (item.finishedAt ? " · bitti" : " · sürüyor");
      li.appendChild(link);
      list.appendChild(li);
    }
  }
  historyCursor = listed.data.nextCursor;
  qs("load-more").hidden = !historyCursor;
}

function renderCoachMember(item, training) {
  const li = document.createElement("li");
  li.className = "card coach-member";
  const title = document.createElement("h3");
  title.textContent = item.displayName || "Üye";
  const meta = document.createElement("p");
  meta.className = "muted";
  meta.textContent = training ? "Seans sürüyor" : "Planı aç";
  const actions = document.createElement("p");
  actions.className = "coach-member-actions";
  const plan = document.createElement("a");
  plan.href = "/antrenor/uye/" + item.id;
  plan.textContent = "Plan";
  actions.appendChild(plan);
  if (item.activeSessionId) {
    const session = document.createElement("a");
    session.href = "/seans/" + item.activeSessionId;
    session.textContent = "Seansı aç";
    actions.appendChild(session);
  }
  li.appendChild(title);
  li.appendChild(meta);
  li.appendChild(actions);
  return li;
}

async function loadCoachHome() {
  const { response, data } = await workoutApi("/workouts/members");
  const list = qs("member-list");
  const trainingList = qs("training-list");
  list.replaceChildren();
  trainingList.replaceChildren();
  if (!response.ok) {
    showError("coach-error", data.error || "Üyeler yüklenemedi.");
    return;
  }
  qs("coach-error").hidden = true;
  const items = data.items || [];
  const training = items.filter((item) => item.activeSessionId);
  qs("training-empty").hidden = training.length > 0;
  trainingList.hidden = training.length === 0;
  for (const item of training) {
    trainingList.appendChild(renderCoachMember(item, true));
  }
  if (!items.length) {
    qs("coach-empty").hidden = false;
    list.hidden = true;
    return;
  }
  qs("coach-empty").hidden = true;
  list.hidden = false;
  for (const item of items) {
    list.appendChild(renderCoachMember(item, Boolean(item.activeSessionId)));
  }
}

async function bootCoach() {
  if (!(await requirePage())) return;
  const me = await loadMe();
  if (!me || (me.role !== "COACH" && me.role !== "ADMIN")) {
    location.href = "/bugun";
    return;
  }
  const hello = qs("coach-hello");
  if (hello) {
    hello.textContent = (me.displayName || "Antrenör") + " olarak giriş yaptın.";
  }
  const form = qs("create-member");
  if (form) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = form.querySelector("button[type=submit]");
      if (button) button.disabled = true;
      qs("create-error").hidden = true;
      qs("create-success").hidden = true;
      const payload = {
        email: qs("new-member-email").value,
        password: qs("new-member-password").value,
      };
      const name = qs("new-member-name").value.trim();
      if (name) payload.displayName = name;
      const created = await workoutApi("/workouts/members", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (button) button.disabled = false;
      if (!created.response.ok) {
        showError("create-error", created.data.error || "Üye eklenemedi.");
        return;
      }
      form.reset();
      qs("create-success").hidden = false;
      qs("create-success").textContent =
        (created.data.displayName || "Üye") + " eklendi. Geçici parola ile giriş yapabilir.";
      await loadCoachHome();
    });
  }
  await loadCoachHome();
}

async function bootCoachMember() {
  if (!(await requirePage())) return;
  const memberId = location.pathname.split("/").pop();
  const suffix = memberId ? "?memberId=" + encodeURIComponent(memberId) : "";
  const measureLink = qs("link-olcum");
  const foodLink = qs("link-beslenme");
  const insightLink = qs("link-analiz");
  const historyLink = qs("link-gecmis");
  if (measureLink) measureLink.href = "/olcumler" + suffix;
  if (foodLink) foodLink.href = "/beslenme" + suffix;
  if (insightLink) insightLink.href = "/analiz" + suffix;
  if (historyLink) historyLink.href = "/gecmis" + suffix;
  const catalog = await workoutApi("/exercises?limit=50");
  const plans = await workoutApi("/plans?memberId=" + encodeURIComponent(memberId));
  const select = qs("exercise-id");
  select.replaceChildren();
  for (const item of catalog.data.items || []) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = item.name;
    select.appendChild(option);
  }
  const plan = (plans.data.items || [])[0];
  const items = plan ? plan.items.slice() : [];
  qs("plan-id").value = plan ? plan.id : "";
  qs("title").value = plan ? plan.title : "Yeni plan";
  function renderItems() {
    const list = qs("item-list");
    list.replaceChildren();
    items.forEach((item, index) => {
      const li = document.createElement("li");
      li.textContent =
        (DAY_NAMES[item.dayOfWeek] || item.dayOfWeek) +
        " · " +
        item.exerciseName +
        " · " +
        item.targetSets +
        " × " +
        item.targetReps;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ghost";
      remove.textContent = "Kaldır";
      remove.addEventListener("click", () => {
        items.splice(index, 1);
        renderItems();
      });
      li.appendChild(remove);
      list.appendChild(li);
    });
  }
  renderItems();
  qs("add-item").addEventListener("click", () => {
    const exerciseId = select.value;
    const exercise = (catalog.data.items || []).find((row) => row.id === exerciseId);
    if (!exercise) return;
    items.push({
      dayOfWeek: Number(qs("dayOfWeek").value),
      exerciseId,
      exerciseName: exercise.name,
      targetSets: Number(qs("targetSets").value),
      targetReps: Number(qs("targetReps").value),
      sortOrder: items.length + 1,
    });
    renderItems();
  });
  qs("plan-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!items.length) {
      showError("form-error", "En az bir hareket ekle.");
      return;
    }
    const payloadItems = items.map((item, index) => ({
      dayOfWeek: item.dayOfWeek,
      exerciseId: item.exerciseId,
      targetSets: item.targetSets,
      targetReps: item.targetReps,
      sortOrder: index + 1,
    }));
    const planId = qs("plan-id").value;
    const saved = planId
      ? await workoutApi("/plans/" + planId, {
          method: "PATCH",
          body: JSON.stringify({ title: qs("title").value, items: payloadItems }),
        })
      : await workoutApi("/plans", {
          method: "POST",
          body: JSON.stringify({
            memberId,
            title: qs("title").value,
            items: payloadItems,
          }),
        });
    if (!saved.response.ok) {
      showError("form-error", saved.data.error || "Plan kaydedilemedi.");
      return;
    }
    qs("form-success").hidden = false;
    qs("form-success").textContent = "Plan kaydedildi. Üye bir sonraki açılışta görür.";
    qs("plan-id").value = saved.data.id;
  });
}

async function bootCatalog() {
  if (!(await requirePage())) return;
  const me = await loadMe();
  if (!me || me.role !== "ADMIN") {
    location.href = "/profil";
    return;
  }
  async function load() {
    const { response, data } = await workoutApi("/exercises?limit=50");
    const list = qs("catalog-list");
    list.replaceChildren();
    if (!response.ok) {
      showError("catalog-error", data.error || "Katalog yüklenemedi.");
      return;
    }
    if (!(data.items || []).length) {
      qs("catalog-empty").hidden = false;
      return;
    }
    qs("catalog-empty").hidden = true;
    for (const item of data.items) {
      const li = document.createElement("li");
      const label = document.createElement("span");
      label.textContent =
        item.name + " · " + (MUSCLE_LABELS[item.muscleGroup] || item.muscleGroup);
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "ghost";
      edit.textContent = "Düzenle";
      edit.addEventListener("click", () => {
        qs("exercise-id").value = item.id;
        qs("name").value = item.name;
        qs("muscleGroup").value = item.muscleGroup;
        qs("equipment").value = item.equipment;
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ghost";
      remove.textContent = "Sil";
      remove.addEventListener("click", async () => {
        await workoutApi("/exercises/" + item.id, { method: "DELETE" });
        load();
      });
      li.appendChild(label);
      li.appendChild(edit);
      li.appendChild(remove);
      list.appendChild(li);
    }
  }
  qs("catalog-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const id = qs("exercise-id").value;
    const body = {
      name: qs("name").value,
      muscleGroup: qs("muscleGroup").value,
      equipment: qs("equipment").value,
    };
    const saved = id
      ? await workoutApi("/exercises/" + id, {
          method: "PATCH",
          body: JSON.stringify(body),
        })
      : await workoutApi("/exercises", {
          method: "POST",
          body: JSON.stringify(body),
        });
    if (!saved.response.ok) {
      showError("form-error", saved.data.error || "Hareket kaydedilemedi.");
      return;
    }
    qs("exercise-id").value = "";
    qs("catalog-form").reset();
    qs("form-error").hidden = true;
    load();
  });
  await load();
}

const page = document.body.dataset.page;
if (page === "today") bootToday();
if (page === "plan") bootPlan();
if (page === "session") bootSession();
if (page === "history") bootHistory();
if (page === "coach") bootCoach();
if (page === "coach-member") bootCoachMember();
if (page === "catalog") bootCatalog();

const todayRetry = qs("today-retry");
if (todayRetry) {
  todayRetry.addEventListener("click", () => loadToday(""));
}
