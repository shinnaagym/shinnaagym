// 식단 생성에 쓰는 음식 데이터베이스.
// 영양성분은 100g(또는 100ml)당 값으로, 식약처 식품영양성분DB와 시판 제품 표기를
// 참고한 "식단 짜기용 근사치"다. 조리된 상태(밥·삶은 고기 등) 기준이라 회원님이
// 저울에 올려 잰 무게 그대로 쓸 수 있다.
import type { Allergen, MealPlace } from "./types.ts";

export type FoodRole = "carb" | "protein" | "veg" | "fat" | "snackProtein" | "snackCarb";

/** 식이 유형(채식 등) 판단용 원재료 분류. */
export type FoodOrigin = "meat" | "fish" | "seafood" | "egg" | "dairy" | "plant";

export interface Food {
  id: string;
  name: string;
  kcal: number;
  protein: number;
  carb: number;
  fat: number;
  roles: FoodRole[];
  places: MealPlace[];
  origin: FoodOrigin;
  allergens: Allergen[];
  /** 그램 대신 개수로 주는 음식(달걀, 편의점 팩 등)의 1개 무게. */
  unitGrams?: number;
  unitName?: string; // "개", "팩", "스쿱"...
  step: number; // 그램 반올림 단위
  minG: number;
  maxG: number;
  /** 저울 없이 가늠할 때 쓰는 설명(예: "밥 1공기 ≈ 210g"). */
  hint?: string;
  highSodium?: boolean;
  highPurine?: boolean;
  highGI?: boolean;
  premium?: boolean;
  /** 동의어 — "싫어하는 음식" 매칭에 쓴다. */
  keywords?: string[];
}

const ALL: MealPlace[] = ["home", "lunchbox"];
const CVS: MealPlace[] = ["convenience"];
const OUT: MealPlace[] = ["out"];

export const FOODS: Food[] = [
  // ── 탄수화물 ───────────────────────────────────────────
  { id: "brown_rice", name: "현미밥", kcal: 153, protein: 3, carb: 33, fat: 0.9, roles: ["carb"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 50, maxG: 300, hint: "밥 1공기 ≈ 210g", keywords: ["밥", "현미"] },
  { id: "multigrain_rice", name: "잡곡밥", kcal: 148, protein: 3.3, carb: 32, fat: 0.6, roles: ["carb"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 50, maxG: 300, hint: "밥 1공기 ≈ 210g", keywords: ["밥", "잡곡"] },
  { id: "white_rice", name: "백미밥", kcal: 145, protein: 2.6, carb: 32, fat: 0.3, roles: ["carb"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 50, maxG: 300, hint: "밥 1공기 ≈ 210g", highGI: true, keywords: ["밥", "흰밥", "쌀밥"] },
  { id: "sweet_potato", name: "고구마(찐것)", kcal: 130, protein: 1.4, carb: 30, fat: 0.2, roles: ["carb", "snackCarb"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 50, maxG: 300, hint: "중간 크기 1개 ≈ 150g", keywords: ["고구마"] },
  { id: "potato", name: "감자(찐것)", kcal: 75, protein: 2, carb: 17, fat: 0.1, roles: ["carb"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 80, maxG: 300, hint: "중간 크기 1개 ≈ 150g", keywords: ["감자"] },
  { id: "oatmeal", name: "오트밀(건조)", kcal: 380, protein: 13, carb: 66, fat: 7, roles: ["carb"], places: ["home"], origin: "plant", allergens: [], step: 5, minG: 20, maxG: 90, hint: "밥숟가락 1스푼 ≈ 8g · 우유나 물에 불려서", keywords: ["오트밀", "귀리"] },
  { id: "whole_bread", name: "통밀빵", kcal: 250, protein: 10, carb: 43, fat: 3.5, roles: ["carb"], places: ALL, origin: "plant", allergens: ["wheat"], step: 5, minG: 30, maxG: 120, hint: "식빵 1장 ≈ 35g", keywords: ["빵", "통밀", "식빵"] },
  { id: "pumpkin", name: "단호박(찐것)", kcal: 60, protein: 1.5, carb: 14, fat: 0.2, roles: ["carb"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 100, maxG: 300, keywords: ["단호박", "호박"] },
  { id: "banana", name: "바나나", kcal: 90, protein: 1.1, carb: 23, fat: 0.3, roles: ["snackCarb"], places: ["home", "lunchbox", "convenience"], origin: "plant", allergens: [], unitGrams: 100, unitName: "개", step: 50, minG: 50, maxG: 200, hint: "껍질 벗긴 1개 ≈ 100g", keywords: ["바나나"] },
  { id: "apple", name: "사과", kcal: 55, protein: 0.2, carb: 14, fat: 0.1, roles: ["snackCarb"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 80, maxG: 250, hint: "중간 크기 1/2개 ≈ 150g", keywords: ["사과"] },
  { id: "blueberry", name: "블루베리", kcal: 57, protein: 0.7, carb: 14, fat: 0.3, roles: ["snackCarb"], places: ["home"], origin: "plant", allergens: [], step: 10, minG: 50, maxG: 200, premium: true, keywords: ["블루베리", "베리"] },
  { id: "cherry_tomato", name: "방울토마토", kcal: 20, protein: 1, carb: 4, fat: 0.2, roles: ["snackCarb", "veg"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 50, maxG: 200, hint: "1알 ≈ 15g", keywords: ["토마토"] },

  // ── 단백질 ─────────────────────────────────────────────
  { id: "chicken_breast", name: "닭가슴살(삶거나 구운것)", kcal: 165, protein: 31, carb: 0, fat: 3.6, roles: ["protein"], places: ALL, origin: "meat", allergens: [], step: 10, minG: 60, maxG: 250, hint: "손바닥 크기 ≈ 100g", keywords: ["닭", "닭가슴살", "치킨"] },
  { id: "pork_tenderloin", name: "돼지 안심(구운것)", kcal: 160, protein: 28, carb: 0, fat: 5, roles: ["protein"], places: ALL, origin: "meat", allergens: [], step: 10, minG: 60, maxG: 250, keywords: ["돼지", "돼지고기", "안심"] },
  { id: "beef_lean", name: "소고기 우둔/홍두깨(구운것)", kcal: 180, protein: 30, carb: 0, fat: 6, roles: ["protein"], places: ALL, origin: "meat", allergens: [], step: 10, minG: 60, maxG: 250, premium: true, highPurine: true, keywords: ["소고기", "쇠고기", "소"] },
  { id: "salmon", name: "연어(구운것)", kcal: 200, protein: 22, carb: 0, fat: 12, roles: ["protein"], places: ["home"], origin: "fish", allergens: ["fish"], step: 10, minG: 60, maxG: 200, premium: true, keywords: ["연어", "생선"] },
  { id: "mackerel", name: "고등어(구운것)", kcal: 230, protein: 21, carb: 0, fat: 16, roles: ["protein"], places: ["home"], origin: "fish", allergens: ["fish"], step: 10, minG: 60, maxG: 180, highPurine: true, keywords: ["고등어", "생선"] },
  { id: "white_fish", name: "흰살생선(대구·동태 구이)", kcal: 90, protein: 20, carb: 0, fat: 1, roles: ["protein"], places: ["home"], origin: "fish", allergens: ["fish"], step: 10, minG: 80, maxG: 300, keywords: ["대구", "동태", "생선"] },
  { id: "shrimp", name: "새우(삶은것)", kcal: 99, protein: 24, carb: 0.2, fat: 0.3, roles: ["protein"], places: ALL, origin: "seafood", allergens: ["crustacean"], step: 10, minG: 60, maxG: 250, premium: true, highPurine: true, keywords: ["새우", "해산물"] },
  { id: "tuna_can", name: "참치캔(기름 뺀 것)", kcal: 115, protein: 25, carb: 0, fat: 1, roles: ["protein"], places: ALL, origin: "fish", allergens: ["fish"], step: 10, minG: 50, maxG: 200, hint: "작은 캔 1개 ≈ 85g(기름 뺀 무게)", keywords: ["참치", "생선"] },
  { id: "tofu", name: "두부", kcal: 90, protein: 9, carb: 2, fat: 5, roles: ["protein"], places: ALL, origin: "plant", allergens: ["soy"], step: 10, minG: 100, maxG: 350, hint: "두부 1모 ≈ 300g", keywords: ["두부", "콩"] },
  { id: "egg", name: "달걀(삶은것)", kcal: 150, protein: 12.6, carb: 0.8, fat: 10, roles: ["protein", "snackProtein"], places: ALL, origin: "egg", allergens: ["egg"], unitGrams: 50, unitName: "개", step: 50, minG: 50, maxG: 150, keywords: ["달걀", "계란"] },
  { id: "egg_white", name: "달걀흰자", kcal: 50, protein: 11, carb: 0.7, fat: 0, roles: ["protein"], places: ["home"], origin: "egg", allergens: ["egg"], step: 10, minG: 60, maxG: 300, hint: "흰자 1개 ≈ 33g", keywords: ["달걀", "계란", "흰자"] },
  { id: "chickpea", name: "병아리콩(삶은것)", kcal: 164, protein: 9, carb: 27, fat: 2.6, roles: ["protein"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 60, maxG: 200, keywords: ["병아리콩", "콩"] },
  { id: "greek_yogurt", name: "그릭요거트(무가당)", kcal: 95, protein: 9, carb: 5, fat: 4, roles: ["snackProtein"], places: ["home", "lunchbox", "convenience"], origin: "dairy", allergens: ["milk"], step: 10, minG: 80, maxG: 250, keywords: ["요거트", "요구르트", "유제품"] },
  { id: "low_fat_milk", name: "저지방우유", kcal: 40, protein: 3.3, carb: 5, fat: 1, roles: ["snackProtein"], places: ["home", "convenience"], origin: "dairy", allergens: ["milk"], step: 10, minG: 100, maxG: 300, hint: "단위: ml · 1컵 ≈ 200ml", keywords: ["우유", "유제품"] },
  { id: "soy_milk", name: "무가당 두유", kcal: 47, protein: 4, carb: 2.5, fat: 2.3, roles: ["snackProtein"], places: ["home", "lunchbox", "convenience"], origin: "plant", allergens: ["soy"], unitGrams: 190, unitName: "팩", step: 190, minG: 190, maxG: 380, hint: "단위: ml · 1팩 190ml", keywords: ["두유", "콩"] },
  { id: "protein_shake", name: "프로틴 쉐이크(파우더)", kcal: 400, protein: 80, carb: 10, fat: 5, roles: ["snackProtein"], places: ["home", "lunchbox"], origin: "dairy", allergens: ["milk"], unitGrams: 30, unitName: "스쿱", step: 30, minG: 30, maxG: 60, hint: "물 250ml에 타서", keywords: ["프로틴", "단백질 보충제"] },

  // ── 채소 ───────────────────────────────────────────────
  { id: "broccoli", name: "브로콜리(데친것)", kcal: 30, protein: 3, carb: 6, fat: 0.4, roles: ["veg"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 80, maxG: 200, keywords: ["브로콜리"] },
  { id: "salad_greens", name: "샐러드 채소(+발사믹 1스푼)", kcal: 30, protein: 1.5, carb: 5, fat: 0.3, roles: ["veg"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 80, maxG: 200, hint: "두 주먹 ≈ 100g", keywords: ["샐러드", "양상추"] },
  { id: "cabbage", name: "양배추(찐것)", kcal: 25, protein: 1.3, carb: 5.5, fat: 0.1, roles: ["veg"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 80, maxG: 200, keywords: ["양배추"] },
  { id: "mushroom", name: "버섯볶음(기름 약간)", kcal: 45, protein: 3, carb: 5, fat: 1.5, roles: ["veg"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 80, maxG: 200, keywords: ["버섯"] },
  { id: "spinach", name: "시금치나물", kcal: 40, protein: 3, carb: 4, fat: 1.5, roles: ["veg"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 70, maxG: 150, highSodium: true, keywords: ["시금치", "나물"] },
  { id: "paprika_cucumber", name: "파프리카·오이 스틱", kcal: 22, protein: 0.8, carb: 5, fat: 0.2, roles: ["veg"], places: ALL, origin: "plant", allergens: [], step: 10, minG: 80, maxG: 200, keywords: ["파프리카", "오이"] },

  // ── 지방 ───────────────────────────────────────────────
  { id: "almond", name: "아몬드", kcal: 600, protein: 21, carb: 20, fat: 52, roles: ["fat"], places: ["home", "lunchbox", "convenience"], origin: "plant", allergens: ["nut"], step: 5, minG: 10, maxG: 30, hint: "10알 ≈ 12g", keywords: ["아몬드", "견과", "견과류"] },
  { id: "avocado", name: "아보카도", kcal: 160, protein: 2, carb: 9, fat: 15, roles: ["fat"], places: ["home"], origin: "plant", allergens: [], step: 10, minG: 30, maxG: 100, premium: true, hint: "1/2개 ≈ 70g", keywords: ["아보카도"] },
  { id: "olive_oil", name: "올리브유(조리·드레싱)", kcal: 900, protein: 0, carb: 0, fat: 100, roles: ["fat"], places: ALL, origin: "plant", allergens: [], step: 5, minG: 5, maxG: 15, hint: "1티스푼 ≈ 5g", keywords: ["올리브유", "기름"] },
  { id: "peanut_butter", name: "땅콩버터(무가당)", kcal: 590, protein: 25, carb: 20, fat: 50, roles: ["fat"], places: ["home"], origin: "plant", allergens: ["peanut"], step: 5, minG: 10, maxG: 30, hint: "1스푼 ≈ 15g", keywords: ["땅콩", "땅콩버터"] },

  // ── 편의점 ─────────────────────────────────────────────
  { id: "cvs_rice", name: "즉석 현미밥", kcal: 150, protein: 3, carb: 32, fat: 1, roles: ["carb"], places: CVS, origin: "plant", allergens: [], unitGrams: 130, unitName: "개", step: 130, minG: 130, maxG: 260, hint: "작은 공기 130g짜리", keywords: ["밥", "현미"] },
  { id: "cvs_sweet_potato", name: "편의점 군고구마", kcal: 130, protein: 1.4, carb: 30, fat: 0.2, roles: ["carb", "snackCarb"], places: CVS, origin: "plant", allergens: [], unitGrams: 120, unitName: "팩", step: 120, minG: 120, maxG: 240, keywords: ["고구마"] },
  { id: "cvs_chicken", name: "편의점 닭가슴살", kcal: 115, protein: 23, carb: 2, fat: 1.5, roles: ["protein"], places: CVS, origin: "meat", allergens: [], unitGrams: 100, unitName: "팩", step: 100, minG: 100, maxG: 200, highSodium: true, keywords: ["닭", "닭가슴살"] },
  { id: "cvs_egg", name: "편의점 구운란", kcal: 150, protein: 12.6, carb: 0.8, fat: 10, roles: ["protein", "snackProtein"], places: CVS, origin: "egg", allergens: ["egg"], unitGrams: 50, unitName: "개", step: 50, minG: 100, maxG: 150, keywords: ["달걀", "계란"] },
  { id: "cvs_protein_drink", name: "단백질 음료(250ml)", kcal: 60, protein: 8, carb: 2, fat: 1.2, roles: ["snackProtein", "protein"], places: CVS, origin: "dairy", allergens: ["milk"], unitGrams: 250, unitName: "개", step: 250, minG: 250, maxG: 250, hint: "단백질 20g 내외 제품", keywords: ["단백질음료", "프로틴"] },
  { id: "cvs_salad", name: "편의점 샐러드(드레싱 절반)", kcal: 45, protein: 2, carb: 6, fat: 1.5, roles: ["veg"], places: CVS, origin: "plant", allergens: [], unitGrams: 150, unitName: "팩", step: 150, minG: 150, maxG: 150, keywords: ["샐러드"] },

  // ── 외식·급식(그램은 눈대중 기준) ───────────────────────
  { id: "out_rice", name: "밥(식당·급식)", kcal: 145, protein: 2.6, carb: 32, fat: 0.3, roles: ["carb"], places: OUT, origin: "plant", allergens: [], step: 10, minG: 70, maxG: 300, hint: "1공기 ≈ 210g · 숟가락 1술 ≈ 15g", keywords: ["밥"] },
  { id: "out_protein", name: "고기·생선 반찬(구이·수육 위주)", kcal: 190, protein: 22, carb: 3, fat: 10, roles: ["protein"], places: OUT, origin: "meat", allergens: [], step: 10, minG: 60, maxG: 200, hint: "손바닥 크기·두께 ≈ 100g", highSodium: true, keywords: ["고기", "생선"] },
  { id: "out_tofu_egg", name: "두부·달걀 반찬", kcal: 130, protein: 10, carb: 3, fat: 8, roles: ["protein"], places: OUT, origin: "egg", allergens: ["egg", "soy"], step: 10, minG: 80, maxG: 200, keywords: ["두부", "달걀", "계란"] },
  { id: "out_veg", name: "나물·채소 반찬 2가지", kcal: 45, protein: 2, carb: 6, fat: 1.5, roles: ["veg"], places: OUT, origin: "plant", allergens: [], step: 10, minG: 100, maxG: 200, highSodium: true, keywords: ["나물", "채소"] },
];

export const FOOD_BY_ID: Record<string, Food> = Object.fromEntries(FOODS.map((f) => [f.id, f]));
