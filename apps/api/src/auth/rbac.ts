import type { Role } from "../../../../packages/shared/src/auth.ts";
import type { Db } from "../db.ts";

export type Actor = {
  id: string;
  role: Role;
  sessionId: string;
};

export function hasRole(actor: Actor, allowed: readonly Role[]): boolean {
  return allowed.includes(actor.role);
}

export async function canAccessMember(
  db: Db,
  actor: Actor,
  memberId: string,
): Promise<boolean> {
  if (actor.role === "ADMIN") {
    return true;
  }
  if (actor.id === memberId) {
    return true;
  }
  if (actor.role !== "COACH") {
    return false;
  }
  const rows = await db.query<{ id: string }>(
    `SELECT "id" FROM "CoachAssignment"
     WHERE "coachId" = $1 AND "memberId" = $2
     LIMIT 1`,
    [actor.id, memberId],
  );
  return rows.length > 0;
}

export function canWriteMemberResource(
  actor: Actor,
  memberId: string,
): boolean {
  return actor.role === "ADMIN" || actor.id === memberId;
}

export async function canWritePlan(
  db: Db,
  actor: Actor,
  memberId: string,
): Promise<boolean> {
  if (actor.role === "ADMIN") {
    return true;
  }
  if (actor.role !== "COACH") {
    return false;
  }
  return canAccessMember(db, actor, memberId);
}
