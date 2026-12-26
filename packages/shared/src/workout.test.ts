import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  coachCreateMemberSchema,
  exerciseCreateSchema,
  planCreateSchema,
  sessionSetSchema,
} from "./workout.ts";

describe("antrenman şemaları", () => {
  it("geçerli katalog, plan ve set girdisini kabul eder", () => {
    const exercise = exerciseCreateSchema.parse({
      name: "Bench press",
      muscleGroup: "chest",
      equipment: "barbell",
    });
    assert.equal(exercise.name, "Bench press");
    const plan = planCreateSchema.parse({
      memberId: "33333333-3333-4333-8333-333333333333",
      title: "Üst vücut",
      items: [
        {
          dayOfWeek: 1,
          exerciseId: "77777777-7777-4777-8777-777777777777",
          targetSets: 3,
          targetReps: 8,
          sortOrder: 1,
        },
      ],
    });
    assert.equal(plan.items.length, 1);
    const set = sessionSetSchema.parse({
      exerciseId: "77777777-7777-4777-8777-777777777777",
      setIndex: 1,
      weightKg: 60,
      reps: 8,
    });
    assert.equal(set.reps, 8);
  });

  it("geçersiz gün, boş plan ve negatif tekrarı reddeder", () => {
    assert.equal(
      planCreateSchema.safeParse({
        memberId: "33333333-3333-4333-8333-333333333333",
        title: "A",
        items: [],
      }).success,
      false,
    );
    assert.equal(
      sessionSetSchema.safeParse({
        exerciseId: "77777777-7777-4777-8777-777777777777",
        setIndex: 1,
        weightKg: 60,
        reps: -1,
      }).success,
      false,
    );
    assert.equal(
      exerciseCreateSchema.safeParse({
        name: "X",
        muscleGroup: "chest",
        equipment: "barbell",
      }).success,
      false,
    );
    assert.equal(
      coachCreateMemberSchema.safeParse({
        email: "yeni@example.test",
        password: "kisa1",
      }).success,
      false,
    );
  });
});
