function qs(id) {
  return document.getElementById(id);
}

async function adminApi(path, options = {}) {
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

async function ensureAdmin() {
  const token = sessionStorage.getItem("fitnes_access");
  if (!token) {
    const refreshed = await adminApi("/auth/refresh", { method: "POST", body: "{}" });
    if (!refreshed.response.ok) return "login";
    if (refreshed.data.accessToken) {
      sessionStorage.setItem("fitnes_access", refreshed.data.accessToken);
    }
  }
  const me = await adminApi("/auth/me");
  if (!me.response.ok) return "login";
  if (me.data.role !== "ADMIN") return "forbidden";
  return "ok";
}

function redirectAdmin(state) {
  if (state === "login") location.href = "/giris";
  if (state === "forbidden") location.href = "/profil";
  return state === "ok";
}

function setOffline() {
  const banner = qs("offline-banner");
  if (!banner) return;
  banner.hidden = navigator.onLine;
}

window.addEventListener("online", setOffline);
window.addEventListener("offline", setOffline);
setOffline();

const roleLabel = { ADMIN: "Yönetici", COACH: "Antrenör", MEMBER: "Üye" };
const statusLabel = { active: "Açık", closed: "Kapalı" };

const userTable = qs("user-table");
if (userTable) {
  const state = {
    q: "",
    role: "",
    status: "active",
    sort: "createdAt",
    order: "desc",
    cursor: null,
    pendingClose: null,
  };

  const showListState = (name) => {
    qs("list-loading").hidden = name !== "loading";
    qs("list-empty").hidden = name !== "empty";
    qs("list-error").hidden = name !== "error";
    qs("list-retry").hidden = name !== "error";
    userTable.hidden = name !== "ready";
  };

  const renderRows = (items, append) => {
    const body = qs("user-body");
    if (!append) body.innerHTML = "";
    for (const user of items) {
      const row = document.createElement("tr");
      const email = document.createElement("td");
      email.textContent = user.email;
      const name = document.createElement("td");
      name.textContent = user.displayName || "—";
      const role = document.createElement("td");
      const roleSelect = document.createElement("select");
      roleSelect.setAttribute("aria-label", user.email + " rolü");
      for (const value of ["MEMBER", "COACH", "ADMIN"]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = roleLabel[value];
        option.selected = user.role === value;
        roleSelect.appendChild(option);
      }
      roleSelect.disabled = user.status === "closed";
      roleSelect.addEventListener("change", async () => {
        const result = await adminApi("/admin/users/" + user.id, {
          method: "PATCH",
          body: JSON.stringify({ role: roleSelect.value }),
        });
        if (!result.response.ok) {
          qs("list-error").hidden = false;
          qs("list-error").textContent =
            result.data.error || "Rol güncellenemedi. Tekrar dene.";
          roleSelect.value = user.role;
        }
      });
      role.appendChild(roleSelect);
      const status = document.createElement("td");
      status.textContent = statusLabel[user.status] || user.status;
      const created = document.createElement("td");
      created.textContent = new Date(user.createdAt).toLocaleString("tr-TR");
      const actions = document.createElement("td");
      if (user.status === "active") {
        const close = document.createElement("button");
        close.type = "button";
        close.className = "ghost";
        close.textContent = "Kapat";
        close.addEventListener("click", () => {
          state.pendingClose = user.id;
          qs("close-dialog").showModal();
        });
        actions.appendChild(close);
      }
      const idCell = document.createElement("td");
      idCell.className = "muted";
      idCell.textContent = user.id;
      row.append(email, name, role, status, created, actions, idCell);
      body.appendChild(row);
    }
  };

  const loadUsers = async (append) => {
    showListState("loading");
    const params = new URLSearchParams({
      status: state.status,
      sort: state.sort,
      order: state.order,
      limit: "20",
    });
    if (state.q) params.set("q", state.q);
    if (state.role) params.set("role", state.role);
    if (append && state.cursor) params.set("cursor", state.cursor);
    try {
      const { response, data } = await adminApi("/admin/users?" + params.toString());
      if (response.status === 401) {
        location.href = "/giris";
        return;
      }
      if (!response.ok) {
        showListState("error");
        qs("list-error").textContent =
          data.error || "Liste yüklenemedi. Tekrar dene.";
        return;
      }
      const items = data.items || [];
      state.cursor = data.nextCursor;
      qs("load-more").hidden = !state.cursor;
      if (!append && items.length === 0) {
        showListState("empty");
        return;
      }
      renderRows(items, append);
      showListState("ready");
      fillAssignOptions();
    } catch {
      setOffline();
      showListState("error");
      qs("list-error").textContent = "Liste yüklenemedi. Bağlantıyı kontrol et.";
    }
  };

  ensureAdmin().then((state) => {
    if (!redirectAdmin(state)) return;
    loadUsers(false);
  });

  qs("user-filters").addEventListener("submit", (event) => {
    event.preventDefault();
    state.q = qs("q").value.trim();
    state.role = qs("role").value;
    state.status = qs("status").value;
    state.cursor = null;
    loadUsers(false);
  });

  let searchTimer = 0;
  qs("q").addEventListener("input", () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.q = qs("q").value.trim();
      state.cursor = null;
      loadUsers(false);
    }, 300);
  });

  for (const button of document.querySelectorAll("[data-sort]")) {
    button.addEventListener("click", () => {
      const next = button.getAttribute("data-sort");
      if (state.sort === next) {
        state.order = state.order === "asc" ? "desc" : "asc";
      } else {
        state.sort = next;
        state.order = "asc";
      }
      state.cursor = null;
      loadUsers(false);
    });
  }

  qs("load-more").addEventListener("click", () => loadUsers(true));
  qs("list-retry").addEventListener("click", () => loadUsers(false));
  qs("close-cancel").addEventListener("click", () => qs("close-dialog").close());
  qs("close-confirm").addEventListener("click", async () => {
    if (!state.pendingClose) return;
    const result = await adminApi("/admin/users/" + state.pendingClose + "/close", {
      method: "POST",
      body: "{}",
    });
    qs("close-dialog").close();
    if (!result.response.ok) {
      showListState("error");
      qs("list-error").textContent =
        result.data.error || "Hesap kapatılamadı. Tekrar dene.";
      return;
    }
    loadUsers(false);
  });

  qs("create-user").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    qs("form-error").hidden = true;
    qs("form-success").hidden = true;
    const payload = {
      email: qs("new-email").value,
      password: qs("new-password").value,
      role: qs("new-role").value,
    };
    const name = qs("new-name").value.trim();
    if (name) payload.displayName = name;
    const result = await adminApi("/admin/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    button.disabled = false;
    if (!result.response.ok) {
      qs("form-error").hidden = false;
      qs("form-error").textContent =
        result.data.error || "Kullanıcı eklenemedi. Alanları kontrol et.";
      return;
    }
    qs("form-success").hidden = false;
    qs("form-success").textContent = "Kullanıcı eklendi.";
    form.reset();
    loadUsers(false);
  });

  const fillAssignOptions = async () => {
    const coaches = await adminApi("/admin/users?role=COACH&status=active&limit=50");
    const members = await adminApi("/admin/users?role=MEMBER&status=active&limit=50");
    const fill = (id, items) => {
      const select = qs(id);
      select.innerHTML = "";
      for (const user of items) {
        const option = document.createElement("option");
        option.value = user.id;
        option.textContent = user.displayName || user.email;
        select.appendChild(option);
      }
    };
    if (coaches.response.ok) fill("coach-id", coaches.data.items || []);
    if (members.response.ok) fill("member-id", members.data.items || []);
  };

  qs("assign-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    qs("assign-error").hidden = true;
    qs("assign-success").hidden = true;
    const result = await adminApi("/admin/assignments", {
      method: "POST",
      body: JSON.stringify({
        coachId: qs("coach-id").value.trim(),
        memberId: qs("member-id").value.trim(),
      }),
    });
    button.disabled = false;
    if (!result.response.ok) {
      qs("assign-error").hidden = false;
      qs("assign-error").textContent =
        result.data.error || "Atama yapılamadı. Kimlikleri kontrol et.";
      return;
    }
    qs("assign-success").hidden = false;
    qs("assign-success").textContent = "Atama kaydedildi.";
    form.reset();
  });
}

const auditTable = qs("audit-table");
if (auditTable) {
  let cursor = null;
  const showListState = (name) => {
    qs("list-loading").hidden = name !== "loading";
    qs("list-empty").hidden = name !== "empty";
    qs("list-error").hidden = name !== "error";
    qs("list-retry").hidden = name !== "error";
    auditTable.hidden = name !== "ready";
  };
  const loadAudit = async (append) => {
    showListState("loading");
    const params = new URLSearchParams({ limit: "20" });
    if (append && cursor) params.set("cursor", cursor);
    try {
      const { response, data } = await adminApi("/admin/audit?" + params.toString());
      if (response.status === 401) {
        location.href = "/giris";
        return;
      }
      if (!response.ok) {
        showListState("error");
        qs("list-error").textContent =
          data.error || "Kayıt yüklenemedi. Tekrar dene.";
        return;
      }
      const items = data.items || [];
      cursor = data.nextCursor;
      qs("load-more").hidden = !cursor;
      if (!append && items.length === 0) {
        showListState("empty");
        return;
      }
      const body = qs("audit-body");
      if (!append) body.innerHTML = "";
      for (const item of items) {
        const row = document.createElement("tr");
        for (const value of [
          new Date(item.createdAt).toLocaleString("tr-TR"),
          item.action,
          item.entity + " · " + item.entityId,
          item.actorId,
        ]) {
          const cell = document.createElement("td");
          cell.textContent = value;
          row.appendChild(cell);
        }
        body.appendChild(row);
      }
      showListState("ready");
    } catch {
      setOffline();
      showListState("error");
      qs("list-error").textContent = "Kayıt yüklenemedi. Bağlantıyı kontrol et.";
    }
  };
  ensureAdmin().then((state) => {
    if (!redirectAdmin(state)) return;
    loadAudit(false);
  });
  qs("load-more").addEventListener("click", () => loadAudit(true));
  qs("list-retry").addEventListener("click", () => loadAudit(false));
}

const settingsForm = qs("settings-form");
if (settingsForm) {
  ensureAdmin().then(async (state) => {
    if (!redirectAdmin(state)) return;
    const { response, data } = await adminApi("/admin/settings");
    if (!response.ok) {
      qs("form-error").hidden = false;
      qs("form-error").textContent = data.error || "Ayarlar yüklenemedi.";
      return;
    }
    qs("studioName").value = data.studioName || "";
    qs("allowPublicRegister").checked = Boolean(data.allowPublicRegister);
  });
  settingsForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = settingsForm.querySelector("button[type=submit]");
    button.disabled = true;
    qs("form-error").hidden = true;
    qs("form-success").hidden = true;
    const result = await adminApi("/admin/settings", {
      method: "PATCH",
      body: JSON.stringify({
        studioName: qs("studioName").value,
        allowPublicRegister: qs("allowPublicRegister").checked,
      }),
    });
    button.disabled = false;
    if (!result.response.ok) {
      qs("form-error").hidden = false;
      qs("form-error").textContent =
        result.data.error || "Ayarlar kaydedilemedi. Tekrar dene.";
      return;
    }
    qs("form-success").hidden = false;
    qs("form-success").textContent = "Ayarlar kaydedildi.";
  });
}
