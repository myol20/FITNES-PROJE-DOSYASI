import { hashPassword, TEST_ARGON } from "./auth/password.ts";
import type { Db } from "./db.ts";

export const DEMO_LOGIN_PASSWORD = "GucluParola1";

const DEMO_EMAILS = [
  "admin@example.test",
  "coach@example.test",
  "member@example.test",
] as const;

export async function applyDemoLoginHashes(db: Db): Promise<void> {
  const passwordHash = await hashPassword(DEMO_LOGIN_PASSWORD, TEST_ARGON);
  for (const email of DEMO_EMAILS) {
    await db.query(
      `UPDATE "User"
       SET "passwordHash" = $1, "emailVerifiedAt" = COALESCE("emailVerifiedAt", CURRENT_TIMESTAMP)
       WHERE "email" = $2`,
      [passwordHash, email],
    );
  }
}
