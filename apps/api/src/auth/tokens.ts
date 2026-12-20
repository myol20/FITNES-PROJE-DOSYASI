import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { isRole, type Role } from "../../../../packages/shared/src/auth.ts";

export type AccessClaims = {
  sub: string;
  role: Role;
  sid: string;
  exp: number;
  iat: number;
};

function b64url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input) : input;
  return buf.toString("base64url");
}

function signPart(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function createRawToken(): string {
  return randomBytes(32).toString("base64url");
}

export function signAccessToken(
  claims: Omit<AccessClaims, "iat" | "exp">,
  secret: string,
  ttlSec: number,
  nowSec = Math.floor(Date.now() / 1000),
): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload: AccessClaims = {
    ...claims,
    iat: nowSec,
    exp: nowSec + ttlSec,
  };
  const body = `${header}.${b64url(JSON.stringify(payload))}`;
  return `${body}.${signPart(body, secret)}`;
}

export function verifyAccessToken(
  token: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): AccessClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  const [header, payload, signature] = parts;
  if (!header || !payload || !signature) {
    return null;
  }
  const expected = signPart(`${header}.${payload}`, secret);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    );
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    if (
      typeof record.sub !== "string" ||
      typeof record.role !== "string" ||
      typeof record.sid !== "string" ||
      typeof record.exp !== "number" ||
      typeof record.iat !== "number" ||
      !isRole(record.role)
    ) {
      return null;
    }
    if (record.exp <= nowSec) {
      return null;
    }
    return {
      sub: record.sub,
      role: record.role,
      sid: record.sid,
      exp: record.exp,
      iat: record.iat,
    };
  } catch {
    return null;
  }
}
