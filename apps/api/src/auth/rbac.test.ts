import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { openPglite } from "../db.ts";
import { applyMigrations, applySeed } from "../migrate.ts";
import { canAccessMember, canWriteMemberResource, hasRole } from "./rbac.ts";

const MEMBER_ID = "33333333-3333-3333-3333-333333333333";
const COACH_ID = "22222222-2222-2222-2222-222222222222";
const ADMIN_ID = "11111111-1111-1111-1111-111111111111";
const OTHER_ID = "99999999-9999-9999-9999-999999999999";

describe("rbac ve idor", () => {
  it("rol ve kaynak sahipliğini ayırır", async () => {
    const db = await openPglite();
    await applyMigrations(db);
    await applySeed(db);

    assert.equal(
      hasRole({ id: MEMBER_ID, role: "MEMBER", sessionId: "s" }, ["ADMIN"]),
      false,
    );
    assert.equal(
      await canAccessMember(
        db,
        { id: MEMBER_ID, role: "MEMBER", sessionId: "s" },
        MEMBER_ID,
      ),
      true,
    );
    assert.equal(
      await canAccessMember(
        db,
        { id: MEMBER_ID, role: "MEMBER", sessionId: "s" },
        OTHER_ID,
      ),
      false,
    );
    assert.equal(
      await canAccessMember(
        db,
        { id: COACH_ID, role: "COACH", sessionId: "s" },
        MEMBER_ID,
      ),
      true,
    );
    assert.equal(
      await canAccessMember(
        db,
        { id: ADMIN_ID, role: "ADMIN", sessionId: "s" },
        MEMBER_ID,
      ),
      true,
    );
    assert.equal(
      canWriteMemberResource(
        { id: COACH_ID, role: "COACH", sessionId: "s" },
        MEMBER_ID,
      ),
      false,
    );
    await db.close();
  });
});
