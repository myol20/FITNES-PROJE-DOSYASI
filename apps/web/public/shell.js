const ROLE_LABELS = {
  MEMBER: "Üye",
  COACH: "Antrenör",
  ADMIN: "Yönetici",
};

const MENU_GROUPS = [
  {
    id: "ana",
    label: "Ana",
    items: [
      { href: "/bugun", label: "Bugün", roles: ["MEMBER", "COACH", "ADMIN"] },
      { href: "/plan", label: "Plan", roles: ["MEMBER", "COACH", "ADMIN"] },
      { href: "/gecmis", label: "Geçmiş", roles: ["MEMBER", "COACH", "ADMIN"] },
      {
        href: "/yonetim/katalog",
        label: "Egzersiz Kataloğu",
        roles: ["ADMIN"],
      },
      {
        label: "Egzersiz Kataloğu",
        soon: true,
        roles: ["MEMBER", "COACH"],
      },
      {
        href: "/olcumler",
        label: "Ölçüm & Grafikler",
        roles: ["MEMBER", "COACH", "ADMIN"],
      },
      {
        href: "/analiz",
        label: "Öneri Motoru",
        roles: ["MEMBER", "COACH", "ADMIN"],
      },
      { href: "/koc", label: "Koç", roles: ["MEMBER", "COACH", "ADMIN"] },
      { href: "/antrenor", label: "Antrenör paneli", roles: ["COACH", "ADMIN"] },
    ],
  },
  {
    id: "saglik",
    label: "Sağlık & Topluluk",
    items: [
      {
        href: "/beslenme",
        label: "Beslenme & Su",
        roles: ["MEMBER", "COACH", "ADMIN"],
      },
      {
        href: "/akis",
        label: "Topluluk Akışı",
        roles: ["MEMBER", "COACH", "ADMIN"],
      },
      {
        href: "/akis",
        label: "Rozetler",
        roles: ["MEMBER", "COACH", "ADMIN"],
      },
      {
        href: "/bildirimler",
        label: "Bildirimler",
        roles: ["MEMBER", "COACH", "ADMIN"],
      },
    ],
  },
  {
    id: "yonetim",
    label: "Yönetim & Sistem",
    roles: ["ADMIN"],
    items: [
      { href: "/yonetim", label: "Admin & Denetim", roles: ["ADMIN"] },
      { label: "Yol Haritası", soon: true, roles: ["ADMIN"] },
      { href: "/yonetim/audit", label: "Denetim kaydı", roles: ["ADMIN"] },
    ],
  },
  {
    id: "hesap",
    label: "Hesap",
    items: [
      { href: "/profil", label: "Profil", roles: ["MEMBER", "COACH", "ADMIN"] },
      {
        href: "/oturumlar",
        label: "Oturumlar",
        roles: ["MEMBER", "COACH", "ADMIN"],
      },
      {
        href: "/geri-bildirim",
        label: "Geri bildirim",
        roles: ["MEMBER", "COACH", "ADMIN"],
      },
    ],
  },
];

function shellApi(path, options) {
  const headers = Object.assign(
    { "Content-Type": "application/json" },
    (options && options.headers) || {},
  );
  const token = sessionStorage.getItem("fitnes_access");
  if (token) headers.Authorization = "Bearer " + token;
  return fetch(path, {
    credentials: "include",
    ...(options || {}),
    headers,
  }).then(async (response) => {
    const data = await response.json().catch(() => ({}));
    return { response, data };
  });
}

async function ensureShellSession() {
  const token = sessionStorage.getItem("fitnes_access");
  if (token) return true;
  const refreshed = await shellApi("/auth/refresh", {
    method: "POST",
    body: "{}",
  });
  if (!refreshed.response.ok) return false;
  if (refreshed.data.accessToken) {
    sessionStorage.setItem("fitnes_access", refreshed.data.accessToken);
  }
  return true;
}

function roleLabel(role) {
  return ROLE_LABELS[role] || role || "";
}

function pathMatches(href) {
  const path = location.pathname;
  if (href === "/yonetim") {
    return path === "/yonetim";
  }
  if (href === "/akis") {
    return path === "/akis";
  }
  return path === href || path.startsWith(href + "/");
}

function itemVisible(item, role) {
  return !item.roles || item.roles.includes(role);
}

function pageTitle() {
  const heading = document.querySelector("main h1");
  if (heading && heading.textContent) return heading.textContent.trim();
  const raw = document.title.split("·")[0];
  return raw ? raw.trim() : "Fitnes";
}

function buildNav(role) {
  const nav = document.createElement("nav");
  nav.className = "app-nav";
  nav.setAttribute("aria-label", "Uygulama");
  for (const group of MENU_GROUPS) {
    if (group.roles && !group.roles.includes(role)) continue;
    const visible = group.items.filter((item) => itemVisible(item, role));
    if (!visible.length) continue;
    const section = document.createElement("div");
    section.className = "app-nav-group";
    const label = document.createElement("p");
    label.className = "app-nav-label";
    label.textContent = group.label;
    section.appendChild(label);
    for (const item of visible) {
      if (item.soon) {
        const soon = document.createElement("span");
        soon.className = "app-nav-soon";
        const text = document.createElement("span");
        text.textContent = item.label;
        const pill = document.createElement("span");
        pill.className = "app-soon-pill";
        pill.textContent = "Yakında";
        soon.appendChild(text);
        soon.appendChild(pill);
        section.appendChild(soon);
        continue;
      }
      const link = document.createElement("a");
      link.href = item.href;
      link.textContent = item.label;
      if (pathMatches(item.href)) {
        link.classList.add("is-active");
        link.setAttribute("aria-current", "page");
      }
      section.appendChild(link);
    }
    nav.appendChild(section);
  }
  return nav;
}

function setNavOpen(open) {
  document.body.classList.toggle("nav-open", open);
  const toggle = document.getElementById("app-menu-toggle");
  if (toggle) toggle.setAttribute("aria-expanded", open ? "true" : "false");
}

function mountShell() {
  const main = document.querySelector("main");
  if (!main || document.body.classList.contains("app-shell")) return;

  document.body.classList.add("app-shell");

  const sidebar = document.createElement("aside");
  sidebar.id = "app-sidebar";
  sidebar.className = "app-sidebar";

  const brand = document.createElement("a");
  brand.className = "app-brand";
  brand.href = "/bugun";
  const mark = document.createElement("span");
  mark.className = "app-brand-mark";
  mark.textContent = "FP";
  const brandText = document.createElement("span");
  const brandName = document.createElement("strong");
  brandName.textContent = "Fitnes";
  const brandSub = document.createElement("span");
  brandSub.className = "muted";
  brandSub.textContent = "0.14.0 · tam sistem";
  brandText.appendChild(brandName);
  brandText.appendChild(brandSub);
  brand.appendChild(mark);
  brand.appendChild(brandText);
  sidebar.appendChild(brand);

  const navHost = document.createElement("div");
  navHost.id = "app-nav-host";
  sidebar.appendChild(navHost);

  const userCard = document.createElement("a");
  userCard.className = "app-user";
  userCard.href = "/profil";
  const userName = document.createElement("strong");
  userName.id = "app-user-name";
  userName.textContent = "Hesap";
  const userRole = document.createElement("span");
  userRole.id = "app-user-role";
  userRole.className = "muted";
  userRole.textContent = "";
  userCard.appendChild(userName);
  userCard.appendChild(userRole);
  sidebar.appendChild(userCard);

  const content = document.createElement("div");
  content.className = "app-content";

  const top = document.createElement("header");
  top.className = "app-top";

  const toggle = document.createElement("button");
  toggle.id = "app-menu-toggle";
  toggle.className = "app-menu-toggle";
  toggle.type = "button";
  toggle.setAttribute("aria-controls", "app-sidebar");
  toggle.setAttribute("aria-expanded", "false");
  toggle.textContent = "Menü";

  const title = document.createElement("p");
  title.className = "app-top-title";
  title.textContent = pageTitle();

  const meta = document.createElement("div");
  meta.className = "app-top-meta";

  const version = document.createElement("span");
  version.className = "app-version";
  version.textContent = "0.14.0";

  const roleBadge = document.createElement("span");
  roleBadge.id = "app-role-badge";
  roleBadge.className = "app-role";
  roleBadge.textContent = "";

  const unit = document.createElement("span");
  unit.className = "app-unit";
  unit.textContent = "METRIC";

  const ai = document.createElement("a");
  ai.className = "app-ai";
  ai.href = "/koc";
  ai.textContent = "AI Asistan";

  meta.appendChild(version);
  meta.appendChild(roleBadge);
  meta.appendChild(unit);
  meta.appendChild(ai);

  top.appendChild(toggle);
  top.appendChild(title);
  top.appendChild(meta);

  const backdrop = document.createElement("button");
  backdrop.className = "app-nav-backdrop";
  backdrop.type = "button";
  backdrop.setAttribute("aria-label", "Menüyü kapat");

  document.body.insertBefore(sidebar, main);
  document.body.insertBefore(content, main);
  document.body.insertBefore(backdrop, content);
  content.appendChild(top);
  content.appendChild(main);

  toggle.addEventListener("click", () => {
    setNavOpen(!document.body.classList.contains("nav-open"));
  });
  backdrop.addEventListener("click", () => setNavOpen(false));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setNavOpen(false);
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 860) setNavOpen(false);
  });

  navHost.appendChild(buildNav(""));
}

async function fillShellUser() {
  const ok = await ensureShellSession();
  if (!ok) return;
  const me = await shellApi("/auth/me");
  if (!me.response.ok) return;
  const role = me.data.role || "";
  const name = me.data.displayName || me.data.id || "Hesap";
  const nameEl = document.getElementById("app-user-name");
  const roleEl = document.getElementById("app-user-role");
  const badge = document.getElementById("app-role-badge");
  if (nameEl) nameEl.textContent = name;
  if (roleEl) roleEl.textContent = roleLabel(role);
  if (badge) badge.textContent = roleLabel(role);
  const host = document.getElementById("app-nav-host");
  if (host) {
    host.replaceChildren(buildNav(role));
  }
}

mountShell();
fillShellUser();
