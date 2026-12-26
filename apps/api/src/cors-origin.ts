const PRIVATE_V4 =
  /^(10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2})$/;

function originPort(url: URL): number {
  if (url.port) {
    return Number(url.port);
  }
  return url.protocol === "https:" ? 443 : 80;
}

function isPrivateHostname(hostname: string): boolean {
  if (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1"
  ) {
    return true;
  }
  return PRIVATE_V4.test(hostname);
}

export function isAllowedCorsOrigin(
  origin: string,
  allowedOrigins: string[],
  options: { nodeEnv: string; port: number },
): boolean {
  if (allowedOrigins.includes(origin)) {
    return true;
  }
  if (options.nodeEnv !== "development") {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:") {
    return false;
  }
  if (originPort(parsed) !== options.port) {
    return false;
  }
  return isPrivateHostname(parsed.hostname);
}
