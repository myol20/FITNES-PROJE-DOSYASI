import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const PREFIX = "v1.";
const IV_LEN = 12;
const TAG_LEN = 16;
export const DEV_FIELD_KEY = "dev-only-field-encryption-key-32b";

function keyBytes(secret: string): Buffer {
  return createHash("sha256").update(secret, "utf8").digest();
}

function b64url(buf: Buffer): string {
  return buf.toString("base64url");
}

function fromB64url(value: string): Buffer {
  return Buffer.from(value, "base64url");
}

export class FieldCrypto {
  private readonly key: Buffer;

  constructor(secret: string) {
    if (secret.length < 32) {
      throw new Error("DATA_ENCRYPTION_KEY too short");
    }
    this.key = keyBytes(secret);
  }

  encryptText(plain: string): string {
    const iv = randomBytes(IV_LEN);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const encrypted = Buffer.concat([
      cipher.update(plain, "utf8"),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return `${PREFIX}${b64url(iv)}.${b64url(tag)}.${b64url(encrypted)}`;
  }

  decryptText(value: string): string {
    if (!value.startsWith(PREFIX)) {
      return value;
    }
    const parts = value.split(".");
    if (parts.length !== 4 || parts[0] !== "v1") {
      throw new Error("invalid_ciphertext");
    }
    const iv = fromB64url(parts[1] ?? "");
    const tag = fromB64url(parts[2] ?? "");
    const data = fromB64url(parts[3] ?? "");
    if (iv.length !== IV_LEN || tag.length !== TAG_LEN) {
      throw new Error("invalid_ciphertext");
    }
    const decipher = createDecipheriv("aes-256-gcm", this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString(
      "utf8",
    );
  }

  encryptNumber(value: number): string {
    return this.encryptText(String(value));
  }

  decryptNumber(value: unknown): number {
    const plain = this.decryptText(String(value));
    const parsed = Number(plain);
    if (!Number.isFinite(parsed)) {
      throw new Error("invalid_encrypted_number");
    }
    return parsed;
  }

  encryptOptionalNumber(value: number | null): string | null {
    if (value === null) {
      return null;
    }
    return this.encryptNumber(value);
  }

  decryptOptionalNumber(value: unknown): number | null {
    if (value === null || value === undefined) {
      return null;
    }
    return this.decryptNumber(value);
  }

  isCiphertext(value: string): boolean {
    return value.startsWith(PREFIX);
  }
}

export function loadFieldCrypto(options: {
  nodeEnv: string;
  secret: string | undefined;
}): FieldCrypto {
  if (options.secret && options.secret.length >= 32) {
    return new FieldCrypto(options.secret);
  }
  if (options.nodeEnv === "production") {
    throw new Error("DATA_ENCRYPTION_KEY eksik");
  }
  return new FieldCrypto(DEV_FIELD_KEY);
}
