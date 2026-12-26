const ACCESS_KEY = "fitnes_access_exp";

function qs(id) {
  return document.getElementById(id);
}

function showError(message) {
  const el = qs("form-error");
  if (!el) return;
  el.hidden = !message;
  el.textContent = message || "";
}

function showVerifyLink(data) {
  const box = qs("verify-link-box");
  const link = qs("verify-link");
  if (!data.verifyUrl || !box || !link) return;
  box.hidden = false;
  link.href = data.verifyUrl;
}

function setBusy(form, busy) {
  const button = form.querySelector("button[type=submit]");
  if (button) button.disabled = busy;
}

async function api(path, options = {}) {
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

function rememberSession(data) {
  if (data.accessToken) {
    sessionStorage.setItem("fitnes_access", data.accessToken);
    const exp = Date.now() + (data.expiresIn || 900) * 1000;
    sessionStorage.setItem(ACCESS_KEY, String(exp));
  }
}

function bindPasswordToggle() {
  const input = qs("password");
  const toggle = qs("toggle-password");
  if (!input || !toggle) return;
  toggle.addEventListener("click", () => {
    const hidden = input.type === "password";
    input.type = hidden ? "text" : "password";
    toggle.textContent = hidden ? "Gizle" : "Göster";
    toggle.setAttribute("aria-pressed", hidden ? "true" : "false");
  });
}

function startSessionWatch() {
  const banner = qs("session-banner");
  if (!banner) return;
  const tick = async () => {
    const exp = Number(sessionStorage.getItem(ACCESS_KEY) || "0");
    if (!exp) return;
    const left = exp - Date.now();
    if (left <= 0) {
      const refreshed = await api("/auth/refresh", { method: "POST", body: "{}" });
      if (refreshed.response.ok) {
        rememberSession(refreshed.data);
        banner.hidden = true;
        return;
      }
      banner.hidden = false;
      banner.textContent = "Oturum süresi doldu. Yeniden giriş yap.";
      return;
    }
    if (left <= 60_000) {
      banner.hidden = false;
      banner.textContent =
        "Oturumun bir dakikadan kısa sürede dolacak. Sürdürmek için yenile.";
    } else {
      banner.hidden = true;
    }
  };
  tick();
  setInterval(tick, 5000);
  const renew = qs("renew-session");
  if (renew) {
    renew.addEventListener("click", async () => {
      const refreshed = await api("/auth/refresh", { method: "POST", body: "{}" });
      if (refreshed.response.ok) {
        rememberSession(refreshed.data);
        banner.hidden = true;
      } else {
        banner.textContent = "Oturum yenilenemedi. Yeniden giriş yap.";
      }
    });
  }
}

async function ensureSession() {
  const token = sessionStorage.getItem("fitnes_access");
  if (token) return true;
  const refreshed = await api("/auth/refresh", { method: "POST", body: "{}" });
  if (!refreshed.response.ok) return false;
  rememberSession(refreshed.data);
  return true;
}

bindPasswordToggle();
startSessionWatch();

const loginForm = qs("login-form");
if (loginForm) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showError("");
    setBusy(loginForm, true);
    const { response, data } = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: qs("email").value,
        password: qs("password").value,
        deviceLabel: "Tarayıcı",
      }),
    });
    setBusy(loginForm, false);
    if (!response.ok) {
      showError(data.error || "Giriş yapılamadı. Bilgileri kontrol edip tekrar dene.");
      const resendBox = qs("verify-resend-box");
      if (resendBox) {
        resendBox.hidden = response.status !== 403;
      }
      return;
    }
    rememberSession(data);
    const role = data.user && data.user.role;
    location.href = role === "COACH" ? "/antrenor" : "/bugun";
  });
}

const verifyResend = qs("verify-resend");
if (verifyResend) {
  verifyResend.addEventListener("click", async () => {
    showError("");
    const emailEl = qs("email");
    const email = emailEl ? emailEl.value.trim() : "";
    if (!email) {
      showError("Önce e-posta adresini yaz.");
      return;
    }
    verifyResend.disabled = true;
    const { data } = await api("/auth/resend-verification", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
    verifyResend.disabled = false;
    if (data.verifyUrl) {
      location.href = data.verifyUrl;
      return;
    }
    showError(
      data.message ||
        "Doğrulama isteği alındı. Kayıtlı ve doğrulanmamış bir hesap varsa yeni bağlantı oluşturulur.",
    );
  });
}

const registerForm = qs("register-form");
if (registerForm) {
  registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showError("");
    setBusy(registerForm, true);
    const { response, data } = await api("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        email: qs("email").value,
        password: qs("password").value,
        displayName: qs("displayName").value || undefined,
      }),
    });
    setBusy(registerForm, false);
    if (!response.ok) {
      showError(data.error || "Kayıt tamamlanamadı. Alanları kontrol et.");
      return;
    }
    qs("form-success").hidden = false;
    qs("form-success").textContent = data.message;
    const submit = registerForm.querySelector("button[type=submit]");
    if (submit) submit.hidden = true;
    if (data.verified) {
      location.href = "/giris";
      return;
    }
    showVerifyLink(data);
  });
}

const verifyBox = qs("verify-box");
if (verifyBox) {
  const token = new URLSearchParams(location.search).get("token") || "";
  api("/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ token }),
  }).then(({ response, data }) => {
    verifyBox.textContent = response.ok
      ? data.message
      : data.error || "Doğrulama bağlantısı geçersiz.";
  });
}

const forgotForm = qs("forgot-form");
if (forgotForm) {
  forgotForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setBusy(forgotForm, true);
    const { data } = await api("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email: qs("email").value }),
    });
    setBusy(forgotForm, false);
    qs("form-success").hidden = false;
    qs("form-success").textContent =
      data.message ||
      "Bu adres kayıtlıysa sıfırlama bağlantısı gönderildi. Gelen kutunu kontrol et.";
  });
}

const resetForm = qs("reset-form");
if (resetForm) {
  resetForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showError("");
    setBusy(resetForm, true);
    const token = new URLSearchParams(location.search).get("token") || "";
    const { response, data } = await api("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, password: qs("password").value }),
    });
    setBusy(resetForm, false);
    if (!response.ok) {
      showError(data.error || "Sıfırlama tamamlanamadı.");
      return;
    }
    qs("form-success").hidden = false;
    qs("form-success").textContent = data.message;
  });
}

const profileBox = qs("profile-box");
if (profileBox) {
  ensureSession().then(async (ok) => {
    if (!ok) {
      location.href = "/giris";
      return;
    }
    const { response, data } = await api("/auth/me");
    if (!response.ok) {
      location.href = "/giris";
      return;
    }
    qs("profile-name").textContent = data.displayName || data.id;
    qs("profile-role").textContent = data.role;
    const adminLink = qs("admin-link");
    if (adminLink) adminLink.hidden = data.role !== "ADMIN";
    const coachLink = qs("coach-link");
    if (coachLink) coachLink.hidden = data.role !== "COACH" && data.role !== "ADMIN";
  });
  const logout = qs("logout");
  if (logout) {
    logout.addEventListener("click", async () => {
      await api("/auth/logout", { method: "POST", body: "{}" });
      sessionStorage.clear();
      location.href = "/giris";
    });
  }
}

const sessionsBox = qs("sessions-box");
if (sessionsBox) {
  const load = async () => {
    const ok = await ensureSession();
    if (!ok) {
      location.href = "/giris";
      return;
    }
    const { response, data } = await api("/auth/sessions");
    const list = qs("session-list");
    list.innerHTML = "";
    if (!response.ok) {
      showError(data.error || "Oturumlar yüklenemedi.");
      return;
    }
    if (!data.sessions.length) {
      qs("sessions-empty").hidden = false;
      return;
    }
    qs("sessions-empty").hidden = true;
    for (const session of data.sessions) {
      const item = document.createElement("li");
      const label = document.createElement("span");
      label.textContent =
        (session.deviceLabel || "Cihaz") + (session.current ? " · bu cihaz" : "");
      item.appendChild(label);
      if (!session.current) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ghost";
        button.textContent = "Kapat";
        button.addEventListener("click", async () => {
          await api("/auth/sessions/" + session.id, { method: "DELETE" });
          load();
        });
        item.appendChild(button);
      }
      list.appendChild(item);
    }
  };
  load();
  const logoutAll = qs("logout-all");
  if (logoutAll) {
    logoutAll.addEventListener("click", async () => {
      await api("/auth/logout-all", { method: "POST", body: "{}" });
      sessionStorage.clear();
      location.href = "/giris";
    });
  }
}
