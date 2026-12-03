// 하루에 먹어야 하는 칼로리와 탄·단·지 비율을 한눈에 보여주는 카드. 훅이 없어
// 서버·클라이언트 컴포넌트 어디서든 쓴다(식단 화면·인쇄물·회원 정보 입력 화면).
import { macroPercents } from "@/lib/diet/calc";

const MACROS = [
  { key: "carb", label: "탄수화물", color: "#e2a34f" },
  { key: "protein", label: "단백질", color: "#2f5d4a" },
  { key: "fat", label: "지방", color: "#e2734f" },
] as const;

export function MacroSummary({
  calories,
  carbG,
  proteinG,
  fatG,
  compact,
}: {
  calories: number;
  carbG: number;
  proteinG: number;
  fatG: number;
  /** 좁은 사이드바용 — 바깥 여백·제목을 줄인다. */
  compact?: boolean;
}) {
  const pct = macroPercents(carbG, proteinG, fatG);
  const grams = { carb: carbG, protein: proteinG, fat: fatG };

  return (
    <div className={`break-inside-avoid rounded-xl border border-[#dfe6dc] bg-[#f8faf7] ${compact ? "p-3" : "p-4"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm text-ink/60">하루에 드셔야 하는 양</p>
        <p className="text-sm text-ink/60">
          탄 : 단 : 지 ={" "}
          <b className="text-ink">
            {pct.carb} : {pct.protein} : {pct.fat}
          </b>
        </p>
      </div>
      <p className={`font-bold text-[#2f5d4a] ${compact ? "text-2xl" : "text-3xl"}`}>
        {calories.toLocaleString()}
        <span className="ml-1 text-base font-medium">kcal</span>
      </p>

      <div className="mt-3 flex h-3 overflow-hidden rounded-full" role="img" aria-label={`탄수화물 ${pct.carb}%, 단백질 ${pct.protein}%, 지방 ${pct.fat}%`}>
        {MACROS.map((m) => (
          <div key={m.key} style={{ width: `${pct[m.key]}%`, background: m.color }} />
        ))}
      </div>

      <div className={`mt-3 grid grid-cols-3 gap-2 text-center ${compact ? "text-xs" : "text-sm"}`}>
        {MACROS.map((m) => (
          <div key={m.key} className="rounded-lg bg-white px-1 py-2">
            <p className="flex items-center justify-center gap-1 text-ink/60">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: m.color }} />
              {m.label}
            </p>
            <p className="mt-0.5 font-semibold">
              {grams[m.key]}g <span className="font-normal text-ink/50">({pct[m.key]}%)</span>
            </p>
            <p className="text-[11px] text-ink/40">{(grams[m.key] * (m.key === "fat" ? 9 : 4)).toLocaleString()}kcal</p>
          </div>
        ))}
      </div>
    </div>
  );
}
