import type { InsightFeedbackDecision, InsightKey } from "./insight.ts";

export const INSIGHT_DISCLAIMER =
  "Bu özet tıbbi, hukuki veya finansal tavsiye değildir. Sağlık kararları için bir uzmana danış.";

export const MIN_TREND_POINTS = 3;
export const MIN_TREND_SPAN_DAYS = 7;
export const MIN_SESSION_POINTS = 2;
export const SESSION_WINDOW_DAYS = 14;
export const STALE_MEASUREMENT_DAYS = 7;
export const STABLE_WEIGHT_KG = 0.3;
export const STABLE_WAIST_CM = 0.5;

export type InsightUncertainty = "high" | "medium" | "low";
export type InsightKind = "trend" | "recommendation" | "notice";
export type InsightStatus = "ready" | "insufficient";

export type InsightCard = {
  key: InsightKey;
  kind: InsightKind;
  title: string;
  summary: string;
  rationale: string;
  uncertainty: InsightUncertainty;
  status: InsightStatus;
  actionLabel: string | null;
  actionHref: string | null;
  feedback: InsightFeedbackDecision | null;
};

export type InsightMeasurement = {
  recordedAt: string;
  weightKg: number;
  waistCm: number | null;
};

export type InsightSession = {
  startedAt: string;
  finishedAt: string | null;
};

export type InsightTodayItem = {
  equipment: string;
};

export type InsightCatalogExercise = {
  name: string;
  muscleGroup: string;
  equipment: string;
};

export const MUSCLE_GROUP_LABELS: Record<string, string> = {
  chest: "göğüs",
  back: "sırt",
  legs: "bacak",
  shoulders: "omuz",
  arms: "kol",
  core: "core",
  full: "tüm vücut",
  cardio: "kardiyo",
};

const TRACKED_MUSCLE_GROUPS = [
  "chest",
  "back",
  "legs",
  "shoulders",
  "arms",
  "core",
] as const;

export type InsightPreferences = {
  hideBodyInsights: boolean;
  maxSessionsPerWeek: number | null;
  excludedEquipment: string[];
};

export type InsightEngineInput = {
  now: Date;
  measurements: InsightMeasurement[];
  sessions: InsightSession[];
  planItemCount: number;
  todayItems: InsightTodayItem[];
  activeSessionId: string | null;
  preferences: InsightPreferences;
  rejectedKeys: string[];
  acceptedKeys: string[];
  trainedMuscleGroups?: string[];
  catalog?: InsightCatalogExercise[];
};

export type InsightReport = {
  disclaimer: string;
  insufficient: boolean;
  cards: InsightCard[];
};

function daysBetween(fromIso: string, toIso: string): number {
  return Math.abs(Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000;
}

function daysAgo(now: Date, iso: string): number {
  return (now.getTime() - Date.parse(iso)) / 86_400_000;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function trendUncertainty(count: number, spanDays: number): InsightUncertainty {
  if (count < 5 || spanDays < 14) {
    return "high";
  }
  if (count < 8 || spanDays < 28) {
    return "medium";
  }
  return "low";
}

function uncertaintyLabel(value: InsightUncertainty): string {
  if (value === "low") {
    return "düşük";
  }
  if (value === "medium") {
    return "orta";
  }
  return "yüksek";
}

function card(
  partial: Omit<InsightCard, "feedback">,
  acceptedKeys: string[],
): InsightCard {
  return {
    ...partial,
    feedback: acceptedKeys.includes(partial.key) ? "accepted" : null,
  };
}

function metricTrend(options: {
  key: "weight-trend" | "waist-trend";
  title: string;
  unit: string;
  stableDelta: number;
  points: Array<{ recordedAt: string; value: number }>;
  acceptedKeys: string[];
}): InsightCard {
  const sorted = [...options.points].sort(
    (a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt),
  );
  if (sorted.length === 0) {
    return card(
      {
        key: options.key,
        kind: "notice",
        title: options.title,
        summary: "Henüz kayıt yok. Eğilim hesaplanamadı.",
        rationale:
          "Eğilim için en az 3 kayıt ve 7 günlük aralık gerekir. Tek değer sonuç sayılmaz.",
        uncertainty: "high",
        status: "insufficient",
        actionLabel: "Ölçüm ekle",
        actionHref: "/olcumler",
      },
      options.acceptedKeys,
    );
  }
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) {
    throw new Error("trend_points");
  }
  const spanDays = daysBetween(first.recordedAt, last.recordedAt);
  if (sorted.length < MIN_TREND_POINTS || spanDays < MIN_TREND_SPAN_DAYS) {
    const reason =
      sorted.length === 1
        ? "Tek kayıt var. Eğilim için en az 3 kayıt ve 7 gün gerekir."
        : `Şu an ${sorted.length} kayıt ve ${Math.floor(spanDays)} gün var. Eğilim için en az 3 kayıt ve 7 gün gerekir.`;
    return card(
      {
        key: options.key,
        kind: "notice",
        title: options.title,
        summary: reason,
        rationale:
          "Az veri ile yön söylemek yanıltıcı olur. Yeni kayıtlar geldikçe özet güncellenir.",
        uncertainty: "high",
        status: "insufficient",
        actionLabel: "Ölçüm ekle",
        actionHref: "/olcumler",
      },
      options.acceptedKeys,
    );
  }
  const delta = round1(last.value - first.value);
  const uncertainty = trendUncertainty(sorted.length, spanDays);
  let direction = "yatay seyrediyor";
  if (delta >= options.stableDelta) {
    direction = `${delta} ${options.unit} arttı`;
  } else if (delta <= -options.stableDelta) {
    direction = `${Math.abs(delta)} ${options.unit} azaldı`;
  }
  return card(
    {
      key: options.key,
      kind: "trend",
      title: options.title,
      summary: `Son ${sorted.length} kayıtta değer ${direction}. Bu bir eğilimdir, kesin sonuç değildir.`,
      rationale: `İlk ve son kayıt karşılaştırıldı (${Math.floor(spanDays)} gün). Belirsizlik ${uncertaintyLabel(uncertainty)}; örneklem büyüdükçe azalır.`,
      uncertainty,
      status: "ready",
      actionLabel: "Ölçümleri gör",
      actionHref: "/olcumler",
    },
    options.acceptedKeys,
  );
}

function finishedInWindow(
  sessions: InsightSession[],
  now: Date,
  days: number,
): InsightSession[] {
  return sessions.filter((session) => {
    if (!session.finishedAt) {
      return false;
    }
    return daysAgo(now, session.finishedAt) <= days;
  });
}

export function buildInsightReport(input: InsightEngineInput): InsightReport {
  const cards: InsightCard[] = [];
  const rejected = new Set(input.rejectedKeys);
  const allowedToday = input.todayItems.filter(
    (item) => !input.preferences.excludedEquipment.includes(item.equipment),
  );
  const finishedRecent = finishedInWindow(
    input.sessions,
    input.now,
    SESSION_WINDOW_DAYS,
  );
  const finishedWeek = finishedInWindow(input.sessions, input.now, 7);
  const finishedTotal = input.sessions.filter((session) => session.finishedAt);

  if (!input.preferences.hideBodyInsights) {
    cards.push(
      metricTrend({
        key: "weight-trend",
        title: "Kilo eğilimi",
        unit: "kg",
        stableDelta: STABLE_WEIGHT_KG,
        points: input.measurements.map((row) => ({
          recordedAt: row.recordedAt,
          value: row.weightKg,
        })),
        acceptedKeys: input.acceptedKeys,
      }),
    );
    const waistPoints: Array<{ recordedAt: string; value: number }> = [];
    for (const row of input.measurements) {
      if (row.waistCm !== null) {
        waistPoints.push({ recordedAt: row.recordedAt, value: row.waistCm });
      }
    }
    if (waistPoints.length > 0) {
      cards.push(
        metricTrend({
          key: "waist-trend",
          title: "Bel eğilimi",
          unit: "cm",
          stableDelta: STABLE_WAIST_CM,
          points: waistPoints,
          acceptedKeys: input.acceptedKeys,
        }),
      );
    }
  }

  if (finishedTotal.length < MIN_SESSION_POINTS) {
    cards.push(
      card(
        {
          key: "session-frequency",
          kind: "notice",
          title: "Seans sıklığı",
          summary:
            finishedTotal.length === 0
              ? "Henüz bitmiş seans yok. Sıklık için en az 2 seans gerekir."
              : "Tek bitmiş seans var. Sıklık için en az 2 seans gerekir.",
          rationale:
            "Tek seans alışkanlık göstermez. İkinci kayıt gelince sıklık özeti açılır.",
          uncertainty: "high",
          status: "insufficient",
          actionLabel: "Bugüne git",
          actionHref: "/bugun",
        },
        input.acceptedKeys,
      ),
    );
  } else {
    const uncertainty: InsightUncertainty =
      finishedRecent.length >= 6
        ? "low"
        : finishedRecent.length >= 3
          ? "medium"
          : "high";
    cards.push(
      card(
        {
          key: "session-frequency",
          kind: "trend",
          title: "Seans sıklığı",
          summary: `Son ${SESSION_WINDOW_DAYS} günde ${finishedRecent.length} seans bitti. Bu bir eğilimdir, kesin sonuç değildir.`,
          rationale: `Penceredeki bitmiş seanslar sayıldı. Belirsizlik ${uncertaintyLabel(uncertainty)}.`,
          uncertainty,
          status: "ready",
          actionLabel: "Geçmişi gör",
          actionHref: "/gecmis",
        },
        input.acceptedKeys,
      ),
    );
  }

  if (input.activeSessionId) {
    cards.push(
      card(
        {
          key: "rec-continue-session",
          kind: "recommendation",
          title: "Açık seansın var",
          summary: "Yarım kalan seansı bitirerek kaydı tamamla.",
          rationale: "Aktif seans varken yeni seans başlatılmaz.",
          uncertainty: "low",
          status: "ready",
          actionLabel: "Seansa dön",
          actionHref: `/seans/${input.activeSessionId}`,
        },
        input.acceptedKeys,
      ),
    );
  } else if (input.planItemCount === 0) {
    cards.push(
      card(
        {
          key: "rec-need-plan",
          kind: "recommendation",
          title: "Plan henüz yok",
          summary:
            "Antrenörün plan atayınca bugünün hareketleri burada görünür.",
          rationale: "Plansız öneri uydurulmaz; mevcut atama beklenir.",
          uncertainty: "low",
          status: "ready",
          actionLabel: "Planı aç",
          actionHref: "/plan",
        },
        input.acceptedKeys,
      ),
    );
  } else if (input.todayItems.length > 0 && allowedToday.length === 0) {
    cards.push(
      card(
        {
          key: "rec-equipment-conflict",
          kind: "recommendation",
          title: "Bugünkü hareketler kısıtınla örtüşmüyor",
          summary:
            "Seçtiğin ekipman kısıtı bugünün planını kapatıyor. Antrenörüne danış.",
          rationale:
            "Öneri, kayıtlı ekipman kısıtına göre süzüldü. Plan dışı hareket önerilmez.",
          uncertainty: "medium",
          status: "ready",
          actionLabel: "Planı aç",
          actionHref: "/plan",
        },
        input.acceptedKeys,
      ),
    );
  } else if (
    allowedToday.length > 0 &&
    (input.preferences.maxSessionsPerWeek === null ||
      finishedWeek.length < input.preferences.maxSessionsPerWeek)
  ) {
    cards.push(
      card(
        {
          key: "rec-start-today",
          kind: "recommendation",
          title: "Bugünün planı hazır",
          summary: "Plandaki hareketlerle seansı başlatabilirsin.",
          rationale: `Bugün ${allowedToday.length} uygun hareket var. Kısıtların dışındaki ekipman elendi.`,
          uncertainty: "low",
          status: "ready",
          actionLabel: "Seansı başlat",
          actionHref: "/bugun",
        },
        input.acceptedKeys,
      ),
    );
  }

  if (
    input.preferences.maxSessionsPerWeek !== null &&
    finishedWeek.length >= input.preferences.maxSessionsPerWeek
  ) {
    cards.push(
      card(
        {
          key: "rec-rest-cap",
          kind: "recommendation",
          title: "Haftalık seans sınırına ulaştın",
          summary:
            "Bu hafta belirlediğin seans sayısına geldin. Ek seans önermiyoruz.",
          rationale: `Son 7 günde ${finishedWeek.length} seans bitti; sınır ${input.preferences.maxSessionsPerWeek}.`,
          uncertainty: "low",
          status: "ready",
          actionLabel: "Geçmişi gör",
          actionHref: "/gecmis",
        },
        input.acceptedKeys,
      ),
    );
  }

  if (
    input.planItemCount > 0 &&
    finishedTotal.length >= MIN_SESSION_POINTS &&
    finishedRecent.length < MIN_SESSION_POINTS &&
    (input.preferences.maxSessionsPerWeek === null ||
      finishedWeek.length < input.preferences.maxSessionsPerWeek)
  ) {
    cards.push(
      card(
        {
          key: "rec-complete-week",
          kind: "recommendation",
          title: "Plan günlerini tamamla",
          summary:
            "Son iki haftada seans sayısı düşük görünüyor. Plandaki günleri işaretlemek kaydı güçlendirir.",
          rationale: `Son ${SESSION_WINDOW_DAYS} günde ${finishedRecent.length} bitmiş seans var. Bu bir yönlendirmedir, zorunluluk değildir.`,
          uncertainty: "medium",
          status: "ready",
          actionLabel: "Bugüne git",
          actionHref: "/bugun",
        },
        input.acceptedKeys,
      ),
    );
  }

  const trained = new Set(
    (input.trainedMuscleGroups ?? []).map((item) => item.toLowerCase()),
  );
  const missingGroups = TRACKED_MUSCLE_GROUPS.filter(
    (group) => !trained.has(group),
  );
  if (finishedTotal.length >= MIN_SESSION_POINTS && missingGroups.length > 0) {
    const excluded = new Set(input.preferences.excludedEquipment);
    const suggestions: string[] = [];
    for (const group of missingGroups) {
      const match = (input.catalog ?? []).find(
        (item) => item.muscleGroup === group && !excluded.has(item.equipment),
      );
      if (match) {
        suggestions.push(
          `${MUSCLE_GROUP_LABELS[group] ?? group}: ${match.name}`,
        );
      } else {
        suggestions.push(MUSCLE_GROUP_LABELS[group] ?? group);
      }
    }
    cards.push(
      card(
        {
          key: "rec-muscle-balance",
          kind: "recommendation",
          title: "Eksik kas grupları",
          summary: `Son kayıtlarda ${missingGroups
            .map((group) => MUSCLE_GROUP_LABELS[group] ?? group)
            .join(
              ", ",
            )} için set görünmüyor. Öneri: ${suggestions.join("; ")}.`,
          rationale:
            "Öneri, bitmiş seanslardaki kas grubu kayıtlarına ve katalogdaki ekipman kısıtına göre süzüldü. Bu bir yönlendirmedir, zorunluluk değildir.",
          uncertainty: missingGroups.length >= 3 ? "medium" : "low",
          status: "ready",
          actionLabel: "Planı aç",
          actionHref: "/plan",
        },
        input.acceptedKeys,
      ),
    );
  } else if (
    finishedTotal.length >= MIN_SESSION_POINTS &&
    missingGroups.length === 0
  ) {
    cards.push(
      card(
        {
          key: "rec-muscle-balance",
          kind: "trend",
          title: "Kas grubu dengesi",
          summary:
            "Son kayıtlarda göğüs, sırt, bacak, omuz, kol ve core için set var. Bu bir eğilimdir, kesin sonuç değildir.",
          rationale:
            "Bitmiş seanslardaki hareketlerin kas grupları sayıldı. Eksik grup kalmayınca denge özeti gösterilir.",
          uncertainty: "medium",
          status: "ready",
          actionLabel: "Geçmişi gör",
          actionHref: "/gecmis",
        },
        input.acceptedKeys,
      ),
    );
  }

  if (!input.preferences.hideBodyInsights) {
    const last = [...input.measurements].sort(
      (a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt),
    )[0];
    const stale =
      !last || daysAgo(input.now, last.recordedAt) >= STALE_MEASUREMENT_DAYS;
    if (stale) {
      cards.push(
        card(
          {
            key: "rec-add-measurement",
            kind: "recommendation",
            title: "Ölçüm kaydı güncel değil",
            summary: last
              ? "Son ölçümün üzerinden en az 7 gün geçti. Yeni kayıt eğilimi netleştirir."
              : "İlk kilonu kaydedince özet oluşmaya başlar.",
            rationale:
              "Ölçüm önerisi takip içindir. Hedef kilo veya diyet söylenmez.",
            uncertainty: "medium",
            status: "ready",
            actionLabel: "Ölçüm ekle",
            actionHref: "/olcumler",
          },
          input.acceptedKeys,
        ),
      );
    }
  }

  const visible = cards.filter((item) => !rejected.has(item.key));
  const insufficient = visible.some((item) => item.status === "insufficient");
  return {
    disclaimer: INSIGHT_DISCLAIMER,
    insufficient,
    cards: visible,
  };
}
