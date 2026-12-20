import { randomUUID } from "node:crypto";
import {
  defaultNutritionPreferences,
  gramsToDisplay,
  kcalToDisplay,
  localDateInZone,
  localHourInZone,
  NUTRITION_ESTIMATE_WARNING,
  NUTRITION_QUICK_PRESET_VALUES,
  nutritionCreateSchema,
  nutritionDayQuerySchema,
  nutritionIdSchema,
  nutritionListQuerySchema,
  nutritionPreferenceQuerySchema,
  nutritionPreferenceSaveSchema,
  nutritionPreferenceSchema,
  nutritionQuickSchema,
  nutritionUpdateSchema,
  type NutritionAmountUnit,
  type NutritionEnergyUnit,
  type NutritionMassUnit,
  type NutritionPreferenceInput,
  type NutritionSource,
} from "../../../../packages/shared/src/nutrition.ts";
import type { AuthResult } from "../auth/service.ts";
import {
  canAccessMember,
  canWriteMemberResource,
  type Actor,
} from "../auth/rbac.ts";
import { FieldCrypto, loadFieldCrypto } from "../crypto/fields.ts";
import type { Db } from "../db.ts";
import { logInfo } from "../log.ts";
import {
  asDateOnly,
  asNumber,
  decodeNutritionCursor,
  encodeNutritionCursor,
  toIso,
} from "./cursor.ts";

const FUTURE_SKEW_MS = 60_000;
const MAX_RANGE_DAYS = 366;
const DAY_ENTRY_LIMIT = 50;
const DAY_TOTAL_LIMIT = 500;
const RECOMPUTE_LIMIT = 2000;

export type NutritionRecord = {
  id: string;
  memberId: string;
  loggedAt: string;
  localDate: string;
  name: string;
  amount: number;
  amountUnit: NutritionAmountUnit;
  energyKcal: number;
  proteinG: number | null;
  carbG: number | null;
  fatG: number | null;
  source: NutritionSource;
};

export type NutritionTotals = {
  energyKcal: number;
  proteinG: number;
  carbG: number;
  fatG: number;
  entryCount: number;
  estimateCount: number;
  macrosIncomplete: boolean;
};

export type NutritionDisplayTotals = {
  energy: number;
  energyUnit: NutritionEnergyUnit;
  protein: number;
  carb: number;
  fat: number;
  massUnit: NutritionMassUnit;
};

type MemberRow = { id: string; displayName: string | null };

type EntryRow = {
  id: string;
  memberId: string;
  loggedAt: Date | string;
  localDate: Date | string;
  name: string;
  amount: unknown;
  amountUnit: string;
  energyKcal: unknown;
  proteinG: unknown;
  carbG: unknown;
  fatG: unknown;
  source: string;
};

type PreferenceRow = {
  calorieGoalKcal: unknown;
  proteinGoalG: unknown;
  carbGoalG: unknown;
  fatGoalG: unknown;
  energyUnit: string;
  massUnit: string;
  timeZone: string;
  reminderEnabled: unknown;
  reminderHour: unknown;
};

function deny(status: number, error: string): AuthResult<never> {
  return { ok: false, status, error };
}

function asBool(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}

function asOptionalNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  return asNumber(value);
}

function parseLoggedAt(raw: string | undefined): Date | AuthResult<never> {
  const value = raw ? new Date(raw) : new Date();
  if (Number.isNaN(value.getTime())) {
    return deny(400, "Kayıt tarihi geçersiz.");
  }
  if (value.getTime() > Date.now() + FUTURE_SKEW_MS) {
    return deny(400, "Kayıt tarihi gelecekte olamaz.");
  }
  return value;
}

function isAmountUnit(value: string): value is NutritionAmountUnit {
  return (
    value === "g" || value === "ml" || value === "serving" || value === "oz"
  );
}

function isSource(value: string): value is NutritionSource {
  return value === "manual" || value === "estimate";
}

function toRecord(row: EntryRow): NutritionRecord {
  if (!isAmountUnit(row.amountUnit) || !isSource(row.source)) {
    throw new Error("invalid_nutrition_row");
  }
  return {
    id: row.id,
    memberId: row.memberId,
    loggedAt: toIso(row.loggedAt),
    localDate: asDateOnly(row.localDate),
    name: row.name,
    amount: asNumber(row.amount),
    amountUnit: row.amountUnit,
    energyKcal: asNumber(row.energyKcal),
    proteinG: asOptionalNumber(row.proteinG),
    carbG: asOptionalNumber(row.carbG),
    fatG: asOptionalNumber(row.fatG),
    source: row.source,
  };
}

function toPreference(
  row: PreferenceRow | undefined,
): NutritionPreferenceInput {
  const fallback = defaultNutritionPreferences();
  if (!row) {
    return fallback;
  }
  const parsed = nutritionPreferenceSchema.safeParse({
    calorieGoalKcal:
      row.calorieGoalKcal === null ? null : asNumber(row.calorieGoalKcal),
    proteinGoalG: row.proteinGoalG === null ? null : asNumber(row.proteinGoalG),
    carbGoalG: row.carbGoalG === null ? null : asNumber(row.carbGoalG),
    fatGoalG: row.fatGoalG === null ? null : asNumber(row.fatGoalG),
    energyUnit: row.energyUnit,
    massUnit: row.massUnit,
    timeZone: row.timeZone,
    reminderEnabled: asBool(row.reminderEnabled),
    reminderHour: asNumber(row.reminderHour),
  });
  return parsed.success ? parsed.data : fallback;
}

function emptyTotals(): NutritionTotals {
  return {
    energyKcal: 0,
    proteinG: 0,
    carbG: 0,
    fatG: 0,
    entryCount: 0,
    estimateCount: 0,
    macrosIncomplete: false,
  };
}

function toDisplay(
  totals: NutritionTotals,
  prefs: NutritionPreferenceInput,
): NutritionDisplayTotals {
  return {
    energy: kcalToDisplay(totals.energyKcal, prefs.energyUnit),
    energyUnit: prefs.energyUnit,
    protein: gramsToDisplay(totals.proteinG, prefs.massUnit),
    carb: gramsToDisplay(totals.carbG, prefs.massUnit),
    fat: gramsToDisplay(totals.fatG, prefs.massUnit),
    massUnit: prefs.massUnit,
  };
}

function daysBetween(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00.000Z`);
  const end = Date.parse(`${to}T00:00:00.000Z`);
  return Math.ceil((end - start) / 86_400_000);
}

export class NutritionService {
  private readonly db: Db;
  private readonly crypto: FieldCrypto;
  private activityHook: ((userId: string) => Promise<void>) | null = null;

  constructor(
    db: Db,
    crypto = loadFieldCrypto({
      nodeEnv: process.env.NODE_ENV ?? "development",
      secret: process.env.DATA_ENCRYPTION_KEY,
    }),
  ) {
    this.db = db;
    this.crypto = crypto;
  }

  private openEntry(row: EntryRow): EntryRow {
    return {
      ...row,
      energyKcal: this.crypto.decryptNumber(row.energyKcal),
      proteinG: this.crypto.decryptOptionalNumber(row.proteinG),
      carbG: this.crypto.decryptOptionalNumber(row.carbG),
      fatG: this.crypto.decryptOptionalNumber(row.fatG),
    };
  }

  setActivityHook(hook: (userId: string) => Promise<void>): void {
    this.activityHook = hook;
  }

  async listMembers(actor: Actor): Promise<AuthResult<{ items: MemberRow[] }>> {
    if (actor.role === "MEMBER") {
      const self = await this.findActiveUser(actor.id);
      return {
        ok: true,
        status: 200,
        body: { items: self ? [self] : [] },
      };
    }
    if (actor.role === "COACH") {
      const items = await this.db.query<MemberRow>(
        `SELECT u."id", u."displayName"
         FROM "CoachAssignment" a
         JOIN "User" u ON u."id" = a."memberId"
         WHERE a."coachId" = $1 AND u."deletedAt" IS NULL
         ORDER BY COALESCE(u."displayName", ''), u."id"
         LIMIT 50`,
        [actor.id],
      );
      return { ok: true, status: 200, body: { items } };
    }
    const items = await this.db.query<MemberRow>(
      `SELECT "id", "displayName"
       FROM "User"
       WHERE "role" = 'MEMBER' AND "deletedAt" IS NULL
       ORDER BY "createdAt" DESC, "id" DESC
       LIMIT 50`,
    );
    return { ok: true, status: 200, body: { items } };
  }

  async getPreferences(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<AuthResult<NutritionPreferenceInput>> {
    const parsed = nutritionPreferenceQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Tercih bilgileri geçersiz.");
    }
    const memberId = await this.resolveReadableMember(
      actor,
      parsed.data.memberId,
    );
    if (!memberId.ok) {
      return memberId;
    }
    return {
      ok: true,
      status: 200,
      body: await this.loadPreferences(memberId.body),
    };
  }

  async savePreferences(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<NutritionPreferenceInput>> {
    const parsed = nutritionPreferenceSaveSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Hedef ve tercih bilgileri geçersiz.");
    }
    const memberId = parsed.data.memberId ?? actor.id;
    if (!canWriteMemberResource(actor, memberId)) {
      return deny(403, "Bu kayda yazma yetkin yok.");
    }
    const owner = await this.findActiveUser(memberId);
    if (!owner) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const previous = await this.loadPreferences(memberId);
    await this.db.query(
      `INSERT INTO "NutritionPreference" (
         "memberId", "calorieGoalKcal", "proteinGoalG", "carbGoalG", "fatGoalG",
         "energyUnit", "massUnit", "timeZone", "reminderEnabled", "reminderHour", "updatedAt"
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CURRENT_TIMESTAMP)
       ON CONFLICT ("memberId") DO UPDATE SET
         "calorieGoalKcal" = EXCLUDED."calorieGoalKcal",
         "proteinGoalG" = EXCLUDED."proteinGoalG",
         "carbGoalG" = EXCLUDED."carbGoalG",
         "fatGoalG" = EXCLUDED."fatGoalG",
         "energyUnit" = EXCLUDED."energyUnit",
         "massUnit" = EXCLUDED."massUnit",
         "timeZone" = EXCLUDED."timeZone",
         "reminderEnabled" = EXCLUDED."reminderEnabled",
         "reminderHour" = EXCLUDED."reminderHour",
         "updatedAt" = CURRENT_TIMESTAMP`,
      [
        memberId,
        parsed.data.calorieGoalKcal,
        parsed.data.proteinGoalG,
        parsed.data.carbGoalG,
        parsed.data.fatGoalG,
        parsed.data.energyUnit,
        parsed.data.massUnit,
        parsed.data.timeZone,
        parsed.data.reminderEnabled,
        parsed.data.reminderHour,
      ],
    );
    if (previous.timeZone !== parsed.data.timeZone) {
      await this.recomputeLocalDates(memberId, parsed.data.timeZone);
    }
    logInfo("nutrition_preferences_saved", { memberId });
    const saved: NutritionPreferenceInput = {
      calorieGoalKcal: parsed.data.calorieGoalKcal,
      proteinGoalG: parsed.data.proteinGoalG,
      carbGoalG: parsed.data.carbGoalG,
      fatGoalG: parsed.data.fatGoalG,
      energyUnit: parsed.data.energyUnit,
      massUnit: parsed.data.massUnit,
      timeZone: parsed.data.timeZone,
      reminderEnabled: parsed.data.reminderEnabled,
      reminderHour: parsed.data.reminderHour,
    };
    return { ok: true, status: 200, body: saved };
  }

  async day(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<
    AuthResult<{
      date: string;
      today: string;
      preferences: NutritionPreferenceInput;
      totals: NutritionTotals;
      display: NutritionDisplayTotals;
      entries: NutritionRecord[];
      reminderDue: boolean;
      estimateWarning: string | null;
      incompleteWarning: string | null;
    }>
  > {
    const parsed = nutritionDayQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Günlük özet bilgileri geçersiz.");
    }
    const memberId = await this.resolveReadableMember(
      actor,
      parsed.data.memberId,
    );
    if (!memberId.ok) {
      return memberId;
    }
    const prefs = await this.loadPreferences(memberId.body);
    const today = localDateInZone(new Date(), prefs.timeZone);
    const date = parsed.data.date ?? today;
    const totals = await this.loadDayTotals(memberId.body, date);
    const entries = await this.loadDayEntries(memberId.body, date);
    const reminderDue =
      prefs.reminderEnabled &&
      date === today &&
      totals.entryCount === 0 &&
      localHourInZone(new Date(), prefs.timeZone) >= prefs.reminderHour;
    return {
      ok: true,
      status: 200,
      body: {
        date,
        today,
        preferences: prefs,
        totals,
        display: toDisplay(totals, prefs),
        entries,
        reminderDue,
        estimateWarning:
          totals.estimateCount > 0 ? NUTRITION_ESTIMATE_WARNING : null,
        incompleteWarning: totals.macrosIncomplete
          ? "Bazı kayıtlarda makro yok. Toplamlar yalnızca girilen değerleri içerir."
          : null,
      },
    };
  }

  async list(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<
    AuthResult<{ items: NutritionRecord[]; nextCursor: string | null }>
  > {
    const parsed = nutritionListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Kayıt listesi bilgileri geçersiz.");
    }
    const memberId = await this.resolveReadableMember(
      actor,
      parsed.data.memberId,
    );
    if (!memberId.ok) {
      return memberId;
    }
    const prefs = await this.loadPreferences(memberId.body);
    const today = localDateInZone(new Date(), prefs.timeZone);
    const from = parsed.data.date ?? parsed.data.from;
    const to = parsed.data.date ?? parsed.data.to ?? today;
    if (from && daysBetween(from, to) > MAX_RANGE_DAYS) {
      return deny(400, "Tarih aralığı en fazla 366 gün olabilir.");
    }
    if (from && from > to) {
      return deny(400, "Başlangıç tarihi bitişten sonra olamaz.");
    }

    const params: Array<string | number> = [memberId.body];
    const where = [`"memberId" = $1`];
    if (from) {
      params.push(from);
      where.push(`"localDate" >= $${params.length}::date`);
    }
    if (to) {
      params.push(to);
      where.push(`"localDate" <= $${params.length}::date`);
    }
    if (parsed.data.cursor) {
      const cursor = decodeNutritionCursor(parsed.data.cursor);
      if (!cursor) {
        return deny(400, "Sayfa imleci geçersiz.");
      }
      params.push(cursor.loggedAt, cursor.id);
      where.push(
        `("loggedAt", "id") < ($${params.length - 1}::timestamptz, $${params.length})`,
      );
    }
    params.push(parsed.data.limit + 1);
    const rows = await this.db.query<EntryRow>(
      `SELECT "id", "memberId", "loggedAt", "localDate", "name", "amount", "amountUnit",
              "energyKcal", "proteinG", "carbG", "fatG", "source"
       FROM "NutritionEntry"
       WHERE ${where.join(" AND ")}
       ORDER BY "loggedAt" DESC, "id" DESC
       LIMIT $${params.length}`,
      params,
    );
    const extra = rows.length > parsed.data.limit;
    const page = extra ? rows.slice(0, parsed.data.limit) : rows;
    const last = page.at(-1);
    return {
      ok: true,
      status: 200,
      body: {
        items: page.map((row) => toRecord(this.openEntry(row))),
        nextCursor:
          extra && last
            ? encodeNutritionCursor({
                loggedAt: toIso(last.loggedAt),
                id: last.id,
              })
            : null,
      },
    };
  }

  async get(
    actor: Actor,
    entryId: string,
  ): Promise<AuthResult<NutritionRecord>> {
    const parsed = nutritionIdSchema.safeParse(entryId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const row = await this.findById(parsed.data);
    if (!row) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const allowed = await canAccessMember(this.db, actor, row.memberId);
    if (!allowed) {
      return deny(403, "Bu kayda erişimin yok.");
    }
    return { ok: true, status: 200, body: toRecord(this.openEntry(row)) };
  }

  async create(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<NutritionRecord>> {
    const parsed = nutritionCreateSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Beslenme kaydı geçersiz.");
    }
    const memberId = parsed.data.memberId ?? actor.id;
    return this.insertEntry(actor, memberId, parsed.data);
  }

  async quickAdd(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<NutritionRecord>> {
    const parsed = nutritionQuickSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Hızlı ekleme bilgileri geçersiz.");
    }
    const preset = NUTRITION_QUICK_PRESET_VALUES[parsed.data.preset];
    const memberId = parsed.data.memberId ?? actor.id;
    return this.insertEntry(actor, memberId, {
      ...preset,
      loggedAt: parsed.data.loggedAt,
    });
  }

  async update(
    actor: Actor,
    entryId: string,
    input: unknown,
  ): Promise<AuthResult<NutritionRecord>> {
    const parsedId = nutritionIdSchema.safeParse(entryId);
    if (!parsedId.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const parsed = nutritionUpdateSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Beslenme kaydı geçersiz.");
    }
    const row = await this.findById(parsedId.data);
    if (!row) {
      return deny(404, "Kayıt bulunamadı.");
    }
    if (!canWriteMemberResource(actor, row.memberId)) {
      return deny(403, "Bu kayda yazma yetkin yok.");
    }
    const current = toRecord(this.openEntry(row));
    const loggedAt =
      parsed.data.loggedAt !== undefined
        ? parseLoggedAt(parsed.data.loggedAt)
        : new Date(current.loggedAt);
    if (!(loggedAt instanceof Date)) {
      return loggedAt;
    }
    const prefs = await this.loadPreferences(row.memberId);
    const localDate = localDateInZone(loggedAt, prefs.timeZone);
    const next = {
      name: parsed.data.name ?? current.name,
      amount: parsed.data.amount ?? current.amount,
      amountUnit: parsed.data.amountUnit ?? current.amountUnit,
      energyKcal: parsed.data.energyKcal ?? current.energyKcal,
      proteinG:
        parsed.data.proteinG !== undefined
          ? parsed.data.proteinG
          : current.proteinG,
      carbG:
        parsed.data.carbG !== undefined ? parsed.data.carbG : current.carbG,
      fatG: parsed.data.fatG !== undefined ? parsed.data.fatG : current.fatG,
      source: parsed.data.source ?? current.source,
    };
    await this.db.query(
      `UPDATE "NutritionEntry"
       SET "loggedAt" = $2::timestamptz,
           "localDate" = $3::date,
           "name" = $4,
           "amount" = $5,
           "amountUnit" = $6,
           "energyKcal" = $7,
           "proteinG" = $8,
           "carbG" = $9,
           "fatG" = $10,
           "source" = $11,
           "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1`,
      [
        row.id,
        loggedAt.toISOString(),
        localDate,
        next.name,
        next.amount,
        next.amountUnit,
        this.crypto.encryptNumber(next.energyKcal),
        this.crypto.encryptOptionalNumber(next.proteinG),
        this.crypto.encryptOptionalNumber(next.carbG),
        this.crypto.encryptOptionalNumber(next.fatG),
        next.source,
      ],
    );
    logInfo("nutrition_updated", { entryId: row.id, memberId: row.memberId });
    const updated = await this.findById(row.id);
    if (!updated) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 200, body: toRecord(this.openEntry(updated)) };
  }

  async remove(
    actor: Actor,
    entryId: string,
  ): Promise<AuthResult<{ ok: true }>> {
    const parsed = nutritionIdSchema.safeParse(entryId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const row = await this.findById(parsed.data);
    if (!row) {
      return deny(404, "Kayıt bulunamadı.");
    }
    if (!canWriteMemberResource(actor, row.memberId)) {
      return deny(403, "Bu kayda yazma yetkin yok.");
    }
    await this.db.query(`DELETE FROM "NutritionEntry" WHERE "id" = $1`, [
      row.id,
    ]);
    logInfo("nutrition_deleted", { entryId: row.id, memberId: row.memberId });
    return { ok: true, status: 200, body: { ok: true } };
  }

  private async insertEntry(
    actor: Actor,
    memberId: string,
    input: {
      name: string;
      amount: number;
      amountUnit: NutritionAmountUnit;
      energyKcal: number;
      proteinG?: number | null;
      carbG?: number | null;
      fatG?: number | null;
      source: NutritionSource;
      loggedAt?: string;
    },
  ): Promise<AuthResult<NutritionRecord>> {
    if (!canWriteMemberResource(actor, memberId)) {
      return deny(403, "Bu kayda yazma yetkin yok.");
    }
    const owner = await this.findActiveUser(memberId);
    if (!owner) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const loggedAt = parseLoggedAt(input.loggedAt);
    if (!(loggedAt instanceof Date)) {
      return loggedAt;
    }
    const prefs = await this.loadPreferences(memberId);
    const localDate = localDateInZone(loggedAt, prefs.timeZone);
    const id = randomUUID();
    await this.db.query(
      `INSERT INTO "NutritionEntry" (
         "id", "memberId", "loggedAt", "localDate", "name", "amount", "amountUnit",
         "energyKcal", "proteinG", "carbG", "fatG", "source", "updatedAt"
       ) VALUES ($1, $2, $3::timestamptz, $4::date, $5, $6, $7, $8, $9, $10, $11, $12, CURRENT_TIMESTAMP)`,
      [
        id,
        memberId,
        loggedAt.toISOString(),
        localDate,
        input.name,
        input.amount,
        input.amountUnit,
        this.crypto.encryptNumber(input.energyKcal),
        this.crypto.encryptOptionalNumber(input.proteinG ?? null),
        this.crypto.encryptOptionalNumber(input.carbG ?? null),
        this.crypto.encryptOptionalNumber(input.fatG ?? null),
        input.source,
      ],
    );
    logInfo("nutrition_created", { entryId: id, memberId });
    if (this.activityHook) {
      await this.activityHook(memberId);
    }
    const row = await this.findById(id);
    if (!row) {
      return deny(400, "Beslenme kaydı yazılamadı.");
    }
    return { ok: true, status: 201, body: toRecord(this.openEntry(row)) };
  }

  private async loadPreferences(
    memberId: string,
  ): Promise<NutritionPreferenceInput> {
    const rows = await this.db.query<PreferenceRow>(
      `SELECT "calorieGoalKcal", "proteinGoalG", "carbGoalG", "fatGoalG",
              "energyUnit", "massUnit", "timeZone", "reminderEnabled", "reminderHour"
       FROM "NutritionPreference"
       WHERE "memberId" = $1
       LIMIT 1`,
      [memberId],
    );
    return toPreference(rows[0]);
  }

  private async loadDayTotals(
    memberId: string,
    date: string,
  ): Promise<NutritionTotals> {
    const rows = await this.db.query<EntryRow>(
      `SELECT "id", "memberId", "loggedAt", "localDate", "name", "amount", "amountUnit",
              "energyKcal", "proteinG", "carbG", "fatG", "source"
       FROM "NutritionEntry"
       WHERE "memberId" = $1 AND "localDate" = $2::date
       ORDER BY "loggedAt" DESC, "id" DESC
       LIMIT $3`,
      [memberId, date, DAY_TOTAL_LIMIT],
    );
    const totals = emptyTotals();
    totals.entryCount = rows.length;
    let missingMacroCount = 0;
    for (const raw of rows) {
      const row = this.openEntry(raw);
      totals.energyKcal += asNumber(row.energyKcal);
      totals.proteinG += row.proteinG === null ? 0 : asNumber(row.proteinG);
      totals.carbG += row.carbG === null ? 0 : asNumber(row.carbG);
      totals.fatG += row.fatG === null ? 0 : asNumber(row.fatG);
      if (row.source === "estimate") {
        totals.estimateCount += 1;
      }
      if (row.proteinG === null || row.carbG === null || row.fatG === null) {
        missingMacroCount += 1;
      }
    }
    totals.macrosIncomplete = missingMacroCount > 0;
    return totals;
  }

  private async loadDayEntries(
    memberId: string,
    date: string,
  ): Promise<NutritionRecord[]> {
    const rows = await this.db.query<EntryRow>(
      `SELECT "id", "memberId", "loggedAt", "localDate", "name", "amount", "amountUnit",
              "energyKcal", "proteinG", "carbG", "fatG", "source"
       FROM "NutritionEntry"
       WHERE "memberId" = $1 AND "localDate" = $2::date
       ORDER BY "loggedAt" DESC, "id" DESC
       LIMIT $3`,
      [memberId, date, DAY_ENTRY_LIMIT],
    );
    return rows.map((row) => toRecord(this.openEntry(row)));
  }

  private async recomputeLocalDates(
    memberId: string,
    timeZone: string,
  ): Promise<void> {
    const rows = await this.db.query<{ id: string; loggedAt: Date | string }>(
      `SELECT "id", "loggedAt"
       FROM "NutritionEntry"
       WHERE "memberId" = $1
       ORDER BY "loggedAt" DESC, "id" DESC
       LIMIT $2`,
      [memberId, RECOMPUTE_LIMIT],
    );
    for (const row of rows) {
      const localDate = localDateInZone(
        new Date(toIso(row.loggedAt)),
        timeZone,
      );
      await this.db.query(
        `UPDATE "NutritionEntry" SET "localDate" = $2::date WHERE "id" = $1`,
        [row.id, localDate],
      );
    }
  }

  private async resolveReadableMember(
    actor: Actor,
    requested: string | undefined,
  ): Promise<AuthResult<string>> {
    const memberId = requested ?? actor.id;
    const allowed = await canAccessMember(this.db, actor, memberId);
    if (!allowed) {
      return deny(403, "Bu kayda erişimin yok.");
    }
    const owner = await this.findActiveUser(memberId);
    if (!owner) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 200, body: memberId };
  }

  private async findById(id: string): Promise<EntryRow | null> {
    const rows = await this.db.query<EntryRow>(
      `SELECT "id", "memberId", "loggedAt", "localDate", "name", "amount", "amountUnit",
              "energyKcal", "proteinG", "carbG", "fatG", "source"
       FROM "NutritionEntry"
       WHERE "id" = $1
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  private async findActiveUser(id: string): Promise<MemberRow | null> {
    const rows = await this.db.query<MemberRow>(
      `SELECT "id", "displayName"
       FROM "User"
       WHERE "id" = $1 AND "deletedAt" IS NULL
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }
}
