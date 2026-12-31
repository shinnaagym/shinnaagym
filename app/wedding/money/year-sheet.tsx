"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Bucket, YearMonth } from "@/lib/wedding/summary";
import { FLOW_COLORS } from "@/lib/wedding/types";
import { FlowDonut } from "../donut";
import { Sheet, api } from "../ui";

const man = (n: number) => `${(Math.round(n / 1000) / 10).toLocaleString("ko-KR")}만`;
const FLOW_KEYS = ["fixed", "spent", "invest", "saving", "repay"] as const;

/** 가계부 제목(날짜)을 누르면 뜨는 연간 보기 — 둘 합산 월별 수입·고정비·지출·투자·적금 */
export function YearSheet({
  open,
  onClose,
  month,
  today,
}: {
  open: boolean;
  onClose: () => void;
  month: string;
  today: string;
}) {
  const router = useRouter();
  const [year, setYear] = useState(month.slice(0, 4));
  const [data, setData] = useState<{ year: string; months: YearMonth[]; total: Bucket } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let alive = true;
    api<{ months: YearMonth[]; total: Bucket }>("GET", `/api/wedding/year?y=${year}`)
      .then((d) => alive && (setData({ year, ...d }), setError("")))
      .catch((e) => alive && setError(e instanceof Error ? e.message : "불러오지 못했어요."));
    return () => {
      alive = false;
    };
  }, [open, year]);

  const shown = data?.year === year ? data : null;
  const maxIncome = Math.max(1, ...(shown?.months.map((m) => Math.max(m.income, m.fixed + m.spent + m.invest + m.saving + m.repay)) ?? [1]));

  return (
    <Sheet open={open} title="한 해 가계부" onClose={onClose}>
      <div className="flex items-center justify-center gap-4 pb-4">
        <button type="button" aria-label="이전 해" className="px-3 text-2xl text-[#bbb]" onClick={() => setYear(String(Number(year) - 1))}>
          ‹
        </button>
        <span className="text-[20px] font-bold">{year}년</span>
        <button type="button" aria-label="다음 해" className="px-3 text-2xl text-[#bbb]" onClick={() => setYear(String(Number(year) + 1))}>
          ›
        </button>
      </div>

      {error && <p className="text-center text-[14px] text-[#e2553f]">{error}</p>}
      {!shown && !error && <p className="py-10 text-center text-[14px] text-[#aaa]">불러오는 중…</p>}

      {shown && (
        <>
          <div className="rounded-3xl bg-gradient-to-br from-[#ffb547] to-[#ff9f1c] p-5 text-white">
            <div className="text-[14px] opacity-90">{year}년 둘이 합쳐 남은 돈</div>
            <div className="mt-1 text-[28px] font-bold">{shown.total.left.toLocaleString("ko-KR")}원</div>
            <div className="mt-3 grid grid-cols-6 gap-1 text-[12px]">
              {(
                [
                  ["수입", shown.total.income],
                  ["고정비", shown.total.fixed],
                  ["지출", shown.total.spent],
                  ["투자", shown.total.invest],
                  ["적금", shown.total.saving],
                  ["상환", shown.total.repay],
                ] as const
              ).map(([l, v]) => (
                <div key={l}>
                  <div className="opacity-80">{l}</div>
                  <div className="font-semibold">{man(v)}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 rounded-2xl border border-[#f0f0f0] p-4">
            <h3 className="mb-3 text-[15px] font-semibold">{year}년 어디로 나갔을까?</h3>
            <FlowDonut values={shown.total} income={shown.total.income} size={132} />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            {shown.months.map((m) => {
              const isCur = m.month === month;
              const future = m.month > today.slice(0, 7);
              return (
                <button
                  key={m.month}
                  type="button"
                  onClick={() => {
                    onClose();
                    router.push(`/wedding/money?m=${m.month}&tab=summary`);
                  }}
                  className={`rounded-2xl p-3 text-left transition active:scale-[0.98] ${
                    isCur ? "bg-[#fff1dc] ring-2 ring-[#ffb547]" : "bg-[#f6f7f9]"
                  } ${!m.hasData && future ? "opacity-45" : ""}`}
                >
                  <div className="text-[14px] font-bold">{Number(m.month.slice(5))}월</div>
                  {m.hasData ? (
                    <>
                      <div className="mt-1 text-[11px] text-[#3a8ee6]">수입 {man(m.income)}</div>
                      <div className={`text-[13px] font-semibold ${m.left < 0 ? "text-[#e2553f]" : "text-[#ff9f1c]"}`}>
                        남음 {man(m.left)}
                      </div>
                      {/* 수입 막대(위) 대비 나간 돈 구성(아래) */}
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e9eaee]">
                        <div className="h-full rounded-full bg-[#3a8ee6]" style={{ width: `${(m.income / maxIncome) * 100}%` }} />
                      </div>
                      <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-[#e9eaee]">
                        {FLOW_KEYS.map((k) => (
                          <div key={k} style={{ width: `${(m[k] / maxIncome) * 100}%`, background: FLOW_COLORS[k] }} />
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="mt-1 text-[12px] text-[#bbb]">기록 없음</div>
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-center text-[12px] text-[#aaa]">달을 누르면 그 달 가계부로 이동해요</p>
        </>
      )}
    </Sheet>
  );
}
