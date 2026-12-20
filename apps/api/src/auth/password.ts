import { argon2id, argon2Verify } from "hash-wasm";
import { randomBytes } from "node:crypto";

export type ArgonParams = {
  memorySize: number;
  iterations: number;
  parallelism: number;
};

export const PROD_ARGON: ArgonParams = {
  memorySize: 19456,
  iterations: 2,
  parallelism: 1,
};

export const TEST_ARGON: ArgonParams = {
  memorySize: 4096,
  iterations: 1,
  parallelism: 1,
};

export async function hashPassword(
  password: string,
  params: ArgonParams,
): Promise<string> {
  return argon2id({
    password,
    salt: randomBytes(16),
    parallelism: params.parallelism,
    iterations: params.iterations,
    memorySize: params.memorySize,
    hashLength: 32,
    outputType: "encoded",
  });
}

export async function verifyPassword(
  password: string,
  passwordHash: string,
): Promise<boolean> {
  if (!passwordHash.startsWith("$argon2id$")) {
    return false;
  }
  try {
    return await argon2Verify({ password, hash: passwordHash });
  } catch {
    return false;
  }
}
