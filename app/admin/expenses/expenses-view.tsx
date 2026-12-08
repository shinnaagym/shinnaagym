"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ExpenseRow } from "@/lib/db";
import { ExpensesTab } from "./expenses-tab";
import { ReserveDashboard } from "./reserve-dashboard";
import { FixedCostsSection } from "./fixed-costs-section";
import { SummaryTab } from "./summary-tab";
import { YearSheet } from "./year-sheet";

type LedgerTab = "summary" | "expenses" | "fixed" | "reserves" | "payments";

const TAB_LABELS: Record<LedgerTab, string> = {
  summary: "요약",
  expenses: "지출",
  fixed: "고정비",
  reserves: "저수지",
  payments: "결제내역",
};

function addMonthsToMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  return `${y}년 ${Number(m)}월`;
}

function formatWon(n: number): string {
  return `₩${n.toLocaleString("ko-KR")}`;
}

export function ExpensesView({ monthKey }: { monthKey: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<LedgerTab>("summary");
  const [yearOpen, setYearOpen] = useState(false);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [paymentTotals, setPaymentTotals] = useState({ card: 0, transfer: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  async function loadLedger() {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/ledger?month=${monthKey}`);
      const data = await res.json();
      if (res.ok) {
        setExpenses(data.expenses);
        setPaymentTotals(data.paymentTotals);
      } else {
        setLoadError(data.error ?? "불러오기에 실패했어요.");
      }
    } catch {
      setLoadError("네트워크 오류가 발생했어요.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void (async () => {
      await loadLedger();
    })();
    // 탭을 바꿀 때마다 새로 조회할 필요는 없고, 달이 바뀔 때만 다시 불러온다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthKey]);

  function goToMonth(key: string) {
    router.push(`/admin/expenses?month=${key}`);
  }

  return (
    <div>
      <div className="flex items-center gap-1 mb-1">
        <button
          type="button"
          onClick={() => goToMonth(addMonthsToMonthKey(monthKey, -1))}
          aria-label="이전 달"
          className="px-2 text-xl text-ink/30 hover:text-ink transition"
        >
          ‹
        </button>
        <button
          type="button"
          onClick={() => setYearOpen(true)}
          className="flex items-center gap-1 font-display text-xl"
        >
          {formatMonthLabel(monthKey)} 가계부
          <span className="text-sm text-ink/30">▾</span>
        </button>
        <button
          type="button"
          onClick={() => goToMonth(addMonthsToMonthKey(monthKey, 1))}
          aria-label="다음 달"
          className="px-2 text-xl text-ink/30 hover:text-ink transition"
        >
          ›
        </button>
      </div>
      <p className="text-xs text-ink/40 mb-4">제목을 누르면 한 해 전체를 월별로 볼 수 있어요.</p>

      <nav className="inline-flex items-center gap-0.5 rounded-full bg-bone/70 p-1 mb-6 flex-wrap">
        {(Object.keys(TAB_LABELS) as LedgerTab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={[
              "px-3.5 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors",
              tab === t ? "bg-coral text-white shadow-sm" : "text-ink/60 hover:text-ink",
            ].join(" ")}
          >
            {TAB_LABELS[t]}
          </button>
        ))}
      </nav>

      {loadError && <p className="text-sm text-coral mb-4">{loadError}</p>}

      {tab === "summary" && <SummaryTab monthKey={monthKey} onOpenYear={() => setYearOpen(true)} />}

      {tab === "expenses" && (
        <ExpensesTab monthKey={monthKey} expenses={expenses} loading={loading} onChanged={loadLedger} />
      )}

      {tab === "fixed" && <FixedCostsSection onChanged={loadLedger} />}

      {tab === "reserves" && <ReserveDashboard monthKey={monthKey} />}

      {tab === "payments" && (
        <div className="rounded-2xl bg-white border border-line/60 shadow-sm px-5 py-4 max-w-sm">
          <p className="font-display text-base mb-3">{formatMonthLabel(monthKey)} 결제 내역</p>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-ink/60">카드결제</span>
              <span className="font-medium">{formatWon(paymentTotals.card)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-ink/60">계좌이체</span>
              <span className="font-medium">{formatWon(paymentTotals.transfer)}</span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-line/60">
              <span className="text-ink/60">합계</span>
              <span className="font-semibold">
                {formatWon(paymentTotals.card + paymentTotals.transfer)}
              </span>
            </div>
          </div>
        </div>
      )}

      <Link
        href="/admin/payroll"
        className="mt-6 flex items-center justify-between rounded-2xl bg-white border border-line/60 shadow-sm px-5 py-4 text-sm hover:border-coral/50 transition"
      >
        <span className="font-medium">급여 계산</span>
        <span className="text-ink/40">코치별 급여를 계산하고 이력을 확인하세요 →</span>
      </Link>

      <YearSheet open={yearOpen} onClose={() => setYearOpen(false)} monthKey={monthKey} />
    </div>
  );
}
