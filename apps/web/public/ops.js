function qs(id) {
  return document.getElementById(id);
}

async function opsApi(path, options = {}) {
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

const feedbackForm = qs("feedback-form");
if (feedbackForm) {
  const token = sessionStorage.getItem("fitnes_access");
  if (!token) {
    opsApi("/auth/refresh", { method: "POST", body: "{}" }).then((refreshed) => {
      if (!refreshed.response.ok) location.href = "/giris";
      if (refreshed.data.accessToken) {
        sessionStorage.setItem("fitnes_access", refreshed.data.accessToken);
      }
    });
  }
  feedbackForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = feedbackForm.querySelector("button[type=submit]");
    button.disabled = true;
    qs("form-error").hidden = true;
    qs("form-success").hidden = true;
    const result = await opsApi("/feedback", {
      method: "POST",
      body: JSON.stringify({
        category: qs("category").value,
        body: qs("body").value,
      }),
    });
    button.disabled = false;
    if (result.response.status === 401) {
      location.href = "/giris";
      return;
    }
    if (!result.response.ok) {
      qs("form-error").hidden = false;
      qs("form-error").textContent =
        result.data.error || "Gönderilemedi. Alanları kontrol et.";
      return;
    }
    qs("form-success").hidden = false;
    qs("form-success").textContent = "Geri bildirimin alındı. Teşekkürler.";
    qs("body").value = "";
  });
}

const statusBox = qs("status-box");
if (statusBox) {
  const showStatus = (name) => {
    qs("status-loading").hidden = name !== "loading";
    qs("status-error").hidden = name !== "error";
    qs("status-retry").hidden = name !== "error";
    statusBox.hidden = name !== "ready";
  };

  const loadOps = async () => {
    showStatus("loading");
    try {
      const gate = await ensureAdmin();
      if (!redirectAdmin(gate)) return;
      const status = await opsApi("/admin/ops/status");
      if (!status.response.ok) {
        showStatus("error");
        qs("status-error").textContent =
          status.data.error || "Bakım özeti yüklenemedi.";
        return;
      }
      qs("status-health").textContent =
        "Süreç: " + (status.data.health && status.data.health.status);
      qs("status-ready").textContent =
        "Veritabanı: " +
        (status.data.ready && status.data.ready.db) +
        " · sürüm " +
        status.data.version;
      const metrics = status.data.metrics || {};
      qs("status-metrics").textContent =
        "İstek " +
        metrics.requests +
        " · istemci hata " +
        metrics.clientErrors +
        " · sunucu hata " +
        metrics.serverErrors +
        " · açık olay " +
        status.data.openIncidents;
      qs("status-backup").textContent = status.data.lastBackupCheck
        ? "Son yedek kontrolü: " +
          status.data.lastBackupCheck.result +
          " · " +
          status.data.lastBackupCheck.createdAt
        : "Henüz yedek kontrolü yok.";
      qs("status-retention").textContent = status.data.lastRetention
        ? "Son saklama: " +
          status.data.lastRetention.deletedRows +
          " kayıt · " +
          status.data.lastRetention.createdAt
        : "Saklama henüz çalışmadı.";
      showStatus("ready");

      const costs = await opsApi("/admin/ops/costs");
      if (costs.response.ok) {
        qs("cost-box").textContent =
          "AI çağrı " +
          costs.data.aiCalls +
          " · token " +
          (costs.data.promptTokens + costs.data.completionTokens) +
          " · medya " +
          costs.data.mediaBytes +
          " bayt · yedek " +
          costs.data.backupFiles +
          " dosya";
      }
      const access = await opsApi("/admin/ops/access");
      if (access.response.ok) {
        qs("access-box").textContent =
          "Açık hesap: yönetici " +
          access.data.admins +
          ", antrenör " +
          access.data.coaches +
          ", üye " +
          access.data.members +
          ". Kapalı: " +
          access.data.closed;
      }
      const perf = await opsApi("/admin/ops/perf");
      const perfList = qs("perf-list");
      perfList.innerHTML = "";
      if (perf.response.ok) {
        const items = perf.data.items || [];
        qs("perf-empty").hidden = items.length > 0;
        for (const item of items) {
          const li = document.createElement("li");
          li.textContent =
            item.metric +
            " p95 " +
            item.currentP95Ms +
            " ms" +
            (item.alarm ? " · alarm" : "");
          perfList.appendChild(li);
        }
      }
      qs("feedback-loading").hidden = false;
      const feedback = await opsApi("/admin/ops/feedback?status=new");
      qs("feedback-loading").hidden = true;
      const feedbackList = qs("feedback-list");
      feedbackList.innerHTML = "";
      if (!feedback.response.ok) {
        qs("feedback-error").hidden = false;
        qs("feedback-error").textContent = "Geri bildirim yüklenemedi.";
      } else {
        const items = feedback.data.items || [];
        qs("feedback-empty").hidden = items.length > 0;
        qs("feedback-error").hidden = true;
        for (const item of items) {
          const li = document.createElement("li");
          const text = document.createElement("span");
          text.textContent = item.priority + " · " + item.category + " · " + item.body;
          const button = document.createElement("button");
          button.className = "ghost";
          button.type = "button";
          button.textContent = "İncelendi";
          button.addEventListener("click", async () => {
            button.disabled = true;
            await opsApi("/admin/ops/feedback/" + item.id, {
              method: "PATCH",
              body: JSON.stringify({ status: "triaged" }),
            });
            await loadOps();
          });
          li.appendChild(text);
          li.appendChild(button);
          feedbackList.appendChild(li);
        }
      }
      const incidents = await opsApi("/admin/ops/incidents?status=open");
      const incidentList = qs("incident-list");
      incidentList.innerHTML = "";
      if (incidents.response.ok) {
        const items = incidents.data.items || [];
        qs("incident-empty").hidden = items.length > 0;
        for (const item of items) {
          const li = document.createElement("li");
          const text = document.createElement("span");
          text.textContent = item.severity + " · " + item.title;
          const button = document.createElement("button");
          button.className = "ghost";
          button.type = "button";
          button.textContent = "Kapat";
          button.addEventListener("click", async () => {
            button.disabled = true;
            await opsApi("/admin/ops/incidents/" + item.id, {
              method: "PATCH",
              body: JSON.stringify({ status: "resolved" }),
            });
            await loadOps();
          });
          li.appendChild(text);
          li.appendChild(button);
          incidentList.appendChild(li);
        }
      }
    } catch {
      setOffline();
      showStatus("error");
      qs("status-error").textContent =
        "Bakım özeti yüklenemedi. Bağlantıyı kontrol et.";
    }
  };

  qs("status-retry").addEventListener("click", () => loadOps());
  qs("run-backup").addEventListener("click", async () => {
    const button = qs("run-backup");
    button.disabled = true;
    qs("action-error").hidden = true;
    qs("action-success").hidden = true;
    const result = await opsApi("/admin/ops/backup-check", {
      method: "POST",
      body: "{}",
    });
    button.disabled = false;
    if (!result.response.ok || result.data.result !== "pass") {
      qs("action-error").hidden = false;
      qs("action-error").textContent =
        result.data.note || result.data.error || "Yedek doğrulanamadı.";
      return;
    }
    qs("action-success").hidden = false;
    qs("action-success").textContent = "Yedek geri yüklemesi doğrulandı.";
    await loadOps();
  });
  qs("run-retention").addEventListener("click", async () => {
    const button = qs("run-retention");
    button.disabled = true;
    qs("action-error").hidden = true;
    qs("action-success").hidden = true;
    const result = await opsApi("/admin/ops/retention", {
      method: "POST",
      body: "{}",
    });
    button.disabled = false;
    if (!result.response.ok) {
      qs("action-error").hidden = false;
      qs("action-error").textContent =
        result.data.error || "Saklama uygulanamadı.";
      return;
    }
    qs("action-success").hidden = false;
    qs("action-success").textContent =
      "Saklama uygulandı. Silinen kayıt: " + result.data.deletedRows;
    await loadOps();
  });
  loadOps();
}
