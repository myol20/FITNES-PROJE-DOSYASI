function qs(id) {
  return document.getElementById(id);
}

async function coachApi(path, options = {}) {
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
  lastMessage: "",
};

function memberQuery() {
  if (state.memberId && state.me && state.memberId !== state.me.id) {
    return "?memberId=" + encodeURIComponent(state.memberId);
  }
  if (state.me && state.me.role !== "MEMBER" && state.memberId) {
    return "?memberId=" + encodeURIComponent(state.memberId);
  }
  return "";
}

function showState(name) {
  qs("coach-loading").hidden = name !== "loading";
  qs("coach-empty").hidden = name !== "empty";
  qs("coach-error").hidden = name !== "error";
  qs("coach-retry").hidden = name !== "error";
  qs("coach-history").hidden = name !== "ready";
}

function renderHistory(items) {
  const root = qs("coach-history");
  root.replaceChildren();
  const ordered = items.slice().reverse();
  for (const item of ordered) {
    const article = document.createElement("article");
    article.className = "card";
    const role = document.createElement("p");
    role.className = "muted";
    role.textContent = item.role === "user" ? "Sen" : "Koç";
    const body = document.createElement("p");
    body.textContent = item.content;
    article.append(role, body);
    root.append(article);
  }
}

async function loadMe() {
  const result = await coachApi("/auth/me");
  if (!result.response.ok) {
    location.href = "/giris";
    return null;
  }
  return result.data;
}

async function loadMembers() {
  if (!state.me || state.me.role === "MEMBER") {
    state.memberId = state.me ? state.me.id : "";
    return;
  }
  const box = qs("member-box");
  const select = qs("member-id");
  const result = await coachApi("/ai/members");
  const items = result.data.items || [];
  select.replaceChildren();
  for (const item of items) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = item.displayName || "Üye";
    select.append(option);
  }
  box.hidden = items.length === 0;
  state.memberId = items[0] ? items[0].id : "";
}

async function loadStatus() {
  const result = await coachApi("/ai/status");
  if (!result.response.ok) return;
  qs("coach-quota").textContent =
    "Bugün kalan soru: " +
    String(result.data.remainingToday) +
    " / " +
    String(result.data.dailyQuota);
}

async function loadHistory() {
  showState("loading");
  qs("coach-fallback").hidden = true;
  const result = await coachApi("/ai/history" + memberQuery());
  if (!result.response.ok) {
    qs("coach-error").textContent =
      result.data.error || "Geçmiş yüklenemedi. Tekrar dene.";
    showState("error");
    return;
  }
  const items = result.data.items || [];
  if (items.length === 0) {
    showState("empty");
    return;
  }
  renderHistory(items);
  showState("ready");
}

function parseSseChunk(buffer, onEvent) {
  const parts = buffer.split("\n\n");
  const rest = parts.pop() || "";
  for (const part of parts) {
    let event = "message";
    let data = "";
    for (const line of part.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (data) onEvent(event, JSON.parse(data));
  }
  return rest;
}

async function askStream(message) {
  const token = sessionStorage.getItem("fitnes_access");
  const payload = { message, stream: true };
  if (state.me && state.me.role !== "MEMBER") payload.memberId = state.memberId;
  const response = await fetch("/ai/coach", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      Authorization: token ? "Bearer " + token : "",
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Koç yanıt veremedi. Tekrar dene.");
  }
  const streamEl = qs("coach-stream");
  streamEl.hidden = false;
  streamEl.textContent = "Koç yazıyor…";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let assembled = "";
  let doneBody = null;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    buffer = parseSseChunk(buffer, (event, data) => {
      if (event === "delta" && data.text) {
        assembled += data.text;
        streamEl.textContent = assembled;
      }
      if (event === "done") doneBody = data;
    });
  }
  streamEl.hidden = true;
  return doneBody;
}

async function boot() {
  qs("coach-disclaimer").textContent =
    "Bu yanıt tıbbi, hukuki veya finansal tavsiye değildir. Sağlık kararları için bir uzmana danış.";
  state.me = await loadMe();
  if (!state.me) return;
  await loadMembers();
  await loadStatus();
  await loadHistory();
}

qs("member-id")?.addEventListener("change", () => {
  state.memberId = qs("member-id").value;
  void loadHistory();
});

qs("coach-retry")?.addEventListener("click", () => {
  void loadHistory();
});

qs("coach-form")?.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const error = qs("coach-form-error");
  const message = qs("coach-message").value.trim();
  error.hidden = true;
  if (!message) {
    error.hidden = false;
    error.textContent = "Kısa bir soru yaz.";
    return;
  }
  if (!navigator.onLine) {
    error.hidden = false;
    error.textContent = "Bağlantı yok. Bağlanınca tekrar dene.";
    return;
  }
  if (state.me && state.me.role !== "MEMBER" && !state.memberId) {
    error.hidden = false;
    error.textContent = "Önce bir üye seç.";
    return;
  }
  button.disabled = true;
  state.lastMessage = message;
  qs("coach-fallback").hidden = true;
  void askStream(message)
    .then(async (body) => {
      qs("coach-message").value = "";
      if (body && body.fallback) {
        qs("coach-fallback").hidden = false;
        qs("coach-fallback").textContent =
          "Koç şu an yanıt veremedi. Bugün veya Analiz sayfasına bakabilirsin.";
      }
      await loadStatus();
      await loadHistory();
    })
    .catch((err) => {
      error.hidden = false;
      error.textContent = err instanceof Error ? err.message : "Koç yanıt veremedi.";
    })
    .finally(() => {
      button.disabled = false;
    });
});

void boot();
