"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { YearlyLedgerSummary } from "@/lib/reserves";
import { LedgerDonut } from "./ledger-donut";

function formatWon(n: number): string {
  return `₩${Math.round(n).toLocaleString("ko-KR")}`;
}
const man = (n: number) => `${(Math.round(n / 1000) / 10).toLocaleString("ko-KR")}만`;

/** 가계부 제목(연·월)을 누르면 뜨는 연간 보기 — 월별 매출·지출·급여·저수지 적립을
    한눈에 보여주고, 달을 누르면 그 달 가계부로 바로 이동한다. */
export function YearSheet({
  open,
  onClose,
  monthKey,
}: {
  open: boolean;
  onClose: () => void;
  monthKey: string;
}) {
  const router = useRouter();
  const [year, setYear] = useState(monthKey.slice(0, 4));
  const [data, setData] = useState<YearlyLedgerSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/admin/ledger/year?year=${year}`);
        const d = await res.json();
        if (!alive) return;
        if (d.summary) setData(d.summary);
        else setError(d.error ?? "불러오지 못했어요.");
      } catch {
        if (alive) setError("네트워크 오류가 발생했어요.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, year]);

  if (!open) return null;

  const shown = data?.year === year ? data : null;
  const maxRevenue = Math.max(
    1,
    ...(shown?.months.map((m) => Math.max(m.revenue, m.expenseTotal + m.payrollTotal + m.reserveDeposits)) ?? [1]),
  );

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-ink/40 px-4 overflow-y-auto py-8">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl p-6 my-auto">
        <div className="flex items-center justify-between mb-4">
          <p className="font-display text-lg">한 해 가계부</p>
          <button onClick={onClose} className="text-ink/40 hover:text-ink text-xl leading-none">
            ×
          </button>
        </div>

        <div className="flex items-center justify-center gap-4 pb-4">
          <button
            type="button"
            aria-label="이전 해"
            className="px-3 text-2xl text-ink/30 hover:text-ink transition"
            onClick={() => setYear(String(Number(year) - 1))}
          >
            ‹
          </button>
          <span className="text-lg font-bold">{year}년</span>
          <button
            type="button"
            aria-label="다음 해"
            className="px-3 text-2xl text-ink/30 hover:text-ink transition"
            onClick={() => setYear(String(Number(year) + 1))}
          >
            ›
          </button>
        </div>

        {error && <p className="text-center text-sm text-coral">{error}</p>}
        {loading && !shown && <p className="py-10 text-center text-sm text-ink/40">불러오는 중...</p>}

        {shown && (
          <>
            <div className="rounded-2xl bg-ink text-white p-5">
              <div className="text-xs opacity-80">{year}년 예상 순이익</div>
              <div className="mt-1 text-2xl font-bold">{formatWon(shown.totals.netProfit)}</div>
              <div className="mt-3 grid grid-cols-4 gap-1 text-[11px]">
                {(
                  [
                    ["매출", shown.totals.revenue],
                    ["지출", shown.totals.expenseTotal],
                    ["급여", shown.totals.payrollTotal],
                    ["저수지", shown.totals.reserveDeposits],
                  ] as const
                ).map(([l, v]) => (
                  <div key={l}>
                    <div className="opacity-70">{l}</div>
                    <div className="font-semibold">{man(v)}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-line/60 p-4">
              <h3 className="mb-3 text-sm font-semibold">{year}년 어디로 나갔을까?</h3>
              <LedgerDonut
                centerLabel="나간 돈 합계"
                size={132}
                slices={[
                  { key: "expense", label: "지출", color: "#e2734f", value: shown.totals.expenseTotal },
                  { key: "payroll", label: "급여", color: "#7fa694", value: shown.totals.payrollTotal },
                  { key: "reserve", label: "저수지 적립", color: "#9c7238", value: shown.totals.reserveDeposits },
                ]}
              />
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              {shown.months.map((m) => {
                const isCur = m.month === monthKey;
                const hasData = m.revenue > 0 || m.expenseTotal > 0 || m.payrollTotal > 0 || m.reserveDeposits > 0;
                return (
                  <button
                    key={m.month}
                    type="button"
                    onClick={() => {
                      onClose();
                      router.push(`/admin/expenses?month=${m.month}`);
                    }}
                    className={[
                      "rounded-xl p-3 text-left transition",
                      isCur ? "bg-bone ring-2 ring-coral" : "bg-bone/40 hover:bg-bone/70",
                    ].join(" ")}
                  >
                    <div className="text-sm font-bold">{Number(m.month.slice(5))}월</div>
                    {hasData ? (
                      <>
                        <div className="mt-1 text-[11px] text-ink/50">매출 {man(m.revenue)}</div>
                        <div className={`text-xs font-semibold ${m.netProfit < 0 ? "text-coral" : "text-gold-deep"}`}>
                          순이익 {man(m.netProfit)}
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line/40">
                          <div className="h-full rounded-full bg-sage" style={{ width: `${(m.revenue / maxRevenue) * 100}%` }} />
                        </div>
                      </>
                    ) : (
                      <div className="mt-1 text-[11px] text-ink/30">기록 없음</div>
                    )}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-center text-[11px] text-ink/40">달을 누르면 그 달 가계부로 이동해요</p>
          </>
        )}
      </div>
    </div>
  );
}
