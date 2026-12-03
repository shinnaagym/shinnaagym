// 실행: node --experimental-strip-types --test lib/diet/planner.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { calcBmr, calcTargets } from "./calc.ts";
import { generatePlan } from "./planner.ts";
import { emptyProfile, sanitizeProfile } from "./profile.ts";
import { FOOD_BY_ID } from "./foods.ts";
import type { DietProfile } from "./types.ts";

function sample(over: Partial<DietProfile> = {}): DietProfile {
  return {
    ...emptyProfile(),
    name: "테스트",
    gender: "female",
    age: 32,
    heightCm: 162,
    weightKg: 64,
    exerciseTime: "19:30",
    ...over,
  };
}

test("Mifflin-St Jeor 기초대사량", () => {
  // 여성 64kg 162cm 32세: 640 + 1012.5 - 160 - 161 = 1331.5
  assert.equal(Math.round(calcBmr(sample())), 1332);
});

test("감량 목표: 칼로리는 유지량보다 낮고 최소치 이상", () => {
  const t = calcTargets(sample());
  assert.ok(t.calories < t.tdee);
  assert.ok(t.calories >= 1200);
  const kcalFromMacros = t.proteinG * 4 + t.carbG * 4 + t.fatG * 9;
  assert.ok(Math.abs(kcalFromMacros - t.calories) < 40, `macro kcal ${kcalFromMacros} vs ${t.calories}`);
});

test("트레이너 지정 칼로리가 우선한다", () => {
  const t = calcTargets(sample({ calorieOverride: 1500 }));
  assert.equal(t.calories, 1500);
  assert.equal(t.calorieOverridden, true);
});

test("신장질환이면 단백질 제한 + 경고", () => {
  const t = calcTargets(sample({ conditions: ["kidney"] }));
  assert.ok(t.proteinG <= 64 * 0.8 + 2.5);
  assert.ok(t.warnings.some((w) => w.includes("신장")));
});

test("7일 식단 하루 합계가 목표 칼로리 ±10% 안", () => {
  const p = sample();
  const plan = generatePlan(p, 42);
  assert.equal(plan.days.length, 7);
  for (const d of plan.days) {
    assert.ok(Math.abs(d.kcal - plan.targets.calories) / plan.targets.calories < 0.1, `day ${d.day}: ${d.kcal} vs ${plan.targets.calories}`);
    assert.equal(d.meals.length, p.meals.length);
    for (const m of d.meals) assert.ok(m.items.length > 0, `${m.label} 비어있음`);
  }
});

test("알레르기·채식 유형은 절대 어기지 않는다", () => {
  const p = sample({ allergies: ["egg", "milk", "soy"], dietType: "pescatarian" });
  for (let seed = 1; seed <= 20; seed++) {
    const plan = generatePlan(p, seed);
    for (const d of plan.days)
      for (const m of d.meals)
        for (const it of m.items) {
          const f = FOOD_BY_ID[it.foodId];
          assert.ok(!f.allergens.some((a) => p.allergies.includes(a)), `${f.name} 알레르기`);
          assert.notEqual(f.origin, "meat", `${f.name} 고기`);
        }
  }
});

test("싫어하는 음식은 빠진다", () => {
  const p = sample({ dislikedFoods: "닭가슴살, 고구마" });
  const plan = generatePlan(p, 7);
  const names = plan.days.flatMap((d) => d.meals.flatMap((m) => m.items.map((i) => i.name)));
  assert.ok(!names.some((n) => n.includes("닭가슴살") || n.includes("고구마")), names.join(","));
});

test("같은 시드면 같은 식단", () => {
  const a = generatePlan(sample(), 5);
  const b = generatePlan(sample(), 5);
  assert.deepEqual(a.days, b.days);
});

test("운동 후 끼니 태그", () => {
  const plan = generatePlan(sample({ exerciseTime: "18:00", exerciseMinutes: 60 }), 1);
  const dinner = plan.days[0].meals.find((m) => m.label === "저녁");
  assert.ok(dinner?.tags.includes("운동 후"));
});

test("sanitizeProfile: 이름 없으면 거부, 이상한 값은 버린다", () => {
  assert.equal(sanitizeProfile({ name: "" }), null);
  const p = sanitizeProfile({ name: "홍길동", weightKg: "70", age: 500, allergies: ["egg", "hack"] });
  assert.equal(p?.weightKg, 70);
  assert.equal(p?.age, null);
  // 입력 화면에서 뺀 항목은 저장값이 있어도 기본값으로 되돌린다.
  assert.deepEqual(p?.allergies, []);
  assert.equal(p?.meals.length, 4);
  assert.equal(p?.repeatTolerance, "low");
});

test("탄단지 비율은 합이 100", async () => {
  const { macroPercents } = await import("./calc.ts");
  const p = macroPercents(110, 135, 40);
  assert.equal(p.carb + p.protein + p.fat, 100);
  assert.deepEqual(p, { carb: 33, protein: 40, fat: 27 });
});
