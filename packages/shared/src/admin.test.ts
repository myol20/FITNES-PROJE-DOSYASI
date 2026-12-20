import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  adminCreateUserSchema,
  adminSettingsSchema,
  adminUpdateUserSchema,
  adminUserListQuerySchema,
} from "./admin.ts";

describe("admin şemaları", () => {
  it("liste sorgusunda üst limiti 50 ile keser", () => {
    const parsed = adminUserListQuerySchema.parse({ limit: "20" });
    assert.equal(parsed.limit, 20);
    assert.equal(
      adminUserListQuerySchema.safeParse({ limit: "80" }).success,
      false,
    );
  });

  it("kısa parola ve boş güncellemeyi reddeder", () => {
    assert.equal(
      adminCreateUserSchema.safeParse({
        email: "yeni@example.test",
        password: "kisa1",
      }).success,
      false,
    );
    assert.equal(adminUpdateUserSchema.safeParse({}).success, false);
    assert.equal(adminSettingsSchema.safeParse({}).success, false);
  });
});
