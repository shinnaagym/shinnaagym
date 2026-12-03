// 식단 플래너에서 쓰는 회원 정보(프로필)와 생성된 식단의 타입.
// 순수 타입 모듈이라 서버·클라이언트·node --test 어디서든 그대로 import한다.

export type Gender = "male" | "female";

/** 직업/일상 활동량 — 운동을 제외한 평소 움직임 기준. */
export type ActivityLevel = "sedentary" | "light" | "moderate" | "heavy";

export type GoalType = "loss" | "maintain" | "gain";

/** 이 끼니를 어디서 먹는지 — 메뉴 후보가 달라진다. */
export type MealPlace = "home" | "lunchbox" | "convenience" | "out";

export type MealKind = "meal" | "snack";

export interface MealSlot {
  label: string; // 아침/점심/저녁/간식 등
  time: string; // "HH:MM"
  kind: MealKind;
  place: MealPlace;
}

export type Allergen = "egg" | "milk" | "nut" | "peanut" | "crustacean" | "fish" | "soy" | "wheat";

export type Condition =
  | "diabetes"
  | "hypertension"
  | "kidney"
  | "thyroid"
  | "gi"
  | "gout"
  | "other";

export type DietType = "normal" | "pescatarian" | "lacto_ovo" | "vegan";

export type RepeatTolerance = "low" | "medium" | "high";

export type Budget = "low" | "medium" | "high";

export interface DietProfile {
  name: string;
  phone: string;
  gender: Gender;
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
  bodyFatPct: number | null;
  skeletalMuscleKg: number | null;

  goal: GoalType;
  targetWeightKg: number | null;
  /** 주당 목표 변화량(kg). 감량이면 감량 속도, 증량이면 증량 속도. */
  weeklyRateKg: number | null;

  activityLevel: ActivityLevel;
  exerciseDaysPerWeek: number;
  exerciseMinutes: number;
  /** 주로 운동하는 시간 "HH:MM" (없으면 ""). */
  exerciseTime: string;

  wakeTime: string;
  sleepTime: string;
  meals: MealSlot[];

  allergies: Allergen[];
  conditions: Condition[];
  conditionNote: string;
  medications: string;
  pregnantOrNursing: boolean;
  dietType: DietType;

  dislikedFoods: string; // 쉼표로 구분
  preferredFoods: string; // 쉼표로 구분
  repeatTolerance: RepeatTolerance;
  budget: Budget;
  alcohol: string;
  usesProteinPowder: boolean;

  /** 트레이너가 직접 지정하는 하루 칼로리(비우면 자동 계산). */
  calorieOverride: number | null;
  /** 직접 지정하는 단백질(g, 비우면 자동). */
  proteinOverrideG: number | null;

  notes: string;
}

export interface MacroTargets {
  bmr: number;
  tdee: number;
  calories: number;
  proteinG: number;
  carbG: number;
  fatG: number;
  waterMl: number;
  /** 자동 계산값 대신 트레이너 지정값을 썼는지. */
  calorieOverridden: boolean;
  warnings: string[];
}

export interface PlanItem {
  foodId: string;
  name: string;
  grams: number;
  /** "2개", "1팩"처럼 그램 외에 보기 쉬운 분량 표기(없으면 ""). */
  amountLabel: string;
  kcal: number;
  protein: number;
  carb: number;
  fat: number;
}

export interface PlanMeal {
  label: string;
  time: string;
  kind: MealKind;
  place: MealPlace;
  /** "운동 전", "운동 후" 등 표시용 태그. */
  tags: string[];
  items: PlanItem[];
  tip: string;
  kcal: number;
  protein: number;
  carb: number;
  fat: number;
}

export interface PlanDay {
  day: number; // 1부터
  meals: PlanMeal[];
  kcal: number;
  protein: number;
  carb: number;
  fat: number;
}

export interface DietPlan {
  generatedAt: string;
  seed: number;
  targets: MacroTargets;
  days: PlanDay[];
  tips: string[];
}
