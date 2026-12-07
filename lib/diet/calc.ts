// 회원 정보 → 하루 목표 칼로리·탄단지 계산.
import type { ActivityLevel, DietProfile, MacroTargets } from "./types.ts";

export const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: "거의 앉아서 생활 (사무직)",
  light: "가볍게 움직임 (서서 일함, 많이 걸음)",
  moderate: "꽤 움직임 (매장·현장 근무)",
  heavy: "육체노동",
};

// 운동을 뺀 평소 활동량 계수. 운동 소모량은 아래에서 따로 더한다(이중 계산 방지).
const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.3,
  moderate: 1.4,
  heavy: 1.55,
};

const KCAL_PER_KG_FAT = 7700;

export function round(n: number, step = 1): number {
  return Math.round(n / step) * step;
}

/** 기초대사량. 체지방률이 있으면 Katch-McArdle, 없으면 Mifflin-St Jeor. */
export function calcBmr(p: Pick<DietProfile, "gender" | "age" | "heightCm" | "weightKg" | "bodyFatPct">): number {
  const w = p.weightKg ?? 0;
  if (p.bodyFatPct != null && p.bodyFatPct > 3 && p.bodyFatPct < 60) {
    const lbm = w * (1 - p.bodyFatPct / 100);
    return 370 + 21.6 * lbm;
  }
  const base = 10 * w + 6.25 * (p.heightCm ?? 0) - 5 * (p.age ?? 30);
  return p.gender === "male" ? base + 5 : base - 161;
}

/** 운동 하루 평균 소모량(MET 약 6 기준: 웨이트+유산소 섞인 PT 수준). */
export function calcExerciseKcalPerDay(p: Pick<DietProfile, "weightKg" | "exerciseDaysPerWeek" | "exerciseMinutes">): number {
  const hoursPerWeek = (Math.max(0, p.exerciseDaysPerWeek) * Math.max(0, p.exerciseMinutes)) / 60;
  // MET 6 중 안정 시(1 MET)분은 이미 BMR에 들어가 있으므로 5만 더한다.
  return (5 * (p.weightKg ?? 0) * hoursPerWeek) / 7;
}

export function missingRequiredFields(p: DietProfile): string[] {
  const missing: string[] = [];
  // 단위를 잘못 넣으면(키를 m로, 체중을 g로 등) 칼로리가 1만 kcal처럼 터무니없이
  // 나오므로, 사람 범위를 벗어난 값은 "확인 필요"로 보고 계산하지 않는다.
  const bad = (v: number | null, min: number, max: number) => v == null || v < min || v > max;
  if (bad(p.age, 10, 100)) missing.push("나이(10~100세)");
  if (bad(p.heightCm, 100, 230)) missing.push("키(100~230cm)");
  if (bad(p.weightKg, 25, 250)) missing.push("체중(25~250kg)");
  if (p.bodyFatPct != null && bad(p.bodyFatPct, 3, 60)) missing.push("체지방률(3~60%)");
  if (p.meals.length === 0) missing.push("식사 시간");
  return missing;
}

export function calcTargets(p: DietProfile): MacroTargets {
  const warnings: string[] = [];
  const weight = p.weightKg ?? 60;
  const heightM = (p.heightCm ?? 165) / 100;

  const bmr = calcBmr(p);
  const tdee = bmr * ACTIVITY_FACTOR[p.activityLevel] + calcExerciseKcalPerDay(p);

  // ── 목표 칼로리 ──
  let goal = p.goal;
  if (p.pregnantOrNursing && goal === "loss") {
    goal = "maintain";
    warnings.push("임신·수유 중에는 칼로리를 줄이지 않고 유지 칼로리로 잡았습니다. 반드시 담당 의사와 상의하세요.");
  }

  let calories = tdee;
  if (goal === "loss") {
    const rate = p.weeklyRateKg && p.weeklyRateKg > 0 ? p.weeklyRateKg : 0.5;
    let deficit = (rate * KCAL_PER_KG_FAT) / 7;
    const maxDeficit = tdee * 0.25;
    if (deficit > maxDeficit) {
      deficit = maxDeficit;
      warnings.push(
        `주 ${rate}kg 감량은 너무 빨라서, 하루 소모량의 25%(${round(maxDeficit)}kcal)까지만 줄였습니다.`,
      );
    }
    calories = tdee - deficit;
  } else if (goal === "gain") {
    const rate = p.weeklyRateKg && p.weeklyRateKg > 0 ? p.weeklyRateKg : 0.25;
    calories = tdee + Math.min((rate * KCAL_PER_KG_FAT) / 7, 500);
  }

  // 너무 낮은 칼로리 방지: 성별 최소치와 기초대사량 중 큰 값 아래로 내리지 않는다.
  const floor = Math.max(p.gender === "male" ? 1500 : 1200, bmr);
  if (calories < floor) {
    calories = floor;
    // 최소치로 올렸다면 "감량 속도를 줄였다"는 앞의 안내는 의미가 없어 지운다.
    const i = warnings.findIndex((w) => w.includes("너무 빨라서"));
    if (i >= 0) warnings.splice(i, 1);
    warnings.push(`감량 칼로리가 기초대사량 아래로 내려가지 않도록 최소 ${round(floor, 10)}kcal로 잡았습니다. 감량 속도는 주 0.5kg보다 느릴 수 있어요.`);
  }

  let calorieOverridden = false;
  if (p.calorieOverride && p.calorieOverride > 0) {
    calories = p.calorieOverride;
    calorieOverridden = true;
    if (p.calorieOverride < floor) {
      warnings.push(`직접 입력한 ${p.calorieOverride}kcal는 권장 최소치(${round(floor, 10)}kcal)보다 낮습니다.`);
    }
  }
  calories = round(calories, 10);

  // ── 단백질 ──
  // 비만인 경우 실제 체중으로 계산하면 단백질이 과하게 잡히므로, BMI 25 기준 체중을 상한으로 쓴다.
  const refWeight = Math.min(weight, 25 * heightM * heightM);
  let perKg = goal === "loss" ? 2.0 : goal === "gain" ? 1.8 : 1.6;
  // 단백질을 콩·두부로만 채워야 하면(비건, 또는 채식+달걀·우유 알레르기) 탄수화물·지방이
  // 같이 딸려와서 칼로리 안에 고단백을 맞출 수 없다. 현실적인 수준으로 낮춘다.
  const plantOnly =
    p.dietType === "vegan" ||
    (p.dietType === "lacto_ovo" && p.allergies.includes("egg") && p.allergies.includes("milk"));
  if (plantOnly && perKg > 1.4) {
    perKg = 1.4;
    warnings.push("식물성 단백질만 쓸 수 있어 단백질 목표를 체중 1kg당 1.4g으로 잡았습니다(콩·두부는 탄수화물·지방이 함께 들어 있어서).");
  }
  let proteinG = refWeight * perKg;
  if (p.conditions.includes("kidney")) {
    proteinG = Math.min(proteinG, weight * 0.8);
    warnings.push("신장질환이 있어 단백질을 체중 1kg당 0.8g 이하로 제한했습니다. 반드시 담당 의사·영양사와 확인하세요.");
  }
  if (p.proteinOverrideG && p.proteinOverrideG > 0) proteinG = p.proteinOverrideG;
  proteinG = round(proteinG, 5);

  // ── 지방 / 탄수화물 ──
  let fatG = Math.max((calories * 0.25) / 9, weight * 0.6);
  let carbG = (calories - proteinG * 4 - fatG * 9) / 4;

  if (p.conditions.includes("diabetes")) {
    const maxCarb = (calories * 0.4) / 4;
    if (carbG > maxCarb) {
      carbG = maxCarb;
      fatG = (calories - proteinG * 4 - carbG * 4) / 9;
    }
    warnings.push("당뇨가 있어 탄수화물을 총 칼로리의 40% 이하로 제한하고 흰쌀밥 대신 잡곡·현미를 썼습니다. 혈당 관리는 담당 의사 지시를 우선하세요.");
  }
  if (carbG < 50) {
    warnings.push("단백질·지방 비중이 높아 탄수화물이 50g 미만입니다. 칼로리나 단백질 지정값을 다시 확인하세요.");
    carbG = Math.max(carbG, 0);
  }

  if (p.conditions.includes("hypertension")) {
    warnings.push("고혈압이 있어 짠 음식(가공 닭가슴살, 나물·김치류, 외식 반찬)은 메뉴에서 뺐습니다.");
  }
  if (p.conditions.includes("gout")) {
    warnings.push("통풍이 있어 퓨린이 많은 음식(고등어, 새우, 소고기)은 뺐습니다.");
  }
  if (p.conditions.includes("thyroid") || p.conditions.includes("gi") || p.conditions.includes("other")) {
    warnings.push("질환 정보가 있습니다. 식단을 전달하기 전에 회원님 담당 의사 지시와 충돌하지 않는지 확인하세요.");
  }
  if (p.medications.trim()) {
    warnings.push(`복용 중인 약: ${p.medications.trim()} — 약과 음식 상호작용이 있는지 확인하세요.`);
  }

  return {
    bmr: round(bmr),
    tdee: round(tdee),
    calories,
    proteinG,
    carbG: round(carbG, 5),
    fatG: round(fatG, 5),
    waterMl: round(weight * 33, 100),
    calorieOverridden,
    warnings,
  };
}

/** 탄수화물·단백질·지방이 칼로리에서 차지하는 비율(%). 합이 100이 되도록 맞춘다. */
export function macroPercents(carbG: number, proteinG: number, fatG: number): { carb: number; protein: number; fat: number } {
  const c = carbG * 4;
  const p = proteinG * 4;
  const f = fatG * 9;
  const total = c + p + f;
  if (total <= 0) return { carb: 0, protein: 0, fat: 0 };
  const carb = Math.round((c / total) * 100);
  const protein = Math.round((p / total) * 100);
  return { carb, protein, fat: 100 - carb - protein };
}
