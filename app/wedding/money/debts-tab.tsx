"use client";

import { useState } from "react";
import { addMonths, formatEok, formatWon } from "@/lib/wedding/dates";
import type { WeddingDebt, WeddingMember } from "@/lib/wedding/types";
import {
  DeleteButton,
  ErrorText,
  Fab,
  Label,
  MoneyInput,
  OwnerChips,
  PrimaryButton,
  Sheet,
  api,
  inputCls,
  ownerColor,
  ownerLabel,
  useMutate,
} from "../ui";

type DebtDraft = {
  id?: number;
  title: string;
  lender: string;
  ownerId: number | null;
  principal: string;
  memo: string;
  /** 새로 만들 때만: 지금까지 매달 보낸 돈을 한 번에 넣기 */
  backfill: boolean;
  startMonth: string;
  endMonth: string;
  day: string;
  monthly: string;
};
type PaymentDraft = { id?: number; debtId: number; paidOn: string; amount: string; memo: string };
type BulkDraft = { debtId: number; startMonth: string; endMonth: string; day: string; amount: string };

const shortDate = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;

export function DebtsTab({ debts, members, me, today }: { debts: WeddingDebt[]; members: WeddingMember[]; me: WeddingMember; today: string }) {
  const [debt, setDebt] = useState<DebtDraft | null>(null);
  const [payment, setPayment] = useState<PaymentDraft | null>(null);
  const [bulk, setBulk] = useState<BulkDraft | null>(null);
  const { busy, error, setError, run } = useMutate();
  const thisMonth = today.slice(0, 7);

  function newDebt() {
    setError("");
    setDebt({
      title: "",
      lender: "",
      ownerId: me.id,
      principal: "",
      memo: "",
      backfill: false,
      startMonth: addMonths(thisMonth, -11),
      endMonth: thisMonth,
      day: "1",
      monthly: "",
    });
  }

  async function saveDebt() {
    if (!debt) return;
    const body = { ...debt, principal: Number(debt.principal) };
    const ok = await run(async () => {
      if (debt.id) {
        await api("PUT", "/api/wedding/debts", body);
        return;
      }
      const { id } = await api<{ id: number }>("POST", "/api/wedding/debts", body);
      if (debt.backfill && Number(debt.monthly) > 0) {
        await api("POST", "/api/wedding/debt-payments-bulk", {
          debtId: id,
          startMonth: debt.startMonth,
          endMonth: debt.endMonth,
          day: Number(debt.day) || 1,
          amount: Number(debt.monthly),
        });
      }
    });
    if (ok) setDebt(null);
  }

  async function savePayment() {
    if (!payment) return;
    const body = { ...payment, amount: Number(payment.amount) };
    if (await run(() => api(payment.id ? "PUT" : "POST", "/api/wedding/debt-payments", body))) setPayment(null);
  }

  async function saveBulk() {
    if (!bulk) return;
    const ok = await run(() =>
      api("POST", "/api/wedding/debt-payments-bulk", { ...bulk, day: Number(bulk.day) || 1, amount: Number(bulk.amount) }),
    );
    if (ok) setBulk(null);
  }

  const bulkCount = (s: string, e: string) => (s && e && e >= s ? monthsBetween(s, e) : 0);

  return (
    <>
      {debts.length === 0 ? (
        <button
          type="button"
          onClick={newDebt}
          className="block w-full rounded-3xl border-2 border-dashed border-[#ffd59a] px-6 py-8 text-center text-[15px] leading-relaxed text-[#c27b17]"
        >
          🏦 갚아야 할 돈을 추가해보세요
          <br />
          <span className="text-[13px] text-[#c9a06a]">빌린 금액과 입금 기록으로 남은 금액을 보여드려요</span>
        </button>
      ) : (
        <div className="space-y-5">
          {debts.map((d) => {
            const paid = d.payments.reduce((t, p) => t + p.amount, 0);
            const left = Math.max(0, d.principal - paid);
            const pct = d.principal ? Math.min(100, (paid / d.principal) * 100) : 0;
            const last = d.payments[0];
            const monthsLeft = last && left > 0 ? Math.ceil(left / last.amount) : 0;
            const doneMonth = monthsLeft ? addMonths(last.paidOn.slice(0, 7), monthsLeft) : null;
            const thisMonthPaid = d.payments.filter((p) => p.paidOn.startsWith(thisMonth)).reduce((t, p) => t + p.amount, 0);
            const years = [...new Set(d.payments.map((p) => p.paidOn.slice(0, 4)))];
            return (
              <section key={d.id} className="overflow-hidden rounded-3xl bg-[#f6f7f9]">
                <div className="bg-gradient-to-br from-[#5b8def] to-[#7aa7f5] px-6 py-5 text-white">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[14px] opacity-90">
                        {d.lender ? `${d.lender}께 · ` : ""}
                        {d.title}
                      </div>
                      <div className="mt-1 text-[13px] opacity-80">남은 금액</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        setDebt({ ...d, principal: String(d.principal), backfill: false, startMonth: "", endMonth: "", day: "1", monthly: "" });
                      }}
                      className="shrink-0 rounded-full bg-white/20 px-3 py-1 text-[12px]"
                    >
                      수정
                    </button>
                  </div>
                  <div className="text-[30px] font-bold tracking-tight">{left > 0 ? formatEok(left) : "다 갚았어요 🎉"}</div>
                  <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/25">
                    <div className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-1.5 flex justify-between text-[12px] opacity-90">
                    <span>{pct.toFixed(1)}% 갚음</span>
                    <span>빌린 돈 {formatEok(d.principal)}</span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 px-4 pt-4 text-center">
                  {[
                    ["지금까지 보낸 돈", formatEok(paid), "#3a8ee6"],
                    ["이번 달 보낸 돈", thisMonthPaid ? formatEok(thisMonthPaid) : "아직", thisMonthPaid ? "#2f9e65" : "#aaa"],
                    ["입금 횟수", `${d.payments.length}번`, "#555"],
                  ].map(([label, value, color]) => (
                    <div key={label} className="rounded-2xl bg-white px-2 py-3">
                      <div className="text-[11px] text-[#999]">{label}</div>
                      <div className="mt-0.5 text-[14px] font-bold" style={{ color }}>
                        {value}
                      </div>
                    </div>
                  ))}
                </div>
                {doneMonth && (
                  <p className="px-5 pt-3 text-[13px] text-[#777]">
                    매달 {formatEok(last.amount)}씩이면 <b className="text-[#333]">{monthsLeft}번</b> 더 보내면 돼요 · 약{" "}
                    {Number(doneMonth.slice(0, 4))}년 {Number(doneMonth.slice(5))}월에 끝나요
                  </p>
                )}
                {d.memo && <p className="whitespace-pre-wrap px-5 pt-2 text-[13px] text-[#888]">{d.memo}</p>}

                <div className="flex gap-2 px-4 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setPayment({ debtId: d.id, paidOn: today, amount: last ? String(last.amount) : "", memo: "" });
                    }}
                    className="flex-1 rounded-2xl bg-[#5b8def] py-3 text-[15px] font-semibold text-white"
                  >
                    + 입금 기록
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setBulk({ debtId: d.id, startMonth: addMonths(thisMonth, -11), endMonth: thisMonth, day: "1", amount: last ? String(last.amount) : "" });
                    }}
                    className="rounded-2xl bg-white px-4 py-3 text-[14px] text-[#5b8def]"
                  >
                    여러 달 한 번에
                  </button>
                </div>

                <div className="px-4 pb-4 pt-4">
                  {d.payments.length === 0 ? (
                    <p className="rounded-2xl bg-white py-5 text-center text-[13px] text-[#aaa]">아직 입금 기록이 없어요</p>
                  ) : (
                    years.map((y, yi) => {
                      const list = d.payments.filter((p) => p.paidOn.startsWith(y));
                      return (
                        <details key={y} open={yi === 0} className="mb-2 rounded-2xl bg-white">
                          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[14px] font-semibold">
                            <span>{y}년 · {list.length}번</span>
                            <span className="text-[#3a8ee6]">{formatEok(list.reduce((t, p) => t + p.amount, 0))} ▾</span>
                          </summary>
                          <ul className="border-t border-[#f2f2f2] px-2 pb-1">
                            {list.map((p) => (
                              <li key={p.id}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setError("");
                                    setPayment({ id: p.id, debtId: d.id, paidOn: p.paidOn, amount: String(p.amount), memo: p.memo });
                                  }}
                                  className="flex w-full items-center justify-between px-2 py-2.5 text-left text-[14px]"
                                >
                                  <span className="text-[#666]">
                                    {shortDate(p.paidOn)}
                                    {p.memo && <span className="ml-2 text-[12px] text-[#aaa]">{p.memo}</span>}
                                  </span>
                                  <span className="font-semibold">{formatWon(p.amount)}</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </details>
                      );
                    })
                  )}
                </div>
                <div className="flex items-center gap-2 px-5 pb-4 text-[12px] text-[#aaa]">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: ownerColor(d.ownerId, members) }} />
                  {ownerLabel(d.ownerId, members, me.id)} 갚는 돈 · 가계부 월 합계에는 들어가지 않아요
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Fab label="갚을 돈 추가" onClick={newDebt} />

      <Sheet open={!!debt} title={debt?.id ? "갚을 돈 수정하기" : "갚을 돈 추가"} onClose={() => setDebt(null)}>
        {debt && (
          <>
            <Label>누구에게</Label>
            <input className={inputCls} placeholder="예: 엄마" value={debt.lender} maxLength={30} onChange={(e) => setDebt({ ...debt, lender: e.target.value })} />
            <Label>무슨 돈인가요</Label>
            <input
              className={inputCls}
              placeholder="예: 집 비용 + 센터 창업 비용"
              value={debt.title}
              maxLength={60}
              onChange={(e) => setDebt({ ...debt, title: e.target.value })}
            />
            <Label>빌린 금액 (원금)</Label>
            <MoneyInput value={debt.principal} onChange={(v) => setDebt({ ...debt, principal: v })} />
            {Number(debt.principal) > 0 && <p className="mt-1 text-right text-[13px] text-[#999]">{formatEok(Number(debt.principal))}</p>}
            <Label>누가 갚나요</Label>
            <OwnerChips value={debt.ownerId} onChange={(v) => setDebt({ ...debt, ownerId: v })} members={members} meId={me.id} />
            <Label>메모</Label>
            <textarea
              className={`${inputCls} min-h-20 resize-none`}
              placeholder="예: 집 3억 9천 + 센터 1억 5천"
              value={debt.memo}
              maxLength={500}
              onChange={(e) => setDebt({ ...debt, memo: e.target.value })}
            />
            {!debt.id && (
              <div className="mt-5 rounded-2xl bg-[#eef4fe] p-4">
                <label className="flex items-center gap-2 text-[15px] font-semibold text-[#3a6fd8]">
                  <input type="checkbox" className="h-5 w-5" checked={debt.backfill} onChange={(e) => setDebt({ ...debt, backfill: e.target.checked })} />
                  지금까지 매달 보낸 돈 한 번에 넣기
                </label>
                {debt.backfill && (
                  <BulkFields
                    value={{ startMonth: debt.startMonth, endMonth: debt.endMonth, day: debt.day, amount: debt.monthly }}
                    onChange={(v) => setDebt({ ...debt, startMonth: v.startMonth, endMonth: v.endMonth, day: v.day, monthly: v.amount })}
                    count={bulkCount(debt.startMonth, debt.endMonth)}
                  />
                )}
              </div>
            )}
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !debt.title.trim() || !Number(debt.principal)} onClick={saveDebt}>
                {debt.id ? "수정할게요" : "추가할게요"}
              </PrimaryButton>
              {debt.id && (
                <DeleteButton
                  busy={busy}
                  onClick={async () => (await run(() => api("DELETE", `/api/wedding/debts?id=${debt.id}`))) && setDebt(null)}
                />
              )}
            </div>
          </>
        )}
      </Sheet>

      <Sheet open={!!payment} title={payment?.id ? "입금 기록 수정" : "입금 기록하기"} onClose={() => setPayment(null)}>
        {payment && (
          <>
            <Label>보낸 금액</Label>
            <MoneyInput value={payment.amount} onChange={(v) => setPayment({ ...payment, amount: v })} />
            <Label>보낸 날짜</Label>
            <input
              type="date"
              className={inputCls}
              value={payment.paidOn}
              onChange={(e) => e.target.value && setPayment({ ...payment, paidOn: e.target.value })}
            />
            <Label>메모</Label>
            <input className={inputCls} placeholder="선택" value={payment.memo} maxLength={300} onChange={(e) => setPayment({ ...payment, memo: e.target.value })} />
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !Number(payment.amount)} onClick={savePayment}>
                {payment.id ? "수정할게요" : "기록할게요"}
              </PrimaryButton>
              {payment.id && (
                <DeleteButton
                  busy={busy}
                  onClick={async () => (await run(() => api("DELETE", `/api/wedding/debt-payments?id=${payment.id}`))) && setPayment(null)}
                />
              )}
            </div>
          </>
        )}
      </Sheet>

      <Sheet open={!!bulk} title="여러 달 한 번에 기록" onClose={() => setBulk(null)}>
        {bulk && (
          <>
            <BulkFields value={bulk} onChange={(v) => setBulk({ ...bulk, ...v })} count={bulkCount(bulk.startMonth, bulk.endMonth)} />
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !Number(bulk.amount) || !bulkCount(bulk.startMonth, bulk.endMonth)} onClick={saveBulk}>
                {bulkCount(bulk.startMonth, bulk.endMonth)}개 기록할게요
              </PrimaryButton>
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}

function monthsBetween(start: string, end: string): number {
  return (Number(end.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(end.slice(5)) - Number(start.slice(5)) + 1;
}

type BulkValue = { startMonth: string; endMonth: string; day: string; amount: string };

function BulkFields({ value, onChange, count }: { value: BulkValue; onChange: (v: BulkValue) => void; count: number }) {
  const total = count * (Number(value.amount) || 0);
  return (
    <>
      <Label>기간</Label>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <input type="month" className={inputCls} value={value.startMonth} onChange={(e) => onChange({ ...value, startMonth: e.target.value })} />
        <span className="text-[#aaa]">~</span>
        <input type="month" className={inputCls} value={value.endMonth} onChange={(e) => onChange({ ...value, endMonth: e.target.value })} />
      </div>
      <Label>매달 보낸 금액</Label>
      <MoneyInput value={value.amount} onChange={(v) => onChange({ ...value, amount: v })} />
      <Label>매달 며칠에</Label>
      <div className="flex items-center gap-2">
        <input
          inputMode="numeric"
          className={`${inputCls} w-24 text-center`}
          value={value.day}
          onChange={(e) => onChange({ ...value, day: e.target.value.replace(/\D/g, "").slice(0, 2) })}
        />
        <span className="text-[15px] text-[#666]">일 (없는 날은 말일)</span>
      </div>
      {count > 0 && total > 0 && (
        <p className="mt-3 rounded-xl bg-white px-3 py-2 text-[14px] text-[#3a6fd8]">
          {count}달 × {formatEok(Number(value.amount))} = <b>{formatEok(total)}</b>
        </p>
      )}
    </>
  );
}

