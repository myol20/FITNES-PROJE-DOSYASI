import {
  SOCIAL_MEDIA_MAX_BYTES,
  type SocialMediaMime,
} from "../../../../packages/shared/src/social.ts";

export function detectImageMime(bytes: Buffer): SocialMediaMime | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function mediaSizeOk(size: number): boolean {
  return size > 0 && size <= SOCIAL_MEDIA_MAX_BYTES;
}

const BLOCKED_TERMS = ["küfürornek", "spamlinkspam"];

export function looksLikeAbuse(text: string): boolean {
  const normalized = text.toLocaleLowerCase("tr-TR");
  if (BLOCKED_TERMS.some((term) => normalized.includes(term))) {
    return true;
  }
  const links = normalized.match(/https?:\/\//g);
  return (links?.length ?? 0) >= 3;
}
