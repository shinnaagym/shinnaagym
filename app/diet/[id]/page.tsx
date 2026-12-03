import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/auth";
import { ACTIVITY_LABELS, calcTargets, missingRequiredFields } from "@/lib/diet/calc";
import {
  ALLERGEN_LABELS,
  CONDITION_LABELS,
  DIET_TYPE_LABELS,
  GOAL_LABELS,
  PLACE_LABELS,
} from "@/lib/diet/profile";
import { getDietClient, listDietPlans } from "@/lib/diet/store";
import { PlanBuilder } from "./plan-builder";
import { MacroSummary } from "../macro-summary";

export const dynamic = "force-dynamic";

function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-1.5 text-sm">
      <dt className="w-20 shrink-0 text-ink/50">{label}</dt>
      <dd className="flex-1">{value || <span className="text-ink/30">-</span>}</dd>
    </div>
  );
}

export default async function DietClientPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthed())) redirect("/diet");
  const id = Number((await params).id);
  const client = Number.isInteger(id) ? await getDietClient(id) : null;
  if (!client) notFound();
  const plans = await listDietPlans(id);
  const p = client.profile;
  const missing = missingRequiredFields(p);
  const t = missing.length === 0 ? calcTargets(p) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/diet" className="text-sm text-ink/50 hover:text-ink">
            ← 회원 목록
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{client.name} 회원님</h1>
        </div>
        <Link
          href={`/diet/${id}/edit`}
          className="rounded-full border border-[#c9d6c4] bg-white px-4 py-1.5 text-sm hover:border-[#2f5d4a]"
        >
          정보 수정
        </Link>
      </div>

      {t && <MacroSummary calories={t.calories} carbG={t.carbG} proteinG={t.proteinG} fatG={t.fatG} />}

      <div className="grid gap-4 md:grid-cols-2">
        <dl className="rounded-2xl border border-[#dfe6dc] bg-white p-5">
          <Row label="신체" value={`${p.gender === "male" ? "남" : "여"} · ${p.age ?? "-"}세 · ${p.heightCm ?? "-"}cm · ${p.weightKg ?? "-"}kg${p.bodyFatPct ? ` · 체지방 ${p.bodyFatPct}%` : ""}`} />
          <Row label="목표" value={`${GOAL_LABELS[p.goal]}${p.targetWeightKg ? ` → ${p.targetWeightKg}kg` : ""}${p.goal !== "maintain" && p.weeklyRateKg ? ` (주 ${p.weeklyRateKg}kg)` : ""}`} />
          <Row label="활동" value={`${ACTIVITY_LABELS[p.activityLevel]} · 운동 주 ${p.exerciseDaysPerWeek}회 ${p.exerciseMinutes}분${p.exerciseTime ? ` (${p.exerciseTime})` : ""}`} />
          <Row label="식사" value={p.meals.map((m) => `${m.label} ${m.time}(${PLACE_LABELS[m.place]})`).join(", ")} />
          <Row label="알레르기" value={p.allergies.map((a) => ALLERGEN_LABELS[a]).join(", ")} />
          <Row label="질환" value={[p.conditions.map((c) => CONDITION_LABELS[c]).join(", "), p.conditionNote].filter(Boolean).join(" — ")} />
          <Row label="식이" value={p.dietType === "normal" ? "" : DIET_TYPE_LABELS[p.dietType]} />
          <Row label="싫어함" value={p.dislikedFoods} />
          <Row label="메모" value={p.notes} />
        </dl>
        <div className="rounded-2xl border border-[#dfe6dc] bg-white p-5">
          <h2 className="font-semibold">저장된 식단</h2>
          {plans.length === 0 ? (
            <p className="mt-3 text-sm text-ink/50">아직 저장된 식단이 없어요. 아래 미리보기를 저장해보세요.</p>
          ) : (
            <ul className="mt-3 divide-y divide-[#eef2ec]">
              {plans.map((pl) => (
                <li key={pl.id}>
                  <Link href={`/diet/${id}/plans/${pl.id}`} className="flex items-center justify-between gap-2 py-2.5 hover:text-[#2f5d4a]">
                    <span className="text-sm">
                      <b>{formatDate(pl.createdAt)}</b>
                      {pl.note && <span className="ml-2 text-ink/60">{pl.note}</span>}
                    </span>
                    <span className="shrink-0 text-xs text-ink/50">{pl.plan.targets.calories.toLocaleString()}kcal →</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold">새 식단 만들기</h2>
        {t ? (
          <PlanBuilder clientId={id} profile={p} initialSeed={id * 1000 + plans.length + 1} />
        ) : (
          <div className="rounded-2xl border border-dashed border-coral/40 bg-white p-6 text-center">
            <p>식단을 짜려면 <b>{missing.join(", ")}</b> 정보가 필요해요.</p>
            <Link href={`/diet/${id}/edit`} className="mt-3 inline-block rounded-full bg-[#2f5d4a] px-4 py-2 text-sm text-white">
              정보 입력하러 가기
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
