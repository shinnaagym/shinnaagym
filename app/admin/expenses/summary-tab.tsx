"use client";

import { useEffect, useState } from "react";
import type { ExpenseRow } from "@/lib/db";
import type { OwnerProfitEstimate } from "@/lib/reserves";
import { LedgerDonut } from "./ledger-donut";

function formatWon(n: number): string {
  return `₩${Math.round(n).toLocaleString("ko-KR")}`;
}
const man = (n: number) => `${(Math.round(n / 1000) / 10).toLocaleString("ko-KR")}만`;

/** 요약 탭 — 예상 월순수익 히어로 카드, 나간 돈 도넛, 지출 내역 상위 항목을
    한 화면에 모아 보여준다. onOpenYear로 "한 해 가계부"도 바로 열 수 있다. */
export function SummaryTab({ monthKey, onOpenYear }: { monthKey: string; onOpenYear: () => void }) {
  const [estimate, setEstimate] = useState<OwnerProfitEstimate | null>(null);
  const [monthlyDeposits, setMonthlyDeposits] = useState<number>(0);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const [reservesRes, ledgerRes] = await Promise.all([
          fetch(`/api/admin/reserves?month=${monthKey}`),
          fetch(`/api/admin/ledger?month=${monthKey}`),
        ]);
        const reservesData = await reservesRes.json();
        const ledgerData = await ledgerRes.json();
        if (!alive) return;
        if (!reservesRes.ok) throw new Error(reservesData.error ?? "불러오지 못했어요.");
        if (!ledgerRes.ok) throw new Error(ledgerData.error ?? "불러오지 못했어요.");
        setEstimate(reservesData.ownerProfitEstimate ?? null);
        const deposits = reservesData.monthlyDeposits as Record<string, number> | undefined;
        setMonthlyDeposits(deposits ? Object.values(deposits).reduce((s, v) => s + v, 0) : 0);
        setExpenses(ledgerData.expenses ?? []);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "불러오지 못했어요.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [monthKey]);

  if (loading) {
    return <p className="text-sm text-ink/40 py-10 text-center">불러오는 중...</p>;
  }
  if (error) {
    return <p className="text-sm text-coral py-10 text-center">{error}</p>;
  }
  if (!estimate) return null;

  const byItem = new Map<string, number>();
  for (const e of expenses) byItem.set(e.item, (byItem.get(e.item) ?? 0) + e.amount * e.quantity);
  const topItems = [...byItem.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const maxItem = Math.max(1, ...topItems.map(([, v]) => v));

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-br from-coral to-[#c2492a] p-5 text-white">
        <div className="text-sm opacity-90">이번 달 예상 순수익(대표 실수령 추정)</div>
        <div className="mt-1 text-3xl font-bold">{formatWon(estimate.expectedOwnerProfit)}</div>
        <div className="mt-3 grid grid-cols-5 gap-1 text-xs">
          {(
            [
              ["매출", estimate.revenueExVat],
              ["지출", estimate.operatingExpense],
              ["급여", estimate.payrollTotal],
              ["저수지", monthlyDeposits],
              ["순수익", estimate.expectedOwnerProfit],
            ] as const
          ).map(([l, v]) => (
            <div key={l}>
              <div className="opacity-80">{l}</div>
              <div className="font-semibold">{man(v)}</div>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={onOpenYear}
          className="mt-4 w-full rounded-xl bg-white/20 py-2 text-xs font-medium hover:bg-white/30 transition"
        >
          📅 {monthKey.slice(0, 4)}년 전체 보기
        </button>
      </div>

      <div className="rounded-2xl border border-line/60 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold">이번 달 어디로 나갔을까?</h2>
        <LedgerDonut
          slices={[
            { key: "expense", label: "지출", color: "#e2734f", value: estimate.operatingExpense },
            { key: "payroll", label: "급여", color: "#7fa694", value: estimate.payrollTotal },
            { key: "reserve", label: "저수지 적립", color: "#9c7238", value: monthlyDeposits },
          ]}
        />
      </div>

      <div className="rounded-2xl border border-line/60 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold">지출 내역 상위 항목</h2>
        {topItems.length === 0 ? (
          <p className="py-3 text-center text-sm text-ink/40">아직 지출이 없어요</p>
        ) : (
          <ul className="space-y-2.5">
            {topItems.map(([item, amount]) => (
              <li key={item} className="text-sm">
                <div className="flex justify-between">
                  <span>{item}</span>
                  <span className="font-medium">{formatWon(amount)}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-bone/60">
                  <div className="h-full rounded-full bg-coral" style={{ width: `${(amount / maxItem) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
