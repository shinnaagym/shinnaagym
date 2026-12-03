"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { generatePlan } from "@/lib/diet/planner";
import type { DietProfile } from "@/lib/diet/types";
import { PlanView } from "../plan-view";

export function PlanBuilder({
  clientId,
  profile,
  initialSeed,
}: {
  clientId: number;
  profile: DietProfile;
  initialSeed: number;
}) {
  const router = useRouter();
  const [seed, setSeed] = useState(initialSeed);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan = useMemo(() => generatePlan(profile, seed), [profile, seed]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/diet/clients/${clientId}/plans`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seed, note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "저장하지 못했어요.");
        return;
      }
      router.push(`/diet/${clientId}/plans/${data.plan.id}`);
      router.refresh();
    } catch {
      setError("네트워크 오류가 발생했어요.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-col gap-2 rounded-2xl border border-[#2f5d4a]/30 bg-[#e7efe4] p-4 sm:flex-row sm:items-center">
        <p className="flex-1 text-sm text-[#244a3a]">
          미리보기예요. 마음에 들 때까지 다시 짠 뒤 저장하세요.
        </p>
        <button
          type="button"
          onClick={() => setSeed(Math.floor(Math.random() * 1_000_000_000))}
          className="rounded-full border border-[#2f5d4a] bg-white px-4 py-2 text-sm font-medium text-[#2f5d4a] hover:bg-[#f4f6f2]"
        >
          🔄 다른 메뉴로 다시 짜기
        </button>
      </div>

      <PlanView plan={plan} clientName={profile.name} />

      <div className="sticky bottom-3 mt-5 flex flex-col gap-2 rounded-2xl border border-[#dfe6dc] bg-white/95 p-3 shadow-lg backdrop-blur sm:flex-row">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="메모 (선택) 예: 1주차, 체중 64kg 기준"
          className="flex-1 rounded-lg border border-[#d5dfd1] px-3 py-2 text-sm outline-none focus:border-[#2f5d4a]"
        />
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="rounded-full bg-[#2f5d4a] px-5 py-2 text-sm font-medium text-white hover:bg-[#244a3a] disabled:opacity-50"
        >
          {saving ? "저장 중..." : "이 식단 저장"}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-coral">{error}</p>}
    </div>
  );
}
