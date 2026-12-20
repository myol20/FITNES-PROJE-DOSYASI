import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import type { IncomingMessage, ServerResponse } from "node:http";

const MIN_BYTES = 256;
const acceptByResponse = new WeakMap<ServerResponse, string>();

export function rememberAcceptEncoding(
  req: IncomingMessage,
  res: ServerResponse,
): void {
  const header = req.headers["accept-encoding"];
  acceptByResponse.set(res, typeof header === "string" ? header : "");
}

export function encodeBody(
  acceptEncoding: string,
  body: Buffer,
): { body: Buffer; encoding?: "br" | "gzip" } {
  if (body.length < MIN_BYTES) {
    return { body };
  }
  const accepted = acceptEncoding.toLowerCase();
  if (accepted.includes("br")) {
    return {
      body: brotliCompressSync(body, {
        params: { [constants.BROTLI_PARAM_QUALITY]: 4 },
      }),
      encoding: "br",
    };
  }
  if (accepted.includes("gzip")) {
    return { body: gzipSync(body), encoding: "gzip" };
  }
  return { body };
}

export function writeCompressed(
  res: ServerResponse,
  status: number,
  headers: Record<string, string>,
  body: Buffer | string,
): void {
  const raw = typeof body === "string" ? Buffer.from(body, "utf8") : body;
  const encoded = encodeBody(acceptByResponse.get(res) ?? "", raw);
  const nextHeaders: Record<string, string> = {
    ...headers,
    Vary: headers.Vary ? `${headers.Vary}, Accept-Encoding` : "Accept-Encoding",
  };
  if (encoded.encoding) {
    nextHeaders["Content-Encoding"] = encoded.encoding;
  }
  res.writeHead(status, nextHeaders);
  res.end(encoded.body);
}
