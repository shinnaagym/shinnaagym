// 회원 정보 + 목표 칼로리 → 7일치 그램 단위 식단.
// 순수 함수라 브라우저에서 바로 미리보기를 만들고, 같은 결과를 그대로 저장한다.
import { calcTargets, round } from "./calc.ts";
import { FOOD_BY_ID, FOODS, type Food, type FoodRole } from "./foods.ts";
import type {
  DietPlan,
  DietProfile,
  MacroTargets,
  MealPlace,
  MealSlot,
  PlanDay,
  PlanItem,
  PlanMeal,
} from "./types.ts";

// ── 난수(시드 고정 → 같은 시드면 같은 식단) ─────────────────
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function parseTime(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function splitWords(text: string): string[] {
  return text
    .split(/[,\n、·/]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function matchesWord(food: Food, words: string[]): boolean {
  return words.some(
    (w) => food.name.includes(w) || (food.keywords ?? []).some((k) => k.includes(w) || w.includes(k)),
  );
}

const BREAKFAST_ONLY = new Set(["oatmeal", "whole_bread"]);

// ── 음식 후보 필터 ───────────────────────────────────────
interface FoodFilter {
  /** 절대 어기면 안 되는 조건(알레르기·채식 유형). */
  hard: (f: Food) => boolean;
  /** 지키는 게 좋지만, 후보가 하나도 없으면 풀어도 되는 조건. */
  soft: (f: Food) => boolean;
}

export function buildFoodFilter(p: DietProfile): FoodFilter {
  const disliked = splitWords(p.dislikedFoods);
  const hard = (f: Food) => {
    if (f.allergens.some((a) => p.allergies.includes(a))) return false;
    if (p.dietType === "pescatarian" && f.origin === "meat") return false;
    if (p.dietType === "lacto_ovo" && (f.origin === "meat" || f.origin === "fish" || f.origin === "seafood")) return false;
    if (p.dietType === "vegan" && f.origin !== "plant") return false;
    if (f.id === "protein_shake" && !p.usesProteinPowder) return false;
    return true;
  };
  const soft = (f: Food) => {
    if (p.conditions.includes("hypertension") && f.highSodium) return false;
    if (p.conditions.includes("gout") && f.highPurine) return false;
    if (p.conditions.includes("diabetes") && f.highGI) return false;
    if (p.budget === "low" && f.premium) return false;
    if (disliked.length > 0 && matchesWord(f, disliked)) return false;
    return true;
  };
  return { hard, soft };
}

function candidates(filter: FoodFilter, role: FoodRole, place: MealPlace, isBreakfast: boolean): Food[] {
  const base = FOODS.filter(
    (f) =>
      f.roles.includes(role) &&
      f.places.includes(place) &&
      filter.hard(f) &&
      (isBreakfast || !BREAKFAST_ONLY.has(f.id)),
  );
  const strict = base.filter(filter.soft);
  if (strict.length > 0) return strict;
  // 편의점·외식처럼 후보가 적은 곳은 집 메뉴로라도 채운다(도시락으로 싸 가는 셈).
  if (place !== "home") {
    const fallback = candidates(filter, role, "home", isBreakfast);
    if (fallback.length > 0) return fallback;
  }
  return base;
}

// ── 끼니별 목표 배분 ─────────────────────────────────────
interface SlotTarget {
  slot: MealSlot;
  tags: string[];
  isBreakfast: boolean;
  kcal: number;
  protein: number;
  carb: number;
  fat: number;
}

export function allocateSlots(p: DietProfile, t: MacroTargets): SlotTarget[] {
  const slots = [...p.meals].sort((a, b) => (parseTime(a.time) ?? 0) - (parseTime(b.time) ?? 0));
  const exStart = parseTime(p.exerciseTime);
  const exEnd = exStart != null ? exStart + Math.max(30, p.exerciseMinutes || 60) : null;
  const sleep = parseTime(p.sleepTime);

  const tagsFor: string[][] = slots.map(() => []);
  if (exStart != null && exEnd != null && p.exerciseDaysPerWeek > 0) {
    const postIdx = slots.findIndex((s) => {
      const m = parseTime(s.time);
      return m != null && m >= exEnd && m <= exEnd + 150;
    });
    if (postIdx >= 0) tagsFor[postIdx].push("운동 후");
    let preIdx = -1;
    slots.forEach((s, i) => {
      const m = parseTime(s.time);
      if (m != null && m >= exStart - 180 && m <= exStart - 30) preIdx = i;
    });
    if (preIdx >= 0) tagsFor[preIdx].push("운동 전");
  }

  const firstMealIdx = slots.findIndex((s) => s.kind === "meal");
  const w = slots.map((s) => (s.kind === "meal" ? 1 : 0.4));
  const cw = slots.map((s, i) => {
    let x = w[i];
    if (tagsFor[i].length > 0) x *= 1.3;
    const m = parseTime(s.time);
    if (sleep != null && m != null) {
      const gap = (sleep - m + 1440) % 1440;
      if (gap < 180) x *= 0.7; // 자기 직전 끼니는 탄수화물을 줄인다.
    }
    return x;
  });
  const sumW = w.reduce((a, b) => a + b, 0) || 1;
  const sumCw = cw.reduce((a, b) => a + b, 0) || 1;

  return slots.map((slot, i) => {
    const protein = (t.proteinG * w[i]) / sumW;
    const carb = (t.carbG * cw[i]) / sumCw;
    const fat = (t.fatG * w[i]) / sumW;
    return {
      slot,
      tags: tagsFor[i],
      isBreakfast: i === firstMealIdx && (parseTime(slot.time) ?? 0) < 11 * 60,
      kcal: protein * 4 + carb * 4 + fat * 9,
      protein,
      carb,
      fat,
    };
  });
}

// ── 그램 계산 ───────────────────────────────────────────
function per(f: Food, grams: number) {
  return {
    kcal: (f.kcal * grams) / 100,
    protein: (f.protein * grams) / 100,
    carb: (f.carb * grams) / 100,
    fat: (f.fat * grams) / 100,
  };
}

function clampRound(f: Food, grams: number): number {
  const step = f.unitGrams ?? f.step;
  const g = Math.round(grams / step) * step;
  return Math.min(f.maxG, Math.max(f.minG, g));
}

interface Portion {
  food: Food;
  grams: number;
}

function sumPortions(portions: Portion[]) {
  return portions.reduce(
    (acc, x) => {
      const v = per(x.food, x.grams);
      return {
        kcal: acc.kcal + v.kcal,
        protein: acc.protein + v.protein,
        carb: acc.carb + v.carb,
        fat: acc.fat + v.fat,
      };
    },
    { kcal: 0, protein: 0, carb: 0, fat: 0 },
  );
}

/** 단백질원·탄수화물원·채소·(지방원)의 그램을 목표 탄단지에 맞춰 푼다. */
function solvePortions(
  target: { protein: number; carb: number; fat: number },
  proteinFoods: Food[],
  carbFood: Food | null,
  vegFood: Food | null,
  fatFood: Food | null,
): Portion[] {
  const veg: Portion | null = vegFood ? { food: vegFood, grams: clampRound(vegFood, 100) } : null;
  let carbG = 0;
  let protG = 0;
  const mainProt = proteinFoods[0];

  for (let iter = 0; iter < 4; iter++) {
    const fixed: Portion[] = [];
    if (veg) fixed.push(veg);
    if (carbFood) fixed.push({ food: carbFood, grams: carbG });
    const otherP = sumPortions(fixed).protein;
    protG = mainProt ? Math.max(0, ((target.protein - otherP) / mainProt.protein) * 100) : 0;
    const fixed2: Portion[] = [];
    if (veg) fixed2.push(veg);
    if (mainProt) fixed2.push({ food: mainProt, grams: protG });
    const otherC = sumPortions(fixed2).carb;
    carbG = carbFood && carbFood.carb > 0 ? Math.max(0, ((target.carb - otherC) / carbFood.carb) * 100) : 0;
  }

  const portions: Portion[] = [];
  if (mainProt) portions.push({ food: mainProt, grams: clampRound(mainProt, protG) });

  // 주 단백질원이 최대량으로도 모자라면 두 번째 단백질원으로 채운다.
  const second = proteinFoods[1];
  if (mainProt && second) {
    const got = sumPortions([...portions, ...(veg ? [veg] : [])]).protein + (carbFood ? per(carbFood, carbG).protein : 0);
    const short = target.protein - got;
    if (short > 8) {
      portions.push({ food: second, grams: clampRound(second, (short / second.protein) * 100) });
    }
  }
  if (carbFood && carbG >= carbFood.minG * 0.6) {
    portions.push({ food: carbFood, grams: clampRound(carbFood, carbG) });
  }
  if (veg) portions.push(veg);

  if (fatFood) {
    const fatLeft = target.fat - sumPortions(portions).fat;
    if (fatLeft >= 3) {
      portions.push({ food: fatFood, grams: clampRound(fatFood, (fatLeft / fatFood.fat) * 100) });
    }
  }
  return portions;
}

// ── 음식 고르기(다양성·선호 반영) ─────────────────────────
class Picker {
  private recent: Map<string, number> = new Map(); // foodId → 마지막으로 쓴 날
  private rng: () => number;
  private preferred: string[];
  private gap: number;

  constructor(rng: () => number, preferred: string[], gap: number) {
    this.rng = rng;
    this.preferred = preferred;
    this.gap = gap;
  }

  pick(
    pool: Food[],
    day: number,
    exclude: Set<string> = new Set(),
    score: (f: Food) => number = () => 1,
  ): Food | null {
    const list = pool.filter((f) => !exclude.has(f.id));
    if (list.length === 0) return null;
    const weights = list.map((f) => {
      let wgt = score(f);
      if (this.preferred.length > 0 && matchesWord(f, this.preferred)) wgt *= 3;
      const last = this.recent.get(f.id);
      if (last != null && day - last < this.gap) wgt *= 0.15;
      if (last === day) wgt *= 0.2; // 같은 날 반복은 더 피한다.
      return wgt;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = this.rng() * total;
    for (let i = 0; i < list.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        this.recent.set(list[i].id, day);
        return list[i];
      }
    }
    const f = list[list.length - 1];
    this.recent.set(f.id, day);
    return f;
  }
}

function toItem(x: Portion): PlanItem {
  const v = per(x.food, x.grams);
  let amountLabel = x.food.hint ?? "";
  if (x.food.unitGrams && x.food.unitName) {
    const n = Math.round(x.grams / x.food.unitGrams);
    amountLabel = `${n}${x.food.unitName}${x.food.hint ? ` · ${x.food.hint}` : ""}`;
  }
  return {
    foodId: x.food.id,
    name: x.food.name,
    grams: x.grams,
    amountLabel,
    kcal: Math.round(v.kcal),
    protein: Math.round(v.protein),
    carb: Math.round(v.carb),
    fat: Math.round(v.fat),
  };
}

function leanScore(st: SlotTarget): (f: Food) => number {
  const allowed = Math.max(0.3, st.fat / Math.max(1, st.protein));
  return (f) => (f.protein > 0 && f.fat / f.protein > allowed ? 0.2 : 1);
}

const PLACE_TIPS: Record<MealPlace, string> = {
  home: "",
  lunchbox: "전날 밤에 도시락으로 미리 담아두세요.",
  convenience: "편의점: 영양성분표에서 나트륨을 확인하고, 드레싱·소스는 절반만.",
  out: "외식·급식: 국물은 건더기 위주로, 튀김·볶음 반찬과 양념은 피해주세요. 그램은 눈대중 기준입니다.",
};

function buildMeal(
  st: SlotTarget,
  filter: FoodFilter,
  picker: Picker,
  day: number,
): PlanMeal {
  const place = st.slot.place;
  let portions: Portion[];

  if (st.slot.kind === "snack") {
    const protPool = candidates(filter, "snackProtein", place, st.isBreakfast);
    const carbPool = candidates(filter, "snackCarb", place, st.isBreakfast);
    const fatPool = candidates(filter, "fat", place, st.isBreakfast).filter((f) => f.id !== "olive_oil");
    const prot = picker.pick(protPool, day);
    const carb = st.carb >= 8 ? picker.pick(carbPool, day) : null;
    const fat = st.fat >= 6 ? picker.pick(fatPool, day) : null;
    portions = solvePortions(st, prot ? [prot] : [], carb, null, fat);
  } else {
    const protPool = candidates(filter, "protein", place, st.isBreakfast);
    const carbPool = candidates(filter, "carb", place, st.isBreakfast);
    const vegPool = candidates(filter, "veg", place, st.isBreakfast);
    const fatPool = candidates(filter, "fat", place, st.isBreakfast);
    // 지방이 많은 단백질원(고등어·달걀 등)은 이 끼니 지방 목표가 빠듯하면 덜 고른다.
    const lean = leanScore(st);
    const prot = picker.pick(protPool, day, new Set(), lean);
    const prot2 = prot ? picker.pick(protPool, day, new Set([prot.id]), lean) : null;
    // 탄수화물 목표가 크면 감자·단호박처럼 묽은 탄수화물만으로는 양이 너무 많아진다.
    const carb = picker.pick(carbPool, day, new Set(), (f) => (st.carb > 55 && f.carb < 20 ? 0.15 : 1));
    const veg = picker.pick(vegPool, day);
    const fat = picker.pick(fatPool, day);
    portions = solvePortions(st, [prot, prot2].filter((f): f is Food => f != null), carb, veg, fat);
  }

  const items = portions.map(toItem);
  const tips = [PLACE_TIPS[place]];
  if (st.tags.includes("운동 후")) tips.push("운동 끝나고 1~2시간 안에 드세요.");
  if (st.tags.includes("운동 전")) tips.push("운동 1~2시간 전에 가볍게 드세요.");
  return {
    label: st.slot.label,
    time: st.slot.time,
    kind: st.slot.kind,
    place,
    tags: st.tags,
    items,
    tip: tips.filter(Boolean).join(" "),
    ...sumItems(items),
  };
}

function sumItems(items: { kcal: number; protein: number; carb: number; fat: number }[]) {
  return items.reduce(
    (a, x) => ({
      kcal: a.kcal + x.kcal,
      protein: a.protein + x.protein,
      carb: a.carb + x.carb,
      fat: a.fat + x.fat,
    }),
    { kcal: 0, protein: 0, carb: 0, fat: 0 },
  );
}

/** 하루 합계가 목표와 3% 넘게 차이 나면 맞춘다. 넘치면 지방원(기름·견과)부터 줄이고,
    그래도 넘치거나 모자라면 탄수화물(밥·고구마 등) 그램으로 조절한다. */
function balanceDay(meals: PlanMeal[], targetKcal: number): PlanMeal[] {
  let next = meals.map((meal) => ({ ...meal, items: [...meal.items] }));
  const tol = targetKcal * 0.03;
  const total = () => sumItems(next).kcal;
  const recompute = () => {
    next = next.map((meal) => ({ ...meal, ...sumItems(meal.items) }));
  };

  if (total() - targetKcal > tol) {
    for (const meal of next) {
      for (let i = meal.items.length - 1; i >= 0; i--) {
        const over = total() - targetKcal;
        if (over <= tol) break;
        const food = FOOD_BY_ID[meal.items[i].foodId];
        if (!food || !food.roles.includes("fat")) continue;
        const cut = Math.min(meal.items[i].kcal, over);
        const grams = meal.items[i].grams - (cut / food.kcal) * 100;
        if (grams < food.minG) meal.items.splice(i, 1);
        else meal.items[i] = toItem({ food, grams: clampRound(food, grams) });
        recompute();
      }
    }
  }

  for (let pass = 0; pass < 2; pass++) {
    const diff = targetKcal - total();
    if (Math.abs(diff) <= tol) break;
    const adjustable: { m: number; i: number; food: Food }[] = [];
    next.forEach((meal, m) =>
      meal.items.forEach((it, i) => {
        const food = FOOD_BY_ID[it.foodId];
        if (food && !food.unitGrams && (food.roles.includes("carb") || food.roles.includes("snackCarb"))) {
          adjustable.push({ m, i, food });
        }
      }),
    );
    if (adjustable.length === 0) break;
    const share = diff / adjustable.length;
    for (const { m, i, food } of adjustable) {
      const cur = next[m].items[i];
      next[m].items[i] = toItem({ food, grams: clampRound(food, cur.grams + (share / food.kcal) * 100) });
    }
    recompute();
  }

  // 증량처럼 칼로리가 높아 탄수화물이 최대치에 걸렸으면 지방원으로 마저 채운다.
  const short = targetKcal - total();
  if (short > tol) {
    const fats: { m: number; i: number; food: Food }[] = [];
    next.forEach((meal, m) =>
      meal.items.forEach((it, i) => {
        const food = FOOD_BY_ID[it.foodId];
        if (food && food.roles.includes("fat")) fats.push({ m, i, food });
      }),
    );
    for (const { m, i, food } of fats) {
      const cur = next[m].items[i];
      next[m].items[i] = toItem({ food, grams: clampRound(food, cur.grams + (short / fats.length / food.kcal) * 100) });
    }
    recompute();
  }
  return next;
}

function generalTips(p: DietProfile, t: MacroTargets): string[] {
  const tips: string[] = [];
  tips.push(`물은 하루 ${(t.waterMl / 1000).toFixed(1)}L 정도 나눠서 드세요.`);
  tips.push("그램은 조리된 상태 기준입니다. 처음 1~2주는 주방 저울로 재보면 눈대중이 금방 잡힙니다.");
  if (p.meals.some((m) => m.place === "home" || m.place === "lunchbox")) {
    tips.push("닭가슴살·밥·고구마는 2~3일치를 한 번에 조리해 냉장 보관하면 편합니다.");
  }
  const alcohol = p.alcohol.trim();
  if (alcohol && !/^(없음|안\s*마심|x|X|-)$/.test(alcohol)) {
    tips.push(`음주(${alcohol}): 마시는 날은 그날 식단의 밥·고구마를 절반으로 줄이고, 안주는 단백질 위주로 고르세요.`);
  }
  const sleep = parseTime(p.sleepTime);
  if (sleep != null) {
    const late = p.meals.filter((m) => {
      const mm = parseTime(m.time);
      return mm != null && (sleep - mm + 1440) % 1440 < 120 && m.kind === "meal";
    });
    if (late.length > 0) tips.push(`${late.map((m) => m.label).join(", ")}이(가) 잠들기 2시간 이내라 가볍게 구성했습니다.`);
  }
  return tips;
}

/** 반복 허용 정도에 따라 며칠치를 새로 만들고 나머지는 돌려쓴다. */
const UNIQUE_DAYS: Record<DietProfile["repeatTolerance"], number> = { low: 7, medium: 4, high: 2 };
const REPEAT_GAP: Record<DietProfile["repeatTolerance"], number> = { low: 3, medium: 2, high: 1 };

export function generatePlan(p: DietProfile, seed: number, targets?: MacroTargets): DietPlan {
  const t = targets ?? calcTargets(p);
  const rng = mulberry32(seed);
  const filter = buildFoodFilter(p);
  const picker = new Picker(rng, splitWords(p.preferredFoods), REPEAT_GAP[p.repeatTolerance]);
  const slots = allocateSlots(p, t);

  const unique = UNIQUE_DAYS[p.repeatTolerance];
  const uniqueDays: PlanMeal[][] = [];
  for (let d = 1; d <= unique; d++) {
    const meals = slots.map((st) => buildMeal(st, filter, picker, d));
    uniqueDays.push(balanceDay(meals, t.calories));
  }

  const days: PlanDay[] = [];
  for (let d = 1; d <= 7; d++) {
    const meals = uniqueDays[(d - 1) % unique];
    const tot = sumItems(meals);
    days.push({ day: d, meals, ...tot });
  }

  return {
    generatedAt: new Date().toISOString(),
    seed,
    targets: t,
    days,
    tips: generalTips(p, t),
  };
}

export { round };
