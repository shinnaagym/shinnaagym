"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ACTIVITY_LABELS, calcTargets, macroPercents, missingRequiredFields } from "@/lib/diet/calc";
import { GOAL_LABELS } from "@/lib/diet/profile";
import type { DietProfile } from "@/lib/diet/types";

const inputCls =
  "w-full rounded-lg border border-[#d5dfd1] bg-white px-3 py-2 text-[15px] outline-none focus:border-[#2f5d4a] focus:ring-1 focus:ring-[#2f5d4a]";

function Section({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#dfe6dc] bg-white p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      {desc && <p className="mt-0.5 text-xs text-ink/55">{desc}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

/** 입력칸 하나면 <label>로 감싸고, 버튼 묶음(칩)이면 <div role="group">으로 감싼다 —
    <label> 안에 버튼이 여러 개 있으면 라벨 글자를 눌렀을 때 첫 버튼이 눌리는 문제가 있다. */
function Field({
  label,
  hint,
  wide,
  group,
  children,
}: {
  label: string;
  hint?: string;
  wide?: boolean;
  group?: boolean;
  children: ReactNode;
}) {
  const cls = `block ${wide ? "sm:col-span-2" : ""}`;
  const inner = (
    <>
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink/50">{hint}</span>}
    </>
  );
  return group ? (
    <div role="group" aria-label={label} className={cls}>
      {inner}
    </div>
  ) : (
    <label className={cls}>{inner}</label>
  );
}

function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Record<T, string>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {(Object.keys(options) as T[]).map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => onChange(k)}
          className={`rounded-full border px-3 py-1.5 text-sm transition ${
            value === k
              ? "border-[#2f5d4a] bg-[#2f5d4a] text-white"
              : "border-[#d5dfd1] bg-white text-ink/80 hover:border-[#2f5d4a]"
          }`}
        >
          {options[k]}
        </button>
      ))}
    </div>
  );
}

function toNum(v: string): number | null {
  if (v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function ClientForm({ initial, clientId }: { initial: DietProfile; clientId?: number }) {
  const router = useRouter();
  const [p, setP] = useState<DietProfile>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof DietProfile>(key: K, value: DietProfile[K]) => setP((prev) => ({ ...prev, [key]: value }));
  const numInput = (key: keyof DietProfile, placeholder?: string, step = "any") => (
    <input
      type="number"
      inputMode="decimal"
      step={step}
      placeholder={placeholder}
      value={(p[key] as number | null) ?? ""}
      onChange={(e) => set(key, toNum(e.target.value) as never)}
      className={inputCls}
    />
  );

  const missing = missingRequiredFields(p);
  const targets = useMemo(() => (missing.length === 0 ? calcTargets(p) : null), [p, missing.length]);
  const pct = targets ? macroPercents(targets.carbG, targets.proteinG, targets.fatG) : null;

  async function save() {
    setError(null);
    if (!p.name.trim()) {
      setError("회원 이름을 입력해주세요.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(clientId ? `/api/diet/clients/${clientId}` : "/api/diet/clients", {
        method: clientId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "저장하지 못했어요.");
        return;
      }
      router.push(`/diet/${data.client.id}`);
      router.refresh();
    } catch {
      setError("네트워크 오류가 발생했어요. 잠시 후 다시 시도해주세요.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!clientId) return;
    if (!confirm(`${p.name} 회원님 정보와 저장된 식단을 모두 삭제할까요? 되돌릴 수 없습니다.`)) return;
    const res = await fetch(`/api/diet/clients/${clientId}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/diet");
      router.refresh();
    } else {
      setError("삭제하지 못했어요.");
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_280px] lg:items-start">
      <div className="space-y-4">
        <Section title="1. 기본 정보" desc="칼로리 계산에 쓰입니다. 인바디가 있으면 체지방률까지 넣으면 더 정확해요.">
          <Field label="이름 *">
            <input value={p.name} onChange={(e) => set("name", e.target.value)} className={inputCls} placeholder="홍길동" />
          </Field>
          <Field label="연락처">
            <input value={p.phone} onChange={(e) => set("phone", e.target.value)} className={inputCls} placeholder="010-0000-0000" />
          </Field>
          <Field label="성별 *" group>
            <Chips options={{ female: "여성", male: "남성" }} value={p.gender} onChange={(v) => set("gender", v)} />
          </Field>
          <Field label="나이 *">{numInput("age", "예: 32", "1")}</Field>
          <Field label="키 (cm) *">{numInput("heightCm", "예: 162")}</Field>
          <Field label="현재 체중 (kg) *">{numInput("weightKg", "예: 64.5")}</Field>
          <Field label="체지방률 (%)" hint="인바디 값. 있으면 기초대사량을 더 정확하게 계산해요.">
            {numInput("bodyFatPct", "예: 30")}
          </Field>
          <Field label="골격근량 (kg)">{numInput("skeletalMuscleKg", "예: 23")}</Field>
        </Section>

        <Section title="2. 목표">
          <Field label="목표" wide group>
            <Chips options={GOAL_LABELS} value={p.goal} onChange={(v) => set("goal", v)} />
          </Field>
          <Field label="목표 체중 (kg)">{numInput("targetWeightKg", "예: 58")}</Field>
          {p.goal !== "maintain" && (
            <Field label={p.goal === "loss" ? "주당 감량 속도" : "주당 증량 속도"} hint="보통 감량은 주 0.5kg, 증량은 주 0.25kg을 권장해요.">
              <select
                value={p.weeklyRateKg ?? ""}
                onChange={(e) => set("weeklyRateKg", toNum(e.target.value))}
                className={inputCls}
              >
                {[0.25, 0.5, 0.75, 1].map((v) => (
                  <option key={v} value={v}>
                    주 {v}kg
                  </option>
                ))}
              </select>
            </Field>
          )}
        </Section>

        <Section title="3. 활동량 · 운동">
          <Field label="평소 활동량 (운동 제외)" wide group>
            <Chips options={ACTIVITY_LABELS} value={p.activityLevel} onChange={(v) => set("activityLevel", v)} />
          </Field>
          <Field label="운동 횟수 (주)">
            <select
              value={p.exerciseDaysPerWeek}
              onChange={(e) => set("exerciseDaysPerWeek", Number(e.target.value))}
              className={inputCls}
            >
              {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? "안 함" : `주 ${n}회`}
                </option>
              ))}
            </select>
          </Field>
          <Field label="1회 운동 시간 (분)">{numInput("exerciseMinutes", "60", "5")}</Field>
          <Field label="주로 운동하는 시간" hint="운동 전·후 끼니에 탄수화물을 더 배치해요.">
            <input type="time" value={p.exerciseTime} onChange={(e) => set("exerciseTime", e.target.value)} className={inputCls} />
          </Field>
        </Section>

        <Section title="4. 트레이너 직접 지정 (선택)" desc="비워두면 자동 계산값을 씁니다. 넣으면 이 값이 우선이에요.">
          <Field label="하루 칼로리 (kcal)">{numInput("calorieOverride", targets ? `자동: ${targets.calories}` : "", "10")}</Field>
          <Field label="하루 단백질 (g)">{numInput("proteinOverrideG", targets ? `자동: ${targets.proteinG}` : "", "5")}</Field>
          <Field label="메모" wide>
            <textarea value={p.notes} onChange={(e) => set("notes", e.target.value)} rows={3} className={inputCls} placeholder="상담 내용, 특이사항 등" />
          </Field>
        </Section>
      </div>

      <aside className="space-y-3 lg:sticky lg:top-20">
        <div className="rounded-2xl bg-[#2f5d4a] p-5 text-white">
          <p className="text-xs uppercase tracking-widest text-white/60">하루 목표</p>
          {targets ? (
            <>
              <p className="mt-1 text-3xl font-bold">
                {targets.calories.toLocaleString()}
                <span className="ml-1 text-base font-normal text-white/70">kcal</span>
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
                <div className="rounded-lg bg-white/10 py-2">
                  <p className="text-white/60 text-xs">탄수화물</p>
                  <p className="font-semibold">{targets.carbG}g</p>
                  <p className="text-[11px] text-white/60">{pct?.carb}%</p>
                </div>
                <div className="rounded-lg bg-white/10 py-2">
                  <p className="text-white/60 text-xs">단백질</p>
                  <p className="font-semibold">{targets.proteinG}g</p>
                  <p className="text-[11px] text-white/60">{pct?.protein}%</p>
                </div>
                <div className="rounded-lg bg-white/10 py-2">
                  <p className="text-white/60 text-xs">지방</p>
                  <p className="font-semibold">{targets.fatG}g</p>
                  <p className="text-[11px] text-white/60">{pct?.fat}%</p>
                </div>
              </div>
              <p className="mt-3 text-sm">
                탄 : 단 : 지 ={" "}
                <b>
                  {pct?.carb} : {pct?.protein} : {pct?.fat}
                </b>
              </p>
              <p className="mt-1 text-xs text-white/70">
                기초대사량 {targets.bmr.toLocaleString()} · 하루 소모량 {targets.tdee.toLocaleString()}kcal
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-white/80">{missing.join(", ")}을(를) 확인해주세요. 올바르게 입력하면 바로 계산돼요.</p>
          )}
        </div>
        {targets && targets.warnings.length > 0 && (
          <ul className="space-y-1.5 rounded-2xl border border-coral/30 bg-coral/5 p-4 text-xs text-ink/80">
            {targets.warnings.map((w) => (
              <li key={w}>⚠️ {w}</li>
            ))}
          </ul>
        )}
        {error && (
          <p className="text-sm font-medium text-coral" role="alert">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="w-full rounded-full bg-ink py-3 font-medium text-white transition hover:bg-[#2f5d4a] disabled:opacity-50"
        >
          {saving ? "저장 중..." : clientId ? "수정 내용 저장" : "회원 저장하고 식단 짜기"}
        </button>
        {clientId && (
          <button type="button" onClick={remove} className="w-full py-2 text-sm text-ink/50 hover:text-coral">
            회원 삭제
          </button>
        )}
      </aside>
    </div>
  );
}
