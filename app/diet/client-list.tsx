"use client";

import Link from "next/link";
import { useState } from "react";
import { GOAL_LABELS } from "@/lib/diet/profile";
import type { GoalType } from "@/lib/diet/types";

export interface ClientListItem {
  id: number;
  name: string;
  phone: string;
  goal: GoalType;
  weightKg: number | null;
  targetWeightKg: number | null;
  calories: number | null;
  planCount: number;
  updatedAt: string;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
}

export function ClientList({ clients }: { clients: ClientListItem[] }) {
  const [q, setQ] = useState("");
  const filtered = clients.filter((c) => !q.trim() || c.name.includes(q.trim()) || c.phone.includes(q.trim()));

  if (clients.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#c9d6c4] bg-white px-6 py-14 text-center">
        <p className="text-lg font-medium">아직 등록된 회원이 없어요</p>
        <p className="mt-1 text-sm text-ink/60">회원님 정보를 입력하면 식단이 자동으로 만들어집니다.</p>
        <Link
          href="/diet/new"
          className="mt-5 inline-block rounded-full bg-[#2f5d4a] px-5 py-2 text-sm font-medium text-white hover:bg-[#244a3a]"
        >
          첫 회원 등록하기
        </Link>
      </div>
    );
  }

  return (
    <div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="이름·연락처 검색"
        className="mb-4 w-full rounded-xl border border-[#dfe6dc] bg-white px-4 py-2.5 outline-none focus:border-[#2f5d4a] sm:max-w-xs"
      />
      <ul className="grid gap-3 sm:grid-cols-2">
        {filtered.map((c) => (
          <li key={c.id}>
            <Link
              href={`/diet/${c.id}`}
              className="block rounded-2xl border border-[#dfe6dc] bg-white p-4 transition hover:border-[#2f5d4a] hover:shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-semibold">{c.name}</p>
                  <p className="text-xs text-ink/50">{c.phone || "연락처 없음"}</p>
                </div>
                <span className="rounded-full bg-[#e7efe4] px-2.5 py-0.5 text-xs font-medium text-[#2f5d4a]">
                  {GOAL_LABELS[c.goal]}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink/70">
                <span>
                  {c.weightKg ?? "-"}kg{c.targetWeightKg ? ` → ${c.targetWeightKg}kg` : ""}
                </span>
                <span>{c.calories ? `${c.calories.toLocaleString()}kcal/일` : "정보 입력 필요"}</span>
                <span>저장된 식단 {c.planCount}개</span>
              </div>
              <p className="mt-2 text-xs text-ink/40">최근 수정 {formatDate(c.updatedAt)}</p>
            </Link>
          </li>
        ))}
      </ul>
      {filtered.length === 0 && <p className="py-8 text-center text-sm text-ink/50">검색 결과가 없어요.</p>}
    </div>
  );
}
