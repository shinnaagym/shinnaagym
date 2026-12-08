"use client";

import { useEffect, useState } from "react";
import { RESERVE_TYPE_LABELS, RESERVE_TYPE_OPTIONS, type ReserveType } from "@/lib/constants";
import type { ReserveTransactionRow } from "@/lib/db";
import type { OwnerProfitEstimate } from "@/lib/reserves";

function formatWon(n: number): string {
  return `₩${n.toLocaleString("ko-KR")}`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes(),
  ).padStart(2, "0")}`;
}

type ReserveMap = Record<ReserveType, number>;

/** 저수지(세금·예비비) 관리 대시보드. 저수지별 "이번 달 적립액"과 "누적
    잔액"을 함께 보여주고, 세금 납부/비용 지출 시 각 저수지에서 직접
    차감(납부) 처리할 수 있다. 조회할 때마다 서버에서 그 달 적립 내역을
    자동으로 최신화하므로(app/api/admin/reserves/route.ts) 따로 "정산" 버튼을
    누를 필요가 없다. */
export function ReserveDashboard({ monthKey }: { monthKey: string }) {
  const [balances, setBalances] = useState<ReserveMap | null>(null);
  const [monthlyDeposits, setMonthlyDeposits] = useState<ReserveMap | null>(null);
  const [transactions, setTransactions] = useState<ReserveTransactionRow[]>([]);
  const [ownerProfitEstimate, setOwnerProfitEstimate] = useState<OwnerProfitEstimate | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<ReserveType | null>(null);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawMemo, setWithdrawMemo] = useState("");
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editMemo, setEditMemo] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  async function loadReserves(month: string, options?: { silent?: boolean }) {
    if (!options?.silent) setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/reserves?month=${month}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "저수지 정보를 불러오지 못했어요.");
      setBalances(data.balances);
      setMonthlyDeposits(data.monthlyDeposits);
      setTransactions(data.transactions);
      setOwnerProfitEstimate(data.ownerProfitEstimate ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "저수지 정보를 불러오지 못했어요.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void (async () => {
      await loadReserves(monthKey);
    })();
  }, [monthKey]);

  function openWithdraw(type: ReserveType) {
    setWithdrawTarget(withdrawTarget === type ? null : type);
    setWithdrawAmount("");
    setWithdrawMemo("");
  }

  async function submitWithdraw(type: ReserveType) {
    const amountNum = Number(withdrawAmount);
    if (!withdrawAmount || !Number.isFinite(amountNum) || amountNum <= 0) {
      setError("차감할 금액을 입력해주세요.");
      return;
    }
    setSubmittingWithdraw(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/reserves/withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reserveType: type,
          amount: amountNum,
          yearMonth: monthKey,
          memo: withdrawMemo.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "차감에 실패했어요.");
      setBalances(data.balances);
      setTransactions((prev) => [data.entry, ...prev]);
      setWithdrawTarget(null);
      setWithdrawAmount("");
      setWithdrawMemo("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "차감에 실패했어요.");
    } finally {
      setSubmittingWithdraw(false);
    }
  }

  function startEdit(t: ReserveTransactionRow) {
    setEditingId(t.id);
    setEditAmount(String(t.amount));
    setEditMemo(t.memo);
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function saveEdit(id: number) {
    const amountNum = Number(editAmount);
    if (!editAmount || !Number.isFinite(amountNum) || amountNum <= 0) {
      setError("금액을 입력해주세요.");
      return;
    }
    setSavingEdit(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/reserves/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: amountNum, memo: editMemo.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "수정에 실패했어요.");
      setBalances(data.balances);
      setTransactions((prev) => prev.map((t) => (t.id === id ? data.entry : t)));
      setEditingId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "수정에 실패했어요.");
    } finally {
      setSavingEdit(false);
    }
  }

  const totalBalance = balances
    ? Object.values(balances).reduce((sum, v) => sum + v, 0)
    : null;

  return (
    <div className="rounded-2xl bg-white border border-line/60 shadow-sm p-6 mb-6">
      <h2 className="font-display text-lg mb-1">저수지 관리</h2>
      <p className="text-xs text-ink/50 mb-4">
        매출·지출·급여를 기준으로 세금·예비비를 자동으로 쌓아두고, 실제 납부·지출 시 각
        저수지에서 차감하세요. 이 화면을 열 때마다 이번 달 적립액이 자동으로 최신 데이터로
        맞춰져요.
      </p>

      {ownerProfitEstimate && (
        <div className="rounded-xl border border-coral/30 bg-coral/5 px-5 py-4 mb-4">
          <div className="flex items-center justify-between flex-wrap gap-1 mb-2">
            <span className="text-sm font-medium">예상 월순수익(대표 실수령 추정)</span>
            <span className="text-xl font-semibold text-coral">
              {formatWon(ownerProfitEstimate.expectedOwnerProfit)}
            </span>
          </div>
          <div className="text-xs text-ink/50 space-y-0.5">
            <div className="flex items-center justify-between">
              <span>매출(부가세 제외)</span>
              <span>{formatWon(ownerProfitEstimate.revenueExVat)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>지출(고정비 포함)</span>
              <span>-{formatWon(ownerProfitEstimate.operatingExpense)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>직원 급여 총지급액</span>
              <span>-{formatWon(ownerProfitEstimate.payrollTotal)}</span>
            </div>
            <div className="flex items-center justify-between font-medium text-ink/70 pt-1 mt-0.5 border-t border-coral/20">
              <span>사업소득(세전)</span>
              <span>{formatWon(ownerProfitEstimate.businessIncome)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>퇴직금 예비비</span>
              <span>-{formatWon(ownerProfitEstimate.severanceReserve)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>감가상각비 예비비</span>
              <span>-{formatWon(ownerProfitEstimate.depreciationReserve)}</span>
            </div>
          </div>
          <p className="text-[11px] text-ink/40 mt-2">
            부가가치세는 이미 매출에서 제외됐고, 4대보험(직원 부담분)은 급여 총지급액 안에
            포함돼 있어 따로 빼지 않았어요. 이번 달 최신 데이터로 항상 자동 계산돼요.
          </p>
        </div>
      )}

      {totalBalance !== null && (
        <div className="rounded-xl bg-ink text-white px-5 py-4 mb-4 flex items-center justify-between">
          <span className="text-sm text-white/70">저수지 전체 누적 잔액</span>
          <span className="text-xl font-semibold">{formatWon(totalBalance)}</span>
        </div>
      )}

      {error && <p className="text-sm text-coral mb-3">{error}</p>}

      {loading ? (
        <p className="text-sm text-ink/40 py-6 text-center">불러오는 중...</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {RESERVE_TYPE_OPTIONS.map((option) => {
            const monthly = monthlyDeposits?.[option.value] ?? 0;
            const balance = balances?.[option.value] ?? 0;
            const isOpen = withdrawTarget === option.value;
            return (
              <div
                key={option.value}
                className="rounded-xl border border-line/60 bg-bone/20 p-4 flex flex-col gap-2"
              >
                <div>
                  <p className="text-sm font-medium">{option.label}</p>
                  <p className="text-[11px] text-ink/40">{option.rateDescription}</p>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] text-ink/50">이번 달 적립</span>
                  <span className="text-sm font-medium">{formatWon(monthly)}</span>
                </div>
                <div className="flex items-baseline justify-between border-t border-line/50 pt-2">
                  <span className="text-[11px] text-ink/50">누적 잔액</span>
                  <span className="text-lg font-semibold text-gold-deep">{formatWon(balance)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => openWithdraw(option.value)}
                  className="mt-1 rounded-full border border-line px-3 py-1.5 text-xs hover:bg-white transition"
                >
                  {isOpen ? "닫기" : "납부·차감 기록"}
                </button>
                {isOpen && (
                  <div className="mt-1 space-y-1.5 rounded-lg bg-white border border-line/50 p-2.5">
                    <input
                      type="number"
                      inputMode="numeric"
                      value={withdrawAmount}
                      onChange={(e) => setWithdrawAmount(e.target.value)}
                      placeholder="차감 금액"
                      className="w-full rounded-md border border-line px-2 py-1.5 text-xs outline-none focus:border-coral"
                    />
                    <input
                      value={withdrawMemo}
                      onChange={(e) => setWithdrawMemo(e.target.value)}
                      placeholder="메모 (예: 7월 부가가치세 신고 납부)"
                      className="w-full rounded-md border border-line px-2 py-1.5 text-xs outline-none focus:border-coral"
                    />
                    <button
                      type="button"
                      onClick={() => submitWithdraw(option.value)}
                      disabled={submittingWithdraw}
                      className="w-full rounded-md bg-coral text-white px-2 py-1.5 text-xs font-medium hover:opacity-90 transition disabled:opacity-50"
                    >
                      {submittingWithdraw ? "처리 중..." : "차감 확정"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {transactions.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-medium text-ink/60 mb-2">최근 적립·차감 내역</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-xs">
              <thead>
                <tr className="text-left text-ink/40 border-b border-line/50">
                  <th className="py-1.5 pr-2 font-medium">날짜</th>
                  <th className="px-2 py-1.5 font-medium">저수지</th>
                  <th className="px-2 py-1.5 font-medium">구분</th>
                  <th className="px-2 py-1.5 font-medium text-right">금액</th>
                  <th className="px-2 py-1.5 font-medium">메모</th>
                  <th className="px-2 py-1.5 font-medium"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/40">
                {transactions.slice(0, 15).map((t) => {
                  const isEditing = editingId === t.id;
                  return (
                    <tr key={t.id}>
                      <td className="py-1.5 pr-2 whitespace-nowrap text-ink/50">
                        {formatDateTime(t.created_at)}
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        {RESERVE_TYPE_LABELS[t.reserve_type] ?? t.reserve_type}
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        <span
                          className={
                            t.transaction_type === "withdrawal"
                              ? "rounded-full bg-coral/10 text-coral px-2 py-0.5"
                              : "rounded-full bg-sage/10 text-sage px-2 py-0.5"
                          }
                        >
                          {t.transaction_type === "withdrawal" ? "차감" : "적립"}
                        </span>
                      </td>
                      {isEditing ? (
                        <>
                          <td className="px-2 py-1.5 text-right">
                            <input
                              type="number"
                              inputMode="numeric"
                              value={editAmount}
                              onChange={(e) => setEditAmount(e.target.value)}
                              className="w-24 rounded-md border border-line px-2 py-1 text-xs text-right outline-none focus:border-coral"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              value={editMemo}
                              onChange={(e) => setEditMemo(e.target.value)}
                              className="w-full min-w-[120px] rounded-md border border-line px-2 py-1 text-xs outline-none focus:border-coral"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => saveEdit(t.id)}
                              disabled={savingEdit}
                              className="text-coral hover:opacity-70 disabled:opacity-50 mr-2"
                            >
                              {savingEdit ? "저장 중..." : "저장"}
                            </button>
                            <button
                              type="button"
                              onClick={cancelEdit}
                              className="text-ink/40 hover:text-ink"
                            >
                              취소
                            </button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-2 py-1.5 text-right whitespace-nowrap font-medium">
                            {t.transaction_type === "withdrawal" ? "-" : "+"}
                            {formatWon(t.amount)}
                          </td>
                          <td className="px-2 py-1.5 text-ink/60">{t.memo}</td>
                          <td className="px-2 py-1.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => startEdit(t)}
                              className="text-ink/40 hover:text-coral"
                            >
                              수정
                            </button>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
