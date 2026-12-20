function qs(id) {
  return document.getElementById(id);
}

async function socialApi(path, options = {}) {
  const headers = Object.assign({}, options.headers || {});
  if (!headers["Content-Type"] && !(options.body instanceof Blob) && !(options.body instanceof ArrayBuffer) && !(options.body instanceof Uint8Array)) {
    headers["Content-Type"] = "application/json";
  }
  const token = sessionStorage.getItem("fitnes_access");
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(path, {
    credentials: "include",
    ...options,
    headers,
  });
  const type = response.headers.get("content-type") || "";
  if (type.includes("application/json")) {
    const data = await response.json().catch(() => ({}));
    return { response, data };
  }
  return { response, data: {} };
}

function setOffline() {
  const banner = qs("offline-banner");
  if (!banner) return;
  banner.hidden = navigator.onLine;
}

window.addEventListener("online", setOffline);
window.addEventListener("offline", setOffline);
setOffline();

const VISIBILITY = {
  private: "Yalnızca ben",
  coach: "Antrenörüm",
  members: "Stüdyo üyeleri",
};
const NOTE_LABEL = {
  like: "Paylaşımın beğenildi",
  comment: "Paylaşımına yorum geldi",
  badge: "Yeni rozet kazandın",
  moderation: "Raporun incelendi",
};

const state = {
  me: null,
  cursor: null,
  noteCursor: null,
  pendingDelete: null,
  busy: false,
};

function show(id, on) {
  const el = qs(id);
  if (el) el.hidden = !on;
}

function text(id, value) {
  const el = qs(id);
  if (el) el.textContent = value;
}

async function requireSession() {
  const me = await socialApi("/auth/me");
  if (!me.response.ok) {
    location.href = "/giris";
    return null;
  }
  state.me = me.data;
  return me.data;
}

function privacyLabel(value) {
  return "Gizlilik: " + (VISIBILITY[value] || VISIBILITY.private);
}

async function loadMedia(img, mediaId) {
  const token = sessionStorage.getItem("fitnes_access");
  const response = await fetch("/social/media/" + mediaId, {
    headers: token ? { Authorization: "Bearer " + token } : {},
    credentials: "include",
  });
  if (!response.ok) return;
  const blob = await response.blob();
  img.src = URL.createObjectURL(blob);
}

function renderPost(post) {
  const card = document.createElement("article");
  card.className = "card feed-card";
  card.dataset.id = post.id;

  const head = document.createElement("p");
  head.className = "muted";
  head.textContent = post.authorName + " · " + new Date(post.createdAt).toLocaleString("tr-TR");
  card.appendChild(head);

  const privacy = document.createElement("p");
  privacy.className = "privacy-pill";
  privacy.textContent = privacyLabel(post.visibility);
  card.appendChild(privacy);

  const body = document.createElement("p");
  body.textContent = post.body;
  card.appendChild(body);

  if (post.mediaId) {
    const img = document.createElement("img");
    img.alt = "Paylaşım görseli";
    img.className = "feed-media";
    img.loading = "lazy";
    img.decoding = "async";
    img.width = 640;
    img.height = 360;
    card.appendChild(img);
    void loadMedia(img, post.mediaId);
  }

  const actions = document.createElement("div");
  actions.className = "row feed-actions";

  const like = document.createElement("button");
  like.type = "button";
  like.className = "ghost";
  like.setAttribute("aria-pressed", post.likedByMe ? "true" : "false");
  like.textContent = (post.likedByMe ? "Beğenildi" : "Beğen") + " · " + post.likeCount;
  like.addEventListener("click", () => {
    void toggleLike(post, like);
  });
  actions.appendChild(like);

  const commentBtn = document.createElement("button");
  commentBtn.type = "button";
  commentBtn.className = "ghost";
  commentBtn.textContent = "Yorum · " + post.commentCount;
  actions.appendChild(commentBtn);
  card.appendChild(actions);

  const comments = document.createElement("div");
  comments.hidden = true;
  card.appendChild(comments);
  commentBtn.addEventListener("click", () => {
    comments.hidden = !comments.hidden;
    if (!comments.hidden) void loadComments(post.id, comments);
  });

  if (!post.mine) {
    const report = document.createElement("button");
    report.type = "button";
    report.className = "ghost";
    report.textContent = "Raporla";
    report.addEventListener("click", () => {
      void reportPost(post.id);
    });
    actions.appendChild(report);

    const block = document.createElement("button");
    block.type = "button";
    block.className = "ghost";
    block.textContent = "Engelle";
    block.addEventListener("click", () => {
      void blockUser(post.authorId);
    });
    actions.appendChild(block);
  } else {
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "ghost";
    edit.textContent = "Düzenle";
    edit.addEventListener("click", () => startEdit(post));
    actions.appendChild(edit);
    const del = document.createElement("button");
    del.type = "button";
    del.className = "ghost";
    del.textContent = "Sil";
    del.addEventListener("click", () => confirmDelete(post.id));
    actions.appendChild(del);
  }
  return card;
}

async function toggleLike(post, button) {
  const next = !post.likedByMe;
  post.likedByMe = next;
  post.likeCount += next ? 1 : -1;
  button.setAttribute("aria-pressed", next ? "true" : "false");
  button.textContent = (next ? "Beğenildi" : "Beğen") + " · " + post.likeCount;
  const result = await socialApi("/social/posts/" + post.id + "/like", {
    method: next ? "PUT" : "DELETE",
  });
  if (!result.response.ok) {
    post.likedByMe = !next;
    post.likeCount += next ? -1 : 1;
    button.setAttribute("aria-pressed", post.likedByMe ? "true" : "false");
    button.textContent =
      (post.likedByMe ? "Beğenildi" : "Beğen") + " · " + post.likeCount;
    return;
  }
  post.likeCount = result.data.likeCount;
  post.likedByMe = result.data.liked;
  button.textContent =
    (post.likedByMe ? "Beğenildi" : "Beğen") + " · " + post.likeCount;
}

async function loadComments(postId, box) {
  box.replaceChildren();
  const result = await socialApi("/social/posts/" + postId + "/comments");
  if (!result.response.ok) {
    const err = document.createElement("p");
    err.className = "error";
    err.textContent = result.data.error || "Yorumlar yüklenemedi.";
    box.appendChild(err);
    return;
  }
  const items = result.data.items || [];
  if (items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "Henüz yorum yok.";
    box.appendChild(empty);
  }
  for (const item of items) {
    const row = document.createElement("p");
    row.textContent = item.authorName + ": " + item.body;
    box.appendChild(row);
  }
  const form = document.createElement("form");
  form.className = "stack";
  const input = document.createElement("input");
  input.maxLength = 280;
  input.required = true;
  input.setAttribute("aria-label", "Yorum");
  const send = document.createElement("button");
  send.className = "ghost";
  send.type = "submit";
  send.textContent = "Yorum yaz";
  form.appendChild(input);
  form.appendChild(send);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void (async () => {
      const saved = await socialApi("/social/posts/" + postId + "/comments", {
        method: "POST",
        body: JSON.stringify({ body: input.value }),
      });
      if (saved.response.ok) {
        input.value = "";
        await loadComments(postId, box);
      }
    })();
  });
  box.appendChild(form);
}

async function reportPost(postId) {
  const result = await socialApi("/social/reports", {
    method: "POST",
    body: JSON.stringify({
      targetType: "post",
      targetId: postId,
      reason: "spam",
    }),
  });
  text("feed-error", result.response.ok ? "" : result.data.error || "Rapor gönderilemedi.");
  show("feed-error", !result.response.ok);
  if (result.response.ok) {
    text("form-success", "Rapor alındı.");
    show("form-success", true);
  }
}

async function blockUser(userId) {
  const result = await socialApi("/social/blocks", {
    method: "POST",
    body: JSON.stringify({ userId }),
  });
  if (result.response.ok) {
    await loadFeed(true);
  }
}

function startEdit(post) {
  qs("edit-id").value = post.id;
  qs("post-body").value = post.body;
  qs("post-visibility").value = post.visibility;
  show("cancel-edit", true);
  qs("post-body").focus();
}

function confirmDelete(postId) {
  state.pendingDelete = postId;
  const dialog = qs("delete-dialog");
  if (dialog && dialog.showModal) dialog.showModal();
}

async function loadFeed(reset) {
  if (reset) {
    state.cursor = null;
    const list = qs("feed-list");
    if (list) list.replaceChildren();
  }
  show("feed-loading", true);
  show("feed-error", false);
  show("feed-retry", false);
  const query = state.cursor ? "?cursor=" + encodeURIComponent(state.cursor) : "";
  const result = await socialApi("/social/feed" + query);
  show("feed-loading", false);
  if (!result.response.ok) {
    text("feed-error", result.data.error || "Akış yüklenemedi.");
    show("feed-error", true);
    show("feed-retry", true);
    return;
  }
  const items = result.data.items || [];
  const list = qs("feed-list");
  if (reset && items.length === 0) {
    show("feed-empty", true);
  } else {
    show("feed-empty", false);
  }
  for (const item of items) {
    list.appendChild(renderPost(item));
  }
  state.cursor = result.data.nextCursor;
  show("feed-more", Boolean(state.cursor));
}

async function loadPrefs() {
  const result = await socialApi("/social/preferences");
  if (!result.response.ok) return;
  const box = qs("share-consent");
  if (box) box.checked = Boolean(result.data.shareConsent);
  const badges = result.data.badges || [];
  const list = qs("badge-list");
  const empty = qs("badge-empty");
  if (!list || !empty) return;
  list.replaceChildren();
  if (badges.length === 0) {
    empty.hidden = false;
    list.hidden = true;
    return;
  }
  empty.hidden = true;
  list.hidden = false;
  for (const badge of badges) {
    const li = document.createElement("li");
    li.textContent = badge;
    list.appendChild(li);
  }
}

async function bootFeed() {
  const me = await requireSession();
  if (!me) return;
  const visibility = qs("post-visibility");
  const hint = qs("privacy-hint");
  if (visibility && hint) {
    const sync = () => {
      hint.textContent = privacyLabel(visibility.value);
    };
    visibility.addEventListener("change", sync);
    sync();
  }
  await loadPrefs();
  await loadFeed(true);

  qs("save-consent")?.addEventListener("click", () => {
    void (async () => {
      const result = await socialApi("/social/preferences", {
        method: "PATCH",
        body: JSON.stringify({ shareConsent: qs("share-consent").checked }),
      });
      show("consent-error", !result.response.ok);
      text("consent-error", result.data.error || "");
      show("consent-success", result.response.ok);
      text("consent-success", result.response.ok ? "Rıza kaydedildi." : "");
    })();
  });

  qs("feed-retry")?.addEventListener("click", () => {
    void loadFeed(true);
  });
  qs("feed-more")?.addEventListener("click", () => {
    void loadFeed(false);
  });
  qs("cancel-edit")?.addEventListener("click", () => {
    qs("edit-id").value = "";
    qs("post-form").reset();
    show("cancel-edit", false);
  });
  qs("delete-dialog")?.addEventListener("close", () => {
    const dialog = qs("delete-dialog");
    if (dialog.returnValue !== "ok" || !state.pendingDelete) return;
    void (async () => {
      await socialApi("/social/posts/" + state.pendingDelete, { method: "DELETE" });
      state.pendingDelete = null;
      await loadFeed(true);
    })();
  });

  qs("post-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (state.busy) return;
    state.busy = true;
    void (async () => {
      try {
        show("form-error", false);
        show("form-success", false);
        const editId = qs("edit-id").value;
        const visibility = qs("post-visibility").value;
        const payload = {
          body: qs("post-body").value,
          visibility,
          consent: visibility === "private" ? undefined : true,
        };
        if (editId) {
          const updated = await socialApi("/social/posts/" + editId, {
            method: "PATCH",
            body: JSON.stringify(payload),
          });
          if (!updated.response.ok) {
            text("form-error", updated.data.error || "Paylaşım güncellenemedi.");
            show("form-error", true);
            return;
          }
        } else {
          let mediaId;
          const file = qs("post-media").files[0];
          if (file) {
            const uploaded = await socialApi("/social/media", {
              method: "POST",
              headers: { "Content-Type": file.type },
              body: file,
            });
            if (!uploaded.response.ok) {
              text("form-error", uploaded.data.error || "Görsel yüklenemedi.");
              show("form-error", true);
              return;
            }
            mediaId = uploaded.data.id;
          }
          const kind = qs("post-kind").value;
          const created = await socialApi("/social/posts", {
            method: "POST",
            body: JSON.stringify({
              ...payload,
              kind,
              mediaId,
              sessionId: qs("session-id").value || undefined,
              badgeKey: qs("badge-key").value || undefined,
              idempotencyKey: crypto.randomUUID(),
            }),
          });
          if (!created.response.ok) {
            text("form-error", created.data.error || "Paylaşım kaydedilemedi.");
            show("form-error", true);
            return;
          }
        }
        qs("post-form").reset();
        qs("edit-id").value = "";
        show("cancel-edit", false);
        text("form-success", "Paylaşım kaydedildi.");
        show("form-success", true);
        await loadPrefs();
        await loadFeed(true);
      } finally {
        state.busy = false;
      }
    })();
  });
}

async function loadNotes(reset) {
  if (reset) {
    state.noteCursor = null;
    qs("note-list")?.replaceChildren();
  }
  show("note-loading", true);
  show("note-error", false);
  const query = state.noteCursor
    ? "?cursor=" + encodeURIComponent(state.noteCursor)
    : "";
  const result = await socialApi("/social/notifications" + query);
  show("note-loading", false);
  if (!result.response.ok) {
    text("note-error", result.data.error || "Bildirimler yüklenemedi.");
    show("note-error", true);
    show("note-retry", true);
    return;
  }
  text("unread-label", "Okunmamış: " + (result.data.unreadCount || 0));
  const items = result.data.items || [];
  const list = qs("note-list");
  if (reset && items.length === 0) {
    show("note-empty", true);
    show("note-list", false);
  } else {
    show("note-empty", false);
    show("note-list", true);
  }
  for (const item of items) {
    const li = document.createElement("li");
    li.textContent =
      (NOTE_LABEL[item.type] || "Bildirim") +
      " · " +
      new Date(item.createdAt).toLocaleString("tr-TR");
    list.appendChild(li);
  }
  state.noteCursor = result.data.nextCursor;
  show("note-more", Boolean(state.noteCursor));
}

async function bootNotes() {
  const me = await requireSession();
  if (!me) return;
  await loadNotes(true);
  qs("note-retry")?.addEventListener("click", () => {
    void loadNotes(true);
  });
  qs("note-more")?.addEventListener("click", () => {
    void loadNotes(false);
  });
  qs("mark-read")?.addEventListener("click", () => {
    void (async () => {
      await socialApi("/social/notifications/read", { method: "POST" });
      await loadNotes(true);
    })();
  });
}

async function loadModeration() {
  show("mod-loading", true);
  const result = await socialApi("/admin/moderation");
  show("mod-loading", false);
  if (!result.response.ok) {
    text("mod-error", result.data.error || "Kuyruk yüklenemedi.");
    show("mod-error", true);
    show("mod-retry", true);
    return;
  }
  const items = result.data.items || [];
  const list = qs("mod-list");
  list.replaceChildren();
  if (items.length === 0) {
    show("mod-empty", true);
    show("mod-list", false);
    return;
  }
  show("mod-empty", false);
  show("mod-list", true);
  for (const item of items) {
    const li = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = item.targetType + " · " + item.reason;
    li.appendChild(label);
    const hide = document.createElement("button");
    hide.type = "button";
    hide.className = "ghost";
    hide.textContent = "Gizle";
    hide.addEventListener("click", () => {
      void resolveReport(item.id, "hide");
    });
    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.className = "ghost";
    dismiss.textContent = "Reddet";
    dismiss.addEventListener("click", () => {
      void resolveReport(item.id, "dismiss");
    });
    li.appendChild(hide);
    li.appendChild(dismiss);
    list.appendChild(li);
  }
}

async function resolveReport(id, action) {
  await socialApi("/admin/moderation/" + id, {
    method: "POST",
    body: JSON.stringify({ action }),
  });
  await loadModeration();
}

async function bootModeration() {
  const me = await requireSession();
  if (!me) return;
  if (me.role !== "ADMIN") {
    location.href = "/profil";
    return;
  }
  await loadModeration();
  qs("mod-retry")?.addEventListener("click", () => {
    void loadModeration();
  });
}

if (qs("post-form")) {
  void bootFeed();
} else if (qs("note-list")) {
  void bootNotes();
} else if (qs("mod-list")) {
  void bootModeration();
}
