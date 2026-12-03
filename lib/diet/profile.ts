// 회원 정보 기본값·라벨·입력값 정리(서버에 저장하기 전 검증).
import type {
  ActivityLevel,
  Allergen,
  Budget,
  Condition,
  DietProfile,
  DietType,
  GoalType,
  MealKind,
  MealPlace,
  MealSlot,
  RepeatTolerance,
} from "./types.ts";

export const GOAL_LABELS: Record<GoalType, string> = { loss: "감량", maintain: "유지", gain: "증량(벌크업)" };
export const PLACE_LABELS: Record<MealPlace, string> = {
  home: "집(직접 조리)",
  lunchbox: "도시락",
  convenience: "편의점",
  out: "외식·회사 급식",
};
export const ALLERGEN_LABELS: Record<Allergen, string> = {
  egg: "달걀",
  milk: "우유·유제품",
  nut: "견과류",
  peanut: "땅콩",
  crustacean: "갑각류(새우·게)",
  fish: "생선",
  soy: "대두(콩·두부)",
  wheat: "밀",
};
export const CONDITION_LABELS: Record<Condition, string> = {
  diabetes: "당뇨",
  hypertension: "고혈압",
  kidney: "신장질환",
  thyroid: "갑상선 질환",
  gi: "위장 질환",
  gout: "통풍",
  other: "기타",
};
export const DIET_TYPE_LABELS: Record<DietType, string> = {
  normal: "제한 없음",
  pescatarian: "페스코(고기 X, 생선 O)",
  lacto_ovo: "락토오보(고기·생선 X, 달걀·유제품 O)",
  vegan: "비건(동물성 전부 X)",
};
export const REPEAT_LABELS: Record<RepeatTolerance, string> = {
  low: "매일 다르게",
  medium: "적당히 반복",
  high: "같은 메뉴 반복 OK",
};
export const BUDGET_LABELS: Record<Budget, string> = { low: "아껴서", medium: "보통", high: "여유 있음" };

export function defaultMeals(): MealSlot[] {
  return [
    { label: "아침", time: "08:00", kind: "meal", place: "home" },
    { label: "점심", time: "12:30", kind: "meal", place: "out" },
    { label: "간식", time: "16:00", kind: "snack", place: "convenience" },
    { label: "저녁", time: "19:00", kind: "meal", place: "home" },
  ];
}

export function emptyProfile(): DietProfile {
  return {
    name: "",
    phone: "",
    gender: "female",
    age: null,
    heightCm: null,
    weightKg: null,
    bodyFatPct: null,
    skeletalMuscleKg: null,
    goal: "loss",
    targetWeightKg: null,
    weeklyRateKg: 0.5,
    activityLevel: "sedentary",
    exerciseDaysPerWeek: 3,
    exerciseMinutes: 60,
    exerciseTime: "",
    wakeTime: "07:00",
    sleepTime: "23:30",
    meals: defaultMeals(),
    allergies: [],
    conditions: [],
    conditionNote: "",
    medications: "",
    pregnantOrNursing: false,
    dietType: "normal",
    dislikedFoods: "",
    preferredFoods: "",
    repeatTolerance: "low",
    budget: "medium",
    alcohol: "",
    usesProteinPowder: false,
    calorieOverride: null,
    proteinOverrideG: null,
    notes: "",
  };
}

function str(v: unknown, max = 500): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}
function num(v: unknown, min: number, max: number): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}
function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}
function listOf<T extends string>(v: unknown, allowed: readonly T[]): T[] {
  return Array.isArray(v) ? [...new Set(v.filter((x): x is T => allowed.includes(x as T)))] : [];
}
function time(v: unknown): string {
  return typeof v === "string" && /^\d{1,2}:\d{2}$/.test(v.trim()) ? v.trim() : "";
}

/** 클라이언트가 보낸 JSON을 안전한 DietProfile로 정리한다. 이름이 없으면 null. */
export function sanitizeProfile(raw: unknown): DietProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const d = emptyProfile();
  const name = str(r.name, 50).trim();
  if (!name) return null;

  const meals: MealSlot[] = Array.isArray(r.meals)
    ? r.meals
        .slice(0, 8)
        .map((m) => {
          const mm = (m ?? {}) as Record<string, unknown>;
          return {
            label: str(mm.label, 20).trim() || "식사",
            time: time(mm.time),
            kind: oneOf<MealKind>(mm.kind, ["meal", "snack"], "meal"),
            place: oneOf<MealPlace>(mm.place, ["home", "lunchbox", "convenience", "out"], "home"),
          };
        })
        .filter((m) => m.time !== "")
    : d.meals;

  return applyFixedDefaults({
    name,
    phone: str(r.phone, 30).trim(),
    gender: oneOf(r.gender, ["male", "female"] as const, d.gender),
    age: num(r.age, 10, 100),
    heightCm: num(r.heightCm, 100, 230),
    weightKg: num(r.weightKg, 25, 250),
    bodyFatPct: num(r.bodyFatPct, 3, 60),
    skeletalMuscleKg: num(r.skeletalMuscleKg, 5, 80),
    goal: oneOf(r.goal, ["loss", "maintain", "gain"] as const, d.goal),
    targetWeightKg: num(r.targetWeightKg, 25, 250),
    weeklyRateKg: num(r.weeklyRateKg, 0.1, 1.5),
    activityLevel: oneOf<ActivityLevel>(r.activityLevel, ["sedentary", "light", "moderate", "heavy"], d.activityLevel),
    exerciseDaysPerWeek: num(r.exerciseDaysPerWeek, 0, 7) ?? 0,
    exerciseMinutes: num(r.exerciseMinutes, 0, 300) ?? 0,
    exerciseTime: time(r.exerciseTime),
    wakeTime: time(r.wakeTime),
    sleepTime: time(r.sleepTime),
    meals,
    allergies: listOf<Allergen>(r.allergies, ["egg", "milk", "nut", "peanut", "crustacean", "fish", "soy", "wheat"]),
    conditions: listOf<Condition>(r.conditions, ["diabetes", "hypertension", "kidney", "thyroid", "gi", "gout", "other"]),
    conditionNote: str(r.conditionNote).trim(),
    medications: str(r.medications).trim(),
    pregnantOrNursing: r.pregnantOrNursing === true,
    dietType: oneOf<DietType>(r.dietType, ["normal", "pescatarian", "lacto_ovo", "vegan"], d.dietType),
    dislikedFoods: str(r.dislikedFoods).trim(),
    preferredFoods: str(r.preferredFoods).trim(),
    repeatTolerance: oneOf<RepeatTolerance>(r.repeatTolerance, ["low", "medium", "high"], d.repeatTolerance),
    budget: oneOf<Budget>(r.budget, ["low", "medium", "high"], d.budget),
    alcohol: str(r.alcohol, 100).trim(),
    usesProteinPowder: r.usesProteinPowder === true,
    calorieOverride: num(r.calorieOverride, 800, 6000),
    proteinOverrideG: num(r.proteinOverrideG, 20, 400),
    notes: str(r.notes, 2000).trim(),
  });
}

/** 입력 화면에서 뺀 항목들(식사 시간·건강 제한·생활 취향). 화면에서 고칠 수 없게 된
    값이 예전 저장분에 남아 식단에 몰래 영향을 주지 않도록, 읽고 저장할 때마다 항상
    이 기본값으로 되돌린다. 식사는 아침(집)·점심(외식)·간식(편의점)·저녁(집) 4끼로
    고정하고, 7일 모두 다른 메뉴로 짠다. */
function applyFixedDefaults(p: DietProfile): DietProfile {
  const d = emptyProfile();
  return {
    ...p,
    wakeTime: d.wakeTime,
    sleepTime: d.sleepTime,
    meals: d.meals,
    allergies: [],
    conditions: [],
    conditionNote: "",
    medications: "",
    pregnantOrNursing: false,
    dietType: "normal",
    dislikedFoods: "",
    preferredFoods: "",
    repeatTolerance: "low",
    budget: "medium",
    alcohol: "",
    usesProteinPowder: false,
  };
}

/** 예전에 저장된 프로필에 새 필드가 빠져 있어도 화면이 깨지지 않게 기본값을 채운다. */
export function withDefaults(saved: unknown): DietProfile {
  return applyFixedDefaults({ ...emptyProfile(), ...((saved ?? {}) as Partial<DietProfile>) });
}
