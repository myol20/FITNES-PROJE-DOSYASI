import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const base = process.env.SMOKE_BASE_URL ?? "https://127.0.0.1:8443";
const outbox = process.env.MAIL_OUTBOX ?? ".mail-outbox";

type Json = Record<string, unknown>;

async function request(
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; body: Json; headers: Headers }> {
  const response = await fetch(base + path, init);
  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json")
    ? ((await response.json()) as Json)
    : {};
  return { status: response.status, body, headers: response.headers };
}

function latestMailToken(): string {
  const files = readdirSync(outbox)
    .filter((name) => name.endsWith(".txt"))
    .sort();
  const last = files.at(-1);
  if (!last) {
    throw new Error("doğrulama postası yok");
  }
  const text = readFileSync(join(outbox, last), "utf8");
  const match = text.match(/token=([^&\s]+)/);
  if (!match?.[1]) {
    throw new Error("token yok");
  }
  return decodeURIComponent(match[1]);
}

const health = await request("/health");
if (health.status !== 200) {
  throw new Error("health başarısız");
}
if (!health.headers.get("strict-transport-security")) {
  throw new Error("HSTS yok");
}

const ready = await request("/health/ready");
if (ready.status !== 200) {
  throw new Error("ready başarısız");
}

const loginPage = await fetch(base + "/giris", {
  headers: { "Accept-Encoding": "gzip" },
});
if (loginPage.status !== 200) {
  throw new Error("giriş sayfası yok");
}

const email = `smoke-${Date.now()}@example.test`;
const password = "GucluParola1";
const registered = await request("/auth/register", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password }),
});
if (registered.status !== 201) {
  throw new Error(`kayıt ${registered.status}`);
}

const verified = await request("/auth/verify-email", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ token: latestMailToken() }),
});
if (verified.status !== 200) {
  throw new Error("doğrulama başarısız");
}

const login = await request("/auth/login", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password }),
});
if (login.status !== 200) {
  throw new Error("giriş başarısız");
}
const token = String(login.body.accessToken);
const auth = {
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
};

const measured = await request("/measurements", {
  method: "POST",
  headers: auth,
  body: JSON.stringify({ weightKg: 72.4 }),
});
if (measured.status !== 201) {
  throw new Error("ölçüm başarısız");
}

const today = await request("/plans/today", { headers: auth });
if (today.status !== 200) {
  throw new Error("bugün planı başarısız");
}

const meal = await request("/nutrition/quick", {
  method: "POST",
  headers: auth,
  body: JSON.stringify({ preset: "water" }),
});
if (meal.status !== 201 && meal.status !== 200) {
  throw new Error(`beslenme ${meal.status}`);
}

process.stdout.write(
  `${JSON.stringify({
    ok: true,
    health: health.status,
    ready: ready.status,
    https: base.startsWith("https://"),
  })}\n`,
);
