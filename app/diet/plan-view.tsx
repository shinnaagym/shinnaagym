// 생성된 식단 표시(저장 전 미리보기·저장된 식단·인쇄 공용). 훅이 없는 순수 표시용이라
// 서버·클라이언트 컴포넌트 어디서든 쓸 수 있다.
import { macroPercents } from "@/lib/diet/calc";
import { PLACE_LABELS } from "@/lib/diet/profile";
import { MacroSummary } from "./macro-summary";
import type { DietPlan, PlanDay } from "@/lib/diet/types";

/** 반복되는 날은 한 번만 보여준다(예: "1·3·5·7일차"). */
function groupDays(days: PlanDay[]): { label: string; day: PlanDay }[] {
  const groups: { key: string; days: number[]; day: PlanDay }[] = [];
  for (const d of days) {
    const key = JSON.stringify(d.meals);
    const g = groups.find((x) => x.key === key);
    if (g) g.days.push(d.day);
    else groups.push({ key, days: [d.day], day: d });
  }
  return groups.map((g) => ({ label: `${g.days.join("·")}일차`, day: g.day }));
}

function diffLabel(actual: number, target: number): string {
  const pct = Math.round(((actual - target) / target) * 100);
  return pct === 0 ? "목표와 같음" : `목표 대비 ${pct > 0 ? "+" : ""}${pct}%`;
}

function ratioLabel(carb: number, protein: number, fat: number): string {
  const p = macroPercents(carb, protein, fat);
  return `${p.carb}:${p.protein}:${p.fat}`;
}

export function PlanView({ plan, clientName }: { plan: DietPlan; clientName: string }) {
  const t = plan.targets;
  const groups = groupDays(plan.days);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#dfe6dc] bg-white p-5 print:border-0 print:p-0">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-widest text-[#2f5d4a]">신나아짐 맞춤 식단</p>
            <h2 className="text-xl font-semibold">{clientName} 회원님 7일 식단</h2>
          </div>
        </div>
        <div className="mt-4">
          <MacroSummary calories={t.calories} carbG={t.carbG} proteinG={t.proteinG} fatG={t.fatG} />
        </div>
        {t.warnings.length > 0 && (
          <ul className="mt-4 space-y-1 rounded-xl bg-coral/5 p-3 text-sm text-ink/80">
            {t.warnings.map((w) => (
              <li key={w}>⚠️ {w}</li>
            ))}
          </ul>
        )}
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-ink/70">
          {plan.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </div>

      {groups.map(({ label, day }) => (
        <section key={label} className="break-inside-avoid rounded-2xl border border-[#dfe6dc] bg-white print:rounded-none print:border-x-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef2ec] px-5 py-3">
            <h3 className="text-lg font-semibold">{label}</h3>
            <p className="text-sm text-ink/60">
              합계 <b className="text-ink">{day.kcal.toLocaleString()}kcal</b> · 단 {day.protein}g · 탄 {day.carb}g · 지{" "}
              {day.fat}g{" "}
              <span className="text-xs text-ink/50">(탄:단:지 {ratioLabel(day.carb, day.protein, day.fat)})</span>
              <span className="ml-1 text-xs text-ink/40">({diffLabel(day.kcal, t.calories)})</span>
            </p>
          </div>
          <div className="divide-y divide-[#eef2ec]">
            {day.meals.map((m, i) => (
              <div key={i} className="grid gap-3 px-5 py-4 sm:grid-cols-[130px_1fr]">
                <div>
                  <p className="font-semibold">
                    {m.label} <span className="font-normal text-ink/50">{m.time}</span>
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <span className="rounded bg-[#f4f6f2] px-1.5 py-0.5 text-[11px] text-ink/60">{PLACE_LABELS[m.place]}</span>
                    {m.tags.map((tag) => (
                      <span key={tag} className="rounded bg-coral/10 px-1.5 py-0.5 text-[11px] font-medium text-coral">
                        {tag}
                      </span>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-ink/50">{m.kcal}kcal</p>
                </div>
                <div>
                  <ul className="space-y-1.5">
                    {m.items.map((it, j) => (
                      <li key={`${it.foodId}-${j}`} className="flex items-baseline justify-between gap-3">
                        <span>
                          <span className="font-medium">{it.name}</span>{" "}
                          <b className="text-[#2f5d4a]">{it.grams}g</b>
                          {it.amountLabel && <span className="ml-1.5 text-xs text-ink/45">({it.amountLabel})</span>}
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-ink/45">{it.kcal}kcal</span>
                      </li>
                    ))}
                  </ul>
                  {m.tip && <p className="mt-2 text-xs text-ink/55">💡 {m.tip}</p>}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
