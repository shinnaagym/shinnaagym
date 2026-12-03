"use client";

import { useRouter } from "next/navigation";

export function DeletePlanButton({ planId, clientId }: { planId: number; clientId: number }) {
  const router = useRouter();
  async function remove() {
    if (!confirm("이 식단을 삭제할까요?")) return;
    const res = await fetch(`/api/diet/plans/${planId}`, { method: "DELETE" });
    if (res.ok) {
      router.push(`/diet/${clientId}`);
      router.refresh();
    } else {
      alert("삭제하지 못했어요.");
    }
  }
  return (
    <button type="button" onClick={remove} className="rounded-full px-4 py-1.5 text-sm text-ink/50 hover:text-coral">
      삭제
    </button>
  );
}
