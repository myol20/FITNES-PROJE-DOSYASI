import { readFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";
import { writeCompressed } from "./compress.ts";

const PUBLIC_DIR = resolve("apps/web/public");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

const ROUTES: Record<string, string> = {
  "/": "/giris.html",
  "/giris": "/giris.html",
  "/kayit": "/kayit.html",
  "/dogrula": "/dogrula.html",
  "/sifre-unuttum": "/sifre-unuttum.html",
  "/sifre-sifirla": "/sifre-sifirla.html",
  "/oturumlar": "/oturumlar.html",
  "/profil": "/profil.html",
  "/olcumler": "/olcumler.html",
  "/beslenme": "/beslenme.html",
  "/analiz": "/analiz.html",
  "/koc": "/koc.html",
  "/akis": "/akis.html",
  "/bildirimler": "/bildirimler.html",
  "/yonetim/moderasyon": "/yonetim-moderasyon.html",
  "/bugun": "/bugun.html",
  "/plan": "/plan.html",
  "/gecmis": "/gecmis.html",
  "/antrenor": "/antrenor.html",
  "/yonetim": "/yonetim.html",
  "/yonetim/audit": "/yonetim-audit.html",
  "/yonetim/ayarlar": "/yonetim-ayarlar.html",
  "/yonetim/katalog": "/yonetim-katalog.html",
  "/yonetim/bakim": "/yonetim-bakim.html",
  "/geri-bildirim": "/geri-bildirim.html",
};

export function serveStatic(
  pathname: string,
  res: ServerResponse,
  options?: { enableHsts?: boolean },
): boolean {
  const mapped =
    ROUTES[pathname] ??
    (pathname.startsWith("/seans/")
      ? "/seans.html"
      : pathname.startsWith("/antrenor/uye/")
        ? "/antrenor-uye.html"
        : pathname);
  const relative = mapped.replace(/^\/+/, "");
  const resolved = resolve(PUBLIC_DIR, relative);
  if (resolved !== PUBLIC_DIR && !resolved.startsWith(PUBLIC_DIR + sep)) {
    return false;
  }
  const ext = extname(resolved);
  const type = TYPES[ext];
  if (!type) {
    return false;
  }
  try {
    const body = readFileSync(resolved);
    const cacheControl =
      ext === ".html" ||
      relative === "sw.js" ||
      relative === "manifest.webmanifest"
        ? "no-cache"
        : "public, max-age=300, stale-while-revalidate=60";
    const headers: Record<string, string> = {
      "Content-Type": type,
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Content-Security-Policy":
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'",
    };
    if (options?.enableHsts) {
      headers["Strict-Transport-Security"] =
        "max-age=31536000; includeSubDomains";
    }
    writeCompressed(res, 200, headers, body);
    return true;
  } catch {
    return false;
  }
}
