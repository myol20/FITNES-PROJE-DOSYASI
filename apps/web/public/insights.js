function qs(id) {
  return document.getElementById(id);
}

async function insightApi(path, options = {}) {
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

const state = {
  me: null,
  memberId: "",
};

function memberQuery() {
  if (state.memberId && state.me && state.memberId !== state.me.id) {
    return "?memberId=" + encodeURIComponent(state.memberId);
  }
  return "";
}

function showState(name) {
  qs("insight-loading").hidden = name !== "loading";
  qs("insight-empty").hidden = name !== "empty";
  qs("insight-error").hidden = name !== "error";
  qs("insight-retry").hidden = name !== "error";
  qs("insight-list").hidden = name !== "ready";
}

function uncertaintyText(value) {
  if (value === "low") return "Belirsizlik: düşük";
  if (value === "medium") return "Belirsizlik: orta";
  return "Belirsizlik: yüksek";
}

function renderCards(cards, canWrite) {
  const root = qs("insight-list");
  root.replaceChildren();
  for (const card of cards) {
    const article = document.createElement("article");
    article.className = "card insight-card";
    const title = document.createElement("h2");
    title.textContent = card.title;
    const summary = document.createElement("p");
    summary.textContent = card.summary;
    const rationale = document.createElement("p");
    rationale.className = "muted";
    rationale.textContent = "Gerekçe: " + card.rationale;
    const meta = document.createElement("p");
    meta.className = "muted";
    meta.textContent =
      uncertaintyText(card.uncertainty) +
      (card.status === "insufficient" ? " · Veri yetersiz" : "") +
      (card.feedback === "accepted" ? " · Kabul edildi" : "");
    article.append(title, summary, rationale, meta);
    if (card.actionHref && card.actionLabel) {
      const action = document.createElement("p");
      const link = document.createElement("a");
      link.href = card.actionHref;
      link.textContent = card.actionLabel;
      action.append(link);
      article.append(action);
    }
    if (canWrite && card.kind === "recommendation") {
      const row = document.createElement("div");
      row.className = "row";
      const accept = document.createElement("button");
      accept.type = "button";
      accept.className = "ghost";
      accept.textContent = "Kabul et";
      accept.addEventListener("click", () => sendFeedback(card.key, "accepted"));
      const reject = document.createElement("button");
      reject.type = "button";
      reject.className = "ghost";
      reject.textContent = "Reddet";
      reject.addEventListener("click", () => sendFeedback(card.key, "rejected"));
      row.append(accept, reject);
      article.append(row);
    }
    root.append(article);
  }
}

async function sendFeedback(key, decision) {
  const result = await insightApi("/insights/feedback", {
    method: "POST",
    body: JSON.stringify({ key, decision }),
  });
  if (!result.response.ok) {
    qs("insight-error").hidden = false;
    qs("insight-error").textContent =
      result.data.error || "Geri bildirim kaydedilemedi.";
    return;
  }
  await loadReport();
}

async function loadReport() {
  showState("loading");
  qs("insight-insufficient").hidden = true;
  try {
    const result = await insightApi("/insights" + memberQuery());
    if (result.response.status === 401) {
      location.href = "/giris";
      return;
    }
    if (!result.response.ok) {
      showState("error");
      qs("insight-error").textContent =
        result.data.error || "Analiz alınamadı. Tekrar dene.";
      return;
    }
    qs("insight-disclaimer").textContent = result.data.disclaimer || "";
    qs("insight-insufficient").hidden = !result.data.insufficient;
    const cards = result.data.cards || [];
    if (!cards.length) {
      showState("empty");
      return;
    }
    const canWrite = Boolean(
      state.me &&
        state.me.role === "MEMBER" &&
        (!state.memberId || state.memberId === state.me.id),
    );
    renderCards(cards, canWrite);
    showState("ready");
  } catch {
    showState("error");
    qs("insight-error").textContent = "Bağlantı yok. Tekrar dene.";
  }
}

async function loadPreferences() {
  const box = qs("pref-box");
  const canWrite = state.me && state.me.role === "MEMBER";
  box.hidden = !canWrite;
  if (!canWrite) return;
  const result = await insightApi("/insights/preferences");
  if (!result.response.ok) return;
  qs("hide-body").checked = Boolean(result.data.hideBodyInsights);
  qs("max-sessions").value =
    result.data.maxSessionsPerWeek == null
      ? ""
      : String(result.data.maxSessionsPerWeek);
  const selected = new Set(result.data.excludedEquipment || []);
  for (const input of document.querySelectorAll('input[name="equipment"]')) {
    input.checked = selected.has(input.value);
  }
}

async function loadMembers() {
  const box = qs("member-box");
  if (!state.me || state.me.role === "MEMBER") {
    box.hidden = true;
    state.memberId = state.me ? state.me.id : "";
    return;
  }
  const result = await insightApi("/insights/members");
  if (!result.response.ok) {
    box.hidden = true;
    return;
  }
  const select = qs("member-id");
  select.replaceChildren();
  for (const item of result.data.items || []) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = item.displayName || "Üye";
    select.append(option);
  }
  const requested = new URLSearchParams(location.search).get("memberId");
  const demo = [...select.options].find(
    (option) => option.textContent === "Member Demo",
  );
  if (requested) select.value = requested;
  else if (demo) select.value = demo.value;
  box.hidden = (result.data.items || []).length === 0;
  state.memberId = select.value || "";
  select.addEventListener("change", () => {
    state.memberId = select.value;
    void loadReport();
  });
}

async function boot() {
  const token = sessionStorage.getItem("fitnes_access");
  if (!token) {
    location.href = "/giris";
    return;
  }
  const me = await insightApi("/auth/me");
  if (!me.response.ok) {
    location.href = "/giris";
    return;
  }
  state.me = me.data;
  await loadMembers();
  await loadPreferences();
  await loadReport();
}

qs("insight-retry").addEventListener("click", () => {
  void loadReport();
});

qs("pref-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  if (button) button.disabled = true;
  qs("pref-error").hidden = true;
  qs("pref-success").hidden = true;
  const excludedEquipment = [];
  for (const input of document.querySelectorAll('input[name="equipment"]')) {
    if (input.checked) excludedEquipment.push(input.value);
  }
  const maxRaw = qs("max-sessions").value;
  const result = await insightApi("/insights/preferences", {
    method: "PATCH",
    body: JSON.stringify({
      hideBodyInsights: qs("hide-body").checked,
      maxSessionsPerWeek: maxRaw ? Number(maxRaw) : null,
      excludedEquipment,
    }),
  });
  if (button) button.disabled = false;
  if (!result.response.ok) {
    qs("pref-error").hidden = false;
    qs("pref-error").textContent =
      result.data.error || "Kısıtlar kaydedilemedi.";
    return;
  }
  qs("pref-success").hidden = false;
  qs("pref-success").textContent = "Kısıtlar kaydedildi.";
  await loadReport();
});

void boot();
