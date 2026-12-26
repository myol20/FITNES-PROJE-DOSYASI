function qs(id) {
  return document.getElementById(id);
}

async function foodApi(path, options = {}) {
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

const SOURCE_LABEL = { manual: "Elle girildi", estimate: "Tahmin" };
const KJ_PER_KCAL = 4.184;
const G_PER_OZ = 28.349523125;

const state = {
  me: null,
  memberId: "",
  canWrite: false,
  cursor: null,
  pendingDelete: null,
  prefs: null,
  day: null,
};

function memberQuery(extra) {
  const params = new URLSearchParams();
  if (state.memberId && state.me && state.memberId !== state.me.id) {
    params.set("memberId", state.memberId);
  }
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (value) params.set(key, value);
    }
  }
  const raw = params.toString();
  return raw ? "?" + raw : "";
}

function localInputValue(iso) {
  const date = iso ? new Date(iso) : new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return (
    date.getFullYear() +
    "-" +
    pad(date.getMonth() + 1) +
    "-" +
    pad(date.getDate()) +
    "T" +
    pad(date.getHours()) +
    ":" +
    pad(date.getMinutes())
  );
}

function formatWhen(iso) {
  return new Date(iso).toLocaleString("tr-TR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function displayEnergy(kcal) {
  const unit = state.prefs && state.prefs.energyUnit === "kj" ? "kj" : "kcal";
  if (unit === "kj") return Math.round(Number(kcal) * KJ_PER_KCAL) + " kJ";
  return Math.round(Number(kcal) * 10) / 10 + " kcal";
}

function displayMass(grams) {
  if (grams == null) return "—";
  if (state.prefs && state.prefs.massUnit === "oz") {
    return Math.round((Number(grams) / G_PER_OZ) * 100) / 100 + " oz";
  }
  return Math.round(Number(grams) * 10) / 10 + " g";
}

function optionalNumber(id) {
  const raw = qs(id).value;
  if (!raw) return undefined;
  return Number(raw);
}

function optionalGoal(id) {
  const raw = qs(id).value;
  if (!raw) return null;
  return Number(raw);
}

function showFormError(message) {
  const el = qs("form-error");
  el.hidden = !message;
  el.textContent = message || "";
}

function showFormSuccess(message) {
  const el = qs("form-success");
  el.hidden = !message;
  el.textContent = message || "";
}

function renderDay(data) {
  state.day = data;
  state.prefs = data.preferences;
  qs("day-loading").hidden = true;
  qs("day-error").hidden = true;
  qs("day-retry").hidden = true;
  qs("reminder-banner").hidden = !data.reminderDue;
  qs("estimate-banner").hidden = !data.estimateWarning;
  qs("estimate-banner").textContent = data.estimateWarning || "";
  qs("incomplete-banner").hidden = !data.incompleteWarning;
  qs("incomplete-banner").textContent = data.incompleteWarning || "";
  const display = data.display || {};
  const totals = data.totals || { entryCount: 0 };
  qs("day-total").textContent =
    (display.energy ?? 0) + " " + (display.energyUnit === "kj" ? "kJ" : "kcal");
  qs("day-meta").textContent =
    totals.entryCount === 0
      ? "Bu günde kayıt yok. Ekran boş toplamla devam eder."
      : totals.entryCount + " kayıt · " + data.date;
  qs("macro-meta").textContent =
    "P " +
    displayMass(totals.proteinG) +
    " · K " +
    displayMass(totals.carbG) +
    " · Y " +
    displayMass(totals.fatG);
  const goal = data.preferences && data.preferences.calorieGoalKcal;
  if (goal) {
    qs("goal-progress").hidden = false;
    const pct = Math.min(100, Math.round((totals.energyKcal / goal) * 100));
    qs("goal-bar").style.width = pct + "%";
    qs("goal-label").textContent = "Hedef " + goal + " kcal · %" + pct;
  } else {
    qs("goal-progress").hidden = true;
  }
  renderEntries(data.entries || []);
}

function renderEntries(items) {
  const list = qs("food-list");
  list.innerHTML = "";
  qs("list-loading").hidden = true;
  qs("list-error").hidden = true;
  if (!items.length) {
    qs("list-empty").hidden = false;
    list.hidden = true;
    return;
  }
  qs("list-empty").hidden = true;
  list.hidden = false;
  for (const item of items) {
    list.appendChild(entryRow(item, true));
  }
}

function entryRow(item, editable) {
  const row = document.createElement("li");
  const text = document.createElement("span");
  const source = SOURCE_LABEL[item.source] || item.source;
  text.textContent =
    item.name +
    " · " +
    item.amount +
    " " +
    item.amountUnit +
    " · " +
    displayEnergy(item.energyKcal) +
    " · " +
    source +
    " · " +
    formatWhen(item.loggedAt);
  row.appendChild(text);
  if (editable && state.canWrite) {
    const actions = document.createElement("span");
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "ghost";
    edit.textContent = "Düzenle";
    edit.addEventListener("click", () => startEdit(item));
    const del = document.createElement("button");
    del.type = "button";
    del.className = "ghost";
    del.textContent = "Sil";
    del.addEventListener("click", () => confirmDelete(item.id));
    actions.appendChild(edit);
    actions.appendChild(del);
    row.appendChild(actions);
  }
  return row;
}

function startEdit(item) {
  qs("edit-id").value = item.id;
  qs("food-name").value = item.name;
  qs("amount").value = String(item.amount);
  qs("amountUnit").value = item.amountUnit;
  qs("energyKcal").value = String(item.energyKcal);
  qs("proteinG").value = item.proteinG == null ? "" : String(item.proteinG);
  qs("carbG").value = item.carbG == null ? "" : String(item.carbG);
  qs("fatG").value = item.fatG == null ? "" : String(item.fatG);
  qs("source").value = item.source;
  qs("loggedAt").value = localInputValue(item.loggedAt);
  qs("form-title").textContent = "Kaydı düzenle";
  qs("cancel-edit").hidden = false;
  qs("food-name").focus();
}

function resetFoodForm() {
  qs("edit-id").value = "";
  qs("food-form").reset();
  qs("loggedAt").value = localInputValue();
  qs("form-title").textContent = "Kayıt ekle";
  qs("cancel-edit").hidden = true;
}

function fillPrefs(prefs) {
  qs("calorieGoalKcal").value =
    prefs.calorieGoalKcal == null ? "" : String(prefs.calorieGoalKcal);
  qs("proteinGoalG").value =
    prefs.proteinGoalG == null ? "" : String(prefs.proteinGoalG);
  qs("carbGoalG").value = prefs.carbGoalG == null ? "" : String(prefs.carbGoalG);
  qs("fatGoalG").value = prefs.fatGoalG == null ? "" : String(prefs.fatGoalG);
  qs("energyUnit").value = prefs.energyUnit;
  qs("massUnit").value = prefs.massUnit;
  qs("timeZone").value = prefs.timeZone;
  qs("reminderEnabled").checked = Boolean(prefs.reminderEnabled);
  qs("reminderHour").value = String(prefs.reminderHour);
}

async function confirmDelete(id) {
  state.pendingDelete = id;
  qs("delete-dialog").showModal();
}

async function loadDay() {
  qs("day-loading").hidden = false;
  qs("list-loading").hidden = false;
  const date = qs("day-date").value;
  const { response, data } = await foodApi(
    "/nutrition/day" + memberQuery(date ? { date } : {}),
  );
  if (!response.ok) {
    qs("day-loading").hidden = true;
    qs("list-loading").hidden = true;
    qs("day-error").hidden = false;
    qs("day-retry").hidden = false;
    qs("day-error").textContent =
      data.error || "Günlük özet yüklenemedi. Tekrar dene.";
    qs("day-total").textContent = "—";
    qs("day-meta").textContent = "Toplam gösterilemedi.";
    return;
  }
  if (!qs("day-date").value) qs("day-date").value = data.date;
  renderDay(data);
}

async function loadHistory(append) {
  const extra = { limit: "20" };
  const from = qs("from").value;
  const to = qs("to").value;
  if (from) extra.from = from;
  if (to) extra.to = to;
  if (append && state.cursor) extra.cursor = state.cursor;
  const { response, data } = await foodApi("/nutrition" + memberQuery(extra));
  if (!response.ok) {
    qs("history-error").hidden = false;
    qs("history-error").textContent =
      data.error || "Geçmiş yüklenemedi. Tekrar dene.";
    return;
  }
  qs("history-error").hidden = true;
  const items = data.items || [];
  const list = qs("history-list");
  if (!append) list.innerHTML = "";
  if (!append && items.length === 0) {
    qs("history-empty").hidden = false;
    list.hidden = true;
    qs("load-more").hidden = true;
    state.cursor = null;
    return;
  }
  qs("history-empty").hidden = true;
  list.hidden = false;
  for (const item of items) {
    list.appendChild(entryRow(item, true));
  }
  state.cursor = data.nextCursor;
  qs("load-more").hidden = !data.nextCursor;
}

async function reloadAll() {
  await Promise.all([loadDay(), loadHistory(false)]);
}

async function boot() {
  const ok = await ensureSession();
  if (!ok) {
    location.href = "/giris";
    return;
  }
  const me = await foodApi("/auth/me");
  if (!me.response.ok) {
    location.href = "/giris";
    return;
  }
  state.me = me.data;
  const members = await foodApi("/nutrition/members");
  const items = members.data.items || [];
  if (state.me.role !== "MEMBER") {
    qs("member-box").hidden = false;
    const select = qs("member-id");
    select.innerHTML = "";
    for (const member of items) {
      const option = document.createElement("option");
      option.value = member.id;
      option.textContent = member.displayName || "Üye";
      select.appendChild(option);
    }
    const requested = new URLSearchParams(location.search).get("memberId");
    const demo = items.find((item) => item.displayName === "Member Demo");
    state.memberId =
      requested && items.some((item) => item.id === requested)
        ? requested
        : demo
          ? demo.id
          : items[0]
            ? items[0].id
            : "";
    if (state.memberId) select.value = state.memberId;
    select.addEventListener("change", () => {
      state.memberId = select.value;
      state.canWrite =
        state.me.role === "ADMIN" || state.memberId === state.me.id;
      qs("write-box").hidden = !state.canWrite;
      qs("quick-box").hidden = !state.canWrite;
      qs("pref-box").hidden = !state.canWrite;
      reloadAll();
    });
  } else {
    state.memberId = state.me.id;
  }
  state.canWrite =
    state.me.role === "ADMIN" ||
    state.me.role === "MEMBER" ||
    state.memberId === state.me.id;
  if (state.me.role === "COACH") state.canWrite = false;
  qs("write-box").hidden = !state.canWrite;
  qs("quick-box").hidden = !state.canWrite;
  qs("pref-box").hidden = !state.canWrite;
  qs("loggedAt").value = localInputValue();
  if (!state.memberId && state.me.role !== "MEMBER") {
    qs("list-empty").hidden = false;
    qs("list-empty").textContent = "Görüntülenecek üye yok.";
    return;
  }
  const prefs = await foodApi("/nutrition/preferences" + memberQuery());
  if (prefs.response.ok) fillPrefs(prefs.data);
  await reloadAll();
}

qs("day-date").addEventListener("change", () => loadDay());

qs("food-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = qs("food-form");
  const button = form.querySelector("button[type=submit]");
  showFormError("");
  showFormSuccess("");
  button.disabled = true;
  const payload = {
    name: qs("food-name").value,
    amount: Number(qs("amount").value),
    amountUnit: qs("amountUnit").value,
    energyKcal: Number(qs("energyKcal").value),
    source: qs("source").value,
  };
  const proteinG = optionalNumber("proteinG");
  const carbG = optionalNumber("carbG");
  const fatG = optionalNumber("fatG");
  if (proteinG !== undefined) payload.proteinG = proteinG;
  if (carbG !== undefined) payload.carbG = carbG;
  if (fatG !== undefined) payload.fatG = fatG;
  if (qs("loggedAt").value) {
    payload.loggedAt = new Date(qs("loggedAt").value).toISOString();
  }
  if (state.me.role === "ADMIN" && state.memberId) {
    payload.memberId = state.memberId;
  }
  const editId = qs("edit-id").value;
  const { response, data } = await foodApi(
    editId ? "/nutrition/" + editId : "/nutrition",
    {
      method: editId ? "PATCH" : "POST",
      body: JSON.stringify(payload),
    },
  );
  button.disabled = false;
  if (!response.ok) {
    showFormError(data.error || "Kayıt yazılamadı. Alanları kontrol et.");
    return;
  }
  showFormSuccess(editId ? "Kayıt güncellendi." : "Kayıt eklendi.");
  resetFoodForm();
  await reloadAll();
});

qs("cancel-edit").addEventListener("click", () => {
  resetFoodForm();
  showFormError("");
});

async function quickAdd(preset) {
  const payload = { preset };
  if (state.me.role === "ADMIN" && state.memberId) payload.memberId = state.memberId;
  const { response, data } = await foodApi("/nutrition/quick", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    showFormError(data.error || "Hızlı ekleme başarısız.");
    return;
  }
  showFormSuccess("Kayıt eklendi.");
  await reloadAll();
}

qs("quick-water").addEventListener("click", () => quickAdd("water"));
qs("quick-snack").addEventListener("click", () => quickAdd("snack"));
qs("quick-meal").addEventListener("click", () => quickAdd("meal"));
qs("day-retry").addEventListener("click", () => reloadAll());
qs("load-more").addEventListener("click", () => loadHistory(true));

qs("history-filters").addEventListener("submit", (event) => {
  event.preventDefault();
  loadHistory(false);
});

qs("pref-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = qs("pref-form").querySelector("button[type=submit]");
  qs("pref-error").hidden = true;
  qs("pref-success").hidden = true;
  button.disabled = true;
  const payload = {
    calorieGoalKcal: optionalGoal("calorieGoalKcal"),
    proteinGoalG: optionalGoal("proteinGoalG"),
    carbGoalG: optionalGoal("carbGoalG"),
    fatGoalG: optionalGoal("fatGoalG"),
    energyUnit: qs("energyUnit").value,
    massUnit: qs("massUnit").value,
    timeZone: qs("timeZone").value,
    reminderEnabled: qs("reminderEnabled").checked,
    reminderHour: Number(qs("reminderHour").value),
  };
  if (state.me.role === "ADMIN" && state.memberId) payload.memberId = state.memberId;
  const { response, data } = await foodApi("/nutrition/preferences", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  button.disabled = false;
  if (!response.ok) {
    qs("pref-error").hidden = false;
    qs("pref-error").textContent =
      data.error || "Hedefler kaydedilemedi. Alanları kontrol et.";
    return;
  }
  qs("pref-success").hidden = false;
  qs("pref-success").textContent = "Hedefler kaydedildi.";
  fillPrefs(data);
  await reloadAll();
});

qs("delete-dialog").addEventListener("close", async () => {
  const dialog = qs("delete-dialog");
  if (dialog.returnValue !== "ok" || !state.pendingDelete) {
    state.pendingDelete = null;
    return;
  }
  const id = state.pendingDelete;
  state.pendingDelete = null;
  const { response, data } = await foodApi("/nutrition/" + id, {
    method: "DELETE",
  });
  if (!response.ok) {
    qs("list-error").hidden = false;
    qs("list-error").textContent = data.error || "Kayıt silinemedi.";
    return;
  }
  await reloadAll();
});

boot();
