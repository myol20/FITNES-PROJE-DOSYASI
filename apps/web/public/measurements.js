function qs(id) {
  return document.getElementById(id);
}

async function measureApi(path, options = {}) {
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

function drawChart(points, metric) {
  const svg = qs("chart");
  svg.replaceChildren();
  if (!points.length) {
    svg.hidden = true;
    qs("chart-empty").hidden = false;
    return;
  }
  qs("chart-empty").hidden = true;
  svg.hidden = false;
  const values = points.map((point) => Number(point.value));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const coords = points.map((point, index) => {
    const x = points.length === 1 ? 160 : 16 + (index * 288) / (points.length - 1);
    const y = 140 - ((Number(point.value) - min) / span) * 112;
    return { x, y, point };
  });
  const ns = "http://www.w3.org/2000/svg";
  if (coords.length > 1) {
    const line = document.createElementNS(ns, "polyline");
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", "currentColor");
    line.setAttribute("stroke-width", "3");
    line.setAttribute(
      "points",
      coords.map((item) => item.x + "," + item.y).join(" "),
    );
    svg.appendChild(line);
  }
  for (const item of coords) {
    const dot = document.createElementNS(ns, "circle");
    dot.setAttribute("cx", String(item.x));
    dot.setAttribute("cy", String(item.y));
    dot.setAttribute("r", "4");
    svg.appendChild(dot);
  }
  svg.setAttribute(
    "aria-label",
    (metric === "waist" ? "Bel" : "Kilo") +
      " grafiği, " +
      points.length +
      " nokta",
  );
}

const state = {
  me: null,
  memberId: "",
  cursor: null,
  canWrite: false,
  pendingDelete: null,
};

function queryString(extra) {
  const params = new URLSearchParams();
  if (state.memberId && state.me && state.memberId !== state.me.id) {
    params.set("memberId", state.memberId);
  }
  const from = qs("from").value;
  const to = qs("to").value;
  const waist = qs("waist").value;
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (waist && waist !== "all") params.set("waist", waist);
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      params.set(key, value);
    }
  }
  const raw = params.toString();
  return raw ? "?" + raw : "";
}

function showListState(name) {
  qs("list-loading").hidden = name !== "loading";
  qs("list-empty").hidden = name !== "empty";
  qs("list-error").hidden = name !== "error";
  qs("list-retry").hidden = name !== "error";
  qs("measure-list").hidden = name !== "ready";
}

function renderLatest(items) {
  const latest = items[0];
  qs("single-note").hidden = items.length !== 1;
  if (!latest) {
    qs("latest-value").textContent = "—";
    qs("latest-meta").textContent = "Henüz ölçüm yok.";
    return;
  }
  qs("latest-value").textContent = latest.weightKg + " kg";
  qs("latest-meta").textContent =
    formatWhen(latest.recordedAt) +
    (latest.waistCm ? " · bel " + latest.waistCm + " cm" : "");
}

function renderRows(items, append) {
  const list = qs("measure-list");
  if (!append) list.innerHTML = "";
  for (const item of items) {
    const row = document.createElement("li");
    const text = document.createElement("span");
    text.textContent =
      item.weightKg +
      " kg" +
      (item.waistCm ? " · " + item.waistCm + " cm" : "") +
      " · " +
      formatWhen(item.recordedAt);
    row.appendChild(text);
    if (state.canWrite) {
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
    list.appendChild(row);
  }
}

function startEdit(item) {
  qs("edit-id").value = item.id;
  qs("weightKg").value = String(item.weightKg);
  qs("waistCm").value = item.waistCm == null ? "" : String(item.waistCm);
  qs("recordedAt").value = localInputValue(item.recordedAt);
  qs("form-title").textContent = "Ölçümü düzenle";
  qs("cancel-edit").hidden = false;
  qs("weightKg").focus();
}

function resetMeasurementForm() {
  qs("edit-id").value = "";
  qs("measure-form").reset();
  qs("recordedAt").value = localInputValue();
  qs("form-title").textContent = "Ölçüm ekle";
  qs("cancel-edit").hidden = true;
}

async function confirmDelete(id) {
  const dialog = qs("delete-dialog");
  state.pendingDelete = id;
  dialog.showModal();
}

async function loadChart() {
  qs("chart-loading").hidden = false;
  const metric = qs("metric").value;
  const extra = { metric };
  const { response, data } = await measureApi(
    "/measurements/chart" + queryString(extra),
  );
  qs("chart-loading").hidden = true;
  if (!response.ok) {
    qs("chart").hidden = true;
    qs("chart-empty").hidden = false;
    qs("chart-empty").textContent = data.error || "Grafik yüklenemedi.";
    return;
  }
  qs("chart-empty").textContent = "Bu aralıkta grafik için kayıt yok.";
  drawChart(data.points || [], metric);
}

async function loadList(append) {
  if (!append) showListState("loading");
  const extra = { limit: "20" };
  if (append && state.cursor) extra.cursor = state.cursor;
  const { response, data } = await measureApi("/measurements" + queryString(extra));
  if (!response.ok) {
    showListState("error");
    qs("list-error").textContent =
      data.error || "Ölçümler yüklenemedi. Tekrar dene.";
    return;
  }
  const items = data.items || [];
  if (!append) renderLatest(items);
  if (!append && items.length === 0) {
    qs("measure-list").innerHTML = "";
    showListState("empty");
    qs("load-more").hidden = true;
    state.cursor = null;
    return;
  }
  renderRows(items, append);
  showListState("ready");
  state.cursor = data.nextCursor;
  qs("load-more").hidden = !data.nextCursor;
}

async function reloadAll() {
  await Promise.all([loadList(false), loadChart()]);
}

async function boot() {
  const ok = await ensureSession();
  if (!ok) {
    location.href = "/giris";
    return;
  }
  const me = await measureApi("/auth/me");
  if (!me.response.ok) {
    location.href = "/giris";
    return;
  }
  state.me = me.data;
  const members = await measureApi("/measurements/members");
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
      state.canWrite = state.me.role === "ADMIN" || state.memberId === state.me.id;
      qs("write-box").hidden = !state.canWrite;
      reloadAll();
    });
  } else {
    state.memberId = state.me.id;
  }
  state.canWrite =
    state.me.role === "ADMIN" ||
    state.me.role === "MEMBER" ||
    state.memberId === state.me.id;
  if (state.me.role === "COACH") {
    state.canWrite = false;
  }
  qs("write-box").hidden = !state.canWrite;
  qs("recordedAt").value = localInputValue();
  if (!state.memberId && state.me.role !== "MEMBER") {
    showListState("empty");
    qs("list-empty").textContent = "Görüntülenecek üye yok.";
    return;
  }
  await reloadAll();
}

qs("filters").addEventListener("submit", (event) => {
  event.preventDefault();
  reloadAll();
});

qs("measure-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = qs("measure-form");
  const button = form.querySelector("button[type=submit]");
  showFormError("");
  showFormSuccess("");
  button.disabled = true;
  const payload = {
    weightKg: Number(qs("weightKg").value),
  };
  if (qs("waistCm").value) payload.waistCm = Number(qs("waistCm").value);
  if (qs("recordedAt").value) {
    payload.recordedAt = new Date(qs("recordedAt").value).toISOString();
  }
  if (state.me.role === "ADMIN" && state.memberId) {
    payload.memberId = state.memberId;
  }
  const editId = qs("edit-id").value;
  const { response, data } = await measureApi(
    editId ? "/measurements/" + editId : "/measurements",
    {
      method: editId ? "PATCH" : "POST",
      body: JSON.stringify(payload),
    },
  );
  button.disabled = false;
  if (!response.ok) {
    showFormError(data.error || "Ölçüm kaydedilemedi. Alanları kontrol et.");
    return;
  }
  showFormSuccess(editId ? "Ölçüm güncellendi." : "Ölçüm kaydedildi.");
  resetMeasurementForm();
  await reloadAll();
});

qs("cancel-edit").addEventListener("click", () => {
  resetMeasurementForm();
  showFormError("");
});

qs("list-retry").addEventListener("click", () => reloadAll());
qs("load-more").addEventListener("click", () => loadList(true));

qs("delete-dialog").addEventListener("close", async () => {
  const dialog = qs("delete-dialog");
  if (dialog.returnValue !== "ok" || !state.pendingDelete) {
    state.pendingDelete = null;
    return;
  }
  const id = state.pendingDelete;
  state.pendingDelete = null;
  const { response, data } = await measureApi("/measurements/" + id, {
    method: "DELETE",
  });
  if (!response.ok) {
    showListState("error");
    qs("list-error").textContent = data.error || "Ölçüm silinemedi.";
    return;
  }
  await reloadAll();
});

boot();
