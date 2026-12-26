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

function localDateValue(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    date.getFullYear() +
    "-" +
    pad(date.getMonth() + 1) +
    "-" +
    pad(date.getDate())
  );
}

function formatWhen(iso) {
  return new Date(iso).toLocaleString("tr-TR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatDay(iso) {
  return new Date(iso).toLocaleDateString("tr-TR", { dateStyle: "medium" });
}

function bodyFatLabel(item) {
  const value =
    item.bodyFat ?? item.bodyFatPct ?? item.fatPct ?? item.fatRatio ?? null;
  if (value == null || value === "") return "-";
  return String(value);
}

function metricValue(item, metric) {
  return metric === "waist" ? item.waistCm : item.weightKg;
}

function toChartPoints(items, metric) {
  return items
    .map((item) => {
      const value = metricValue(item, metric);
      if (value == null) return null;
      return {
        id: item.id,
        recordedAt: item.recordedAt,
        time: new Date(item.recordedAt).getTime(),
        value: Number(value),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
}

function movingAverage7(points) {
  const dayMs = 86_400_000;
  return points.map((point) => {
    const start = point.time - 6 * dayMs;
    const window = points.filter(
      (item) => item.time >= start && item.time <= point.time,
    );
    const sum = window.reduce((total, item) => total + item.value, 0);
    return {
      time: point.time,
      value: Math.round((sum / window.length) * 100) / 100,
    };
  });
}

function svgEl(name, attrs) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, String(value));
  }
  return node;
}

function drawChart(points, averages, metric) {
  const svg = qs("chart");
  svg.replaceChildren();
  const note = qs("ma-note");
  if (!points.length) {
    svg.hidden = true;
    qs("chart-empty").hidden = false;
    note.hidden = true;
    return;
  }
  qs("chart-empty").hidden = true;
  svg.hidden = false;
  const width = 640;
  const height = 260;
  const left = 44;
  const right = 18;
  const top = 18;
  const bottom = 36;
  const values = points
    .map((point) => point.value)
    .concat(averages.map((point) => point.value));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const tMin = points[0].time;
  const tMax = points[points.length - 1].time;
  const xOf = (time) =>
    tMax === tMin
      ? (left + width - right) / 2
      : left + ((time - tMin) / (tMax - tMin)) * (width - left - right);
  const yOf = (value) =>
    top + (1 - (value - min) / span) * (height - top - bottom);

  svg.appendChild(
    svgEl("line", {
      x1: left,
      y1: height - bottom,
      x2: width - right,
      y2: height - bottom,
      stroke: "#1d334c",
      "stroke-width": 1,
    }),
  );
  svg.appendChild(
    svgEl("text", {
      x: 8,
      y: top + 4,
      fill: "#8ea0b8",
      "font-size": 11,
    }),
  ).textContent = String(max);
  svg.appendChild(
    svgEl("text", {
      x: 8,
      y: height - bottom,
      fill: "#8ea0b8",
      "font-size": 11,
    }),
  ).textContent = String(min);

  const actualLine = points
    .map((point) => xOf(point.time) + "," + yOf(point.value))
    .join(" ");
  const averageLine = averages
    .map((point) => xOf(point.time) + "," + yOf(point.value))
    .join(" ");
  if (points.length > 1) {
    svg.appendChild(
      svgEl("polyline", {
        fill: "none",
        stroke: "#2ee6c5",
        "stroke-width": 3,
        points: actualLine,
      }),
    );
    svg.appendChild(
      svgEl("polyline", {
        fill: "none",
        stroke: "#7aa2ff",
        "stroke-width": 2,
        "stroke-dasharray": "6 5",
        points: averageLine,
      }),
    );
  }
  for (const point of points) {
    svg.appendChild(
      svgEl("circle", {
        cx: xOf(point.time),
        cy: yOf(point.value),
        r: 4,
        fill: "#2ee6c5",
      }),
    );
  }
  svg.setAttribute(
    "aria-label",
    (metric === "waist" ? "Bel" : "Kilo") +
      " grafiği, " +
      points.length +
      " gerçek ölçüm ve 7 günlük ortalama",
  );

  const same = averages.every(
    (point, index) => point.value === points[index].value,
  );
  note.hidden = false;
  note.textContent = same
    ? "Bu aralıkta 7 günlük ortalama, ölçümlerle aynı çıkıyor. Haftada bir kayıtta pencerede tek değer kalır."
    : "Kesikli çizgi, her ölçüm günündeki son 7 günün ortalamasıdır.";
}

const state = {
  me: null,
  memberId: "",
  cursor: null,
  canWrite: false,
  pendingDelete: null,
  chartItems: [],
  listItems: [],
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
    (latest.waistCm ? " · bel " + latest.waistCm + " cm" : "") +
    " · yağ " +
    bodyFatLabel(latest);
}

function renderRows(items, append) {
  const list = qs("measure-list");
  if (!append) list.innerHTML = "";
  for (const item of items) {
    const row = document.createElement("li");
    const text = document.createElement("span");
    text.className = "measure-record";
    const day = document.createElement("strong");
    day.textContent = formatDay(item.recordedAt);
    const meta = document.createElement("span");
    meta.className = "muted";
    meta.textContent =
      item.weightKg +
      " kg · bel " +
      (item.waistCm == null ? "-" : item.waistCm + " cm") +
      " · yağ " +
      bodyFatLabel(item);
    text.appendChild(day);
    text.appendChild(meta);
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
  qs("write-box").hidden = false;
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

function applyDefaultRange() {
  if (qs("from").value || qs("to").value) return;
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 84);
  qs("from").value = localDateValue(from);
  qs("to").value = localDateValue(to);
}

async function loadChartRecords() {
  const items = [];
  let cursor = null;
  for (let page = 0; page < 20; page += 1) {
    const extra = { limit: "50" };
    if (cursor) extra.cursor = cursor;
    const { response, data } = await measureApi(
      "/measurements" + queryString(extra),
    );
    if (!response.ok) {
      return { ok: false, error: data.error || "Grafik kayıtları yüklenemedi." };
    }
    items.push.apply(items, data.items || []);
    if (!data.nextCursor) break;
    cursor = data.nextCursor;
  }
  return { ok: true, items };
}

async function loadChart() {
  qs("chart-loading").hidden = false;
  const metric = qs("metric").value;
  const extra = { metric };
  const { response, data } = await measureApi(
    "/measurements/chart" + queryString(extra),
  );
  if (!response.ok) {
    qs("chart-loading").hidden = true;
    qs("chart").hidden = true;
    qs("chart-empty").hidden = false;
    qs("chart-empty").textContent = data.error || "Grafik yüklenemedi.";
    qs("ma-note").hidden = true;
    return;
  }
  const records = await loadChartRecords();
  qs("chart-loading").hidden = true;
  qs("chart-empty").textContent = "Bu aralıkta grafik için kayıt yok.";
  if (!records.ok) {
    qs("chart").hidden = true;
    qs("chart-empty").hidden = false;
    qs("chart-empty").textContent = records.error;
    qs("ma-note").hidden = true;
    return;
  }
  state.chartItems = records.items;
  const title = qs("chart-title");
  title.textContent =
    metric === "waist"
      ? "Bel Trendi ve 7 Günlük Hareketli Ortalama"
      : "Kilo Trendi ve 7 Günlük Hareketli Ortalama";
  const points = toChartPoints(records.items, metric);
  drawChart(points, movingAverage7(points), metric);
  if (!(data.points || []).length && !points.length) {
    qs("chart").hidden = true;
    qs("chart-empty").hidden = false;
  }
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
  if (!append) {
    renderLatest(items);
    state.listItems = items.slice();
  } else {
    state.listItems.push.apply(state.listItems, items);
  }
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

function downloadJson() {
  const payload = {
    exportedAt: new Date().toISOString(),
    memberId: state.memberId,
    items: state.chartItems.length ? state.chartItems : state.listItems,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "olcumler.json";
  link.click();
  URL.revokeObjectURL(url);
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
      qs("new-measure").hidden = !state.canWrite;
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
  qs("new-measure").hidden = !state.canWrite;
  qs("recordedAt").value = localInputValue();
  applyDefaultRange();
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
qs("download-json").addEventListener("click", downloadJson);
qs("new-measure").addEventListener("click", () => {
  qs("write-box").hidden = false;
  qs("write-box").scrollIntoView({ block: "start" });
  qs("weightKg").focus();
});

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
