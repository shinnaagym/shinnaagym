"use client";

import Link from "next/link";
import { useState } from "react";
import { addMonths, formatWon, weekdayLabel } from "@/lib/wedding/dates";
import type { MonthSummary } from "@/lib/wedding/summary";
import {
  EXPENSE_CATEGORIES,
  FIXED_CATEGORIES,
  US_COLOR,
  type WeddingExpense,
  type WeddingFixedCost,
  type WeddingIncome,
  type WeddingMember,
} from "@/lib/wedding/types";
import {
  DeleteButton,
  ErrorText,
  Fab,
  Label,
  MoneyInput,
  OwnerChips,
  PrimaryButton,
  Row,
  SelectChips,
  Sheet,
  Toggle,
  api,
  inputCls,
  ownerColor,
  ownerLabel,
  useMutate,
} from "../ui";

export type MoneyTab = "summary" | "expenses" | "fixed" | "incomes";

const TAB_LABELS: Record<MoneyTab, string> = {
  summary: "요약",
  expenses: "지출 내역",
  fixed: "고정비",
  incomes: "월급·수입",
};

interface Props {
  me: WeddingMember;
  members: WeddingMember[];
  month: string;
  today: string;
  tab: MoneyTab;
  incomes: WeddingIncome[];
  fixed: WeddingFixedCost[];
  expenses: WeddingExpense[];
  summary: MonthSummary;
}

type ExpenseDraft = { id?: number; spentOn: string; ownerId: number | null; category: string; amount: string; memo: string };
type FixedDraft = {
  id?: number;
  ownerId: number | null;
  name: string;
  category: string;
  amount: string;
  payDay: string;
  active: boolean;
  memo: string;
};
type IncomeDraft = { id?: number; memberId: number; label: string; amount: string };

const man = (n: number) => `${(Math.round(n / 1000) / 10).toLocaleString("ko-KR")}만`;

export function MoneyView(props: Props) {
  const { me, members, month, today, tab, incomes, fixed, expenses, summary } = props;
  const [expense, setExpense] = useState<ExpenseDraft | null>(null);
  const [fixedDraft, setFixedDraft] = useState<FixedDraft | null>(null);
  const [income, setIncome] = useState<IncomeDraft | null>(null);
  const { busy, error, setError, run } = useMutate();

  const href = (m: string, t: MoneyTab) => `/wedding/money?m=${m}&tab=${t}`;
  const defaultDate = today.startsWith(month) ? today : `${month}-01`;

  function openAdd() {
    setError("");
    if (tab === "fixed") {
      setFixedDraft({ ownerId: me.id, name: "", category: FIXED_CATEGORIES[0], amount: "", payDay: "", active: true, memo: "" });
    } else if (tab === "incomes") {
      setIncome({ memberId: me.id, label: "월급", amount: "" });
    } else {
      setExpense({ spentOn: defaultDate, ownerId: me.id, category: EXPENSE_CATEGORIES[0], amount: "", memo: "" });
    }
  }

  async function saveExpense() {
    if (!expense) return;
    const body = { ...expense, amount: Number(expense.amount) };
    const ok = await run(() => api(expense.id ? "PUT" : "POST", "/api/wedding/expenses", body));
    if (ok) setExpense(null);
  }
  async function saveFixed() {
    if (!fixedDraft) return;
    const body = { ...fixedDraft, amount: Number(fixedDraft.amount), payDay: Number(fixedDraft.payDay) || null };
    const ok = await run(() => api(fixedDraft.id ? "PUT" : "POST", "/api/wedding/fixed", body));
    if (ok) setFixedDraft(null);
  }
  async function saveIncome() {
    if (!income) return;
    const body = { ...income, month, amount: Number(income.amount) };
    const ok = await run(() => api(income.id ? "PUT" : "POST", "/api/wedding/incomes", body));
    if (ok) setIncome(null);
  }

  const byDate = new Map<string, WeddingExpense[]>();
  for (const e of expenses) byDate.set(e.spentOn, [...(byDate.get(e.spentOn) ?? []), e]);
  const maxCat = Math.max(1, ...summary.byCategory.map((c) => c.amount));

  return (
    <>
      <header className="px-5 pb-2 pt-7">
        <div className="flex items-center gap-1">
          <Link href={href(addMonths(month, -1), tab)} className="px-2 text-2xl text-[#bbb]" aria-label="이전 달">
            ‹
          </Link>
          <h1 className="text-[24px] font-bold tracking-tight">
            {Number(month.slice(0, 4))}년 {Number(month.slice(5))}월 가계부
          </h1>
          <Link href={href(addMonths(month, 1), tab)} className="px-2 text-2xl text-[#bbb]" aria-label="다음 달">
            ›
          </Link>
        </div>
      </header>
      <nav className="sticky top-0 z-20 flex gap-1 border-b border-[#f0f0f0] bg-white px-4">
        {(Object.keys(TAB_LABELS) as MoneyTab[]).map((t) => (
          <Link
            key={t}
            href={href(month, t)}
            replace
            className={`flex-1 border-b-2 py-3 text-center text-[15px] ${
              t === tab ? "border-[#ff9f1c] font-semibold text-[#222]" : "border-transparent text-[#999]"
            }`}
          >
            {TAB_LABELS[t]}
          </Link>
        ))}
      </nav>

      <div className="px-5 pb-32 pt-4">
        {tab === "summary" && (
          <div className="space-y-4">
            <div className="rounded-3xl bg-gradient-to-br from-[#ffb547] to-[#ff9f1c] p-5 text-white">
              <div className="text-[14px] opacity-90">이번 달 우리가 모을 수 있는 돈</div>
              <div className="mt-1 text-[30px] font-bold">{formatWon(summary.total.left)}</div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-[13px]">
                <div>
                  <div className="opacity-80">수입</div>
                  <div className="font-semibold">{man(summary.total.income)}</div>
                </div>
                <div>
                  <div className="opacity-80">고정비</div>
                  <div className="font-semibold">{man(summary.total.fixed)}</div>
                </div>
                <div>
                  <div className="opacity-80">지출</div>
                  <div className="font-semibold">{man(summary.total.spent)}</div>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {[
                ...summary.perMember.map((p) => ({
                  key: String(p.member.id),
                  label: p.member.id === me.id ? `나 (${p.member.name})` : p.member.name,
                  color: p.member.color,
                  b: p.bucket,
                  showIncome: true,
                })),
                { key: "us", label: "우리 (공동)", color: US_COLOR, b: summary.shared, showIncome: false },
              ].map((r) => (
                <div key={r.key} className="rounded-2xl bg-[#f6f7f9] p-4">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[15px] font-semibold">
                      <span className="h-3 w-3 rounded-full" style={{ background: r.color }} />
                      {r.label}
                    </span>
                    <span className={`text-[16px] font-bold ${r.b.left < 0 ? "text-[#e2553f]" : "text-[#222]"}`}>
                      {r.showIncome ? formatWon(r.b.left) : `-${formatWon(r.b.fixed + r.b.spent)}`}
                    </span>
                  </div>
                  <div className="mt-2 flex gap-3 text-[13px] text-[#888]">
                    {r.showIncome && <span>수입 {formatWon(r.b.income)}</span>}
                    <span>고정비 {formatWon(r.b.fixed)}</span>
                    <span>지출 {formatWon(r.b.spent)}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#f0f0f0] p-4">
              <h2 className="mb-3 text-[15px] font-semibold">카테고리별 지출</h2>
              {summary.byCategory.length === 0 ? (
                <p className="py-3 text-center text-[14px] text-[#aaa]">아직 지출이 없어요</p>
              ) : (
                <ul className="space-y-2.5">
                  {summary.byCategory.map((c) => (
                    <li key={c.category} className="text-[14px]">
                      <div className="flex justify-between">
                        <span>{c.category}</span>
                        <span className="font-medium">{formatWon(c.amount)}</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#f3f4f6]">
                        <div className="h-full rounded-full bg-[#ffb547]" style={{ width: `${(c.amount / maxCat) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {tab === "expenses" &&
          (expenses.length === 0 ? (
            <Empty text="이번 달 지출 내역이 없어요. + 버튼으로 기록해보세요." />
          ) : (
            <div className="space-y-5">
              {[...byDate.entries()].map(([date, list]) => (
                <div key={date}>
                  <div className="mb-2 flex justify-between text-[13px] text-[#888]">
                    <span>
                      {Number(date.slice(5, 7))}월 {Number(date.slice(8))}일 ({weekdayLabel(date)})
                    </span>
                    <span>-{formatWon(list.reduce((s, e) => s + e.amount, 0))}</span>
                  </div>
                  <ul className="space-y-1.5">
                    {list.map((e) => (
                      <li key={e.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setError("");
                            setExpense({ ...e, amount: String(e.amount) });
                          }}
                          className="flex w-full items-center gap-3 rounded-2xl bg-[#f6f7f9] px-4 py-3 text-left"
                        >
                          <OwnerBadge ownerId={e.ownerId} members={members} meId={me.id} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[15px]">{e.memo || e.category}</div>
                            <div className="text-[12px] text-[#999]">{e.category}</div>
                          </div>
                          <span className="text-[15px] font-semibold">-{formatWon(e.amount)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))}

        {tab === "fixed" && (
          <>
            <p className="mb-3 text-[13px] text-[#999]">매달 자동으로 나가는 돈이에요. 모든 달 가계부에 똑같이 반영돼요.</p>
            {fixed.length === 0 ? (
              <Empty text="월세, 통신비, 보험, 적금처럼 매달 나가는 돈을 등록해보세요." />
            ) : (
              <ul className="space-y-1.5">
                {fixed.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        setFixedDraft({ ...f, amount: String(f.amount), payDay: f.payDay ? String(f.payDay) : "" });
                      }}
                      className={`flex w-full items-center gap-3 rounded-2xl bg-[#f6f7f9] px-4 py-3 text-left ${f.active ? "" : "opacity-45"}`}
                    >
                      <OwnerBadge ownerId={f.ownerId} members={members} meId={me.id} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px]">{f.name}</div>
                        <div className="text-[12px] text-[#999]">
                          {f.category}
                          {f.payDay ? ` · 매달 ${f.payDay}일` : ""}
                          {f.active ? "" : " · 일시중지"}
                        </div>
                      </div>
                      <span className="text-[15px] font-semibold">{formatWon(f.amount)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {tab === "incomes" && (
          <>
            {incomes.length === 0 ? (
              <div className="space-y-3">
                <Empty text="이번 달 월급·수입을 등록해보세요." />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => api("POST", "/api/wedding/copy-incomes", { month }))}
                  className="w-full rounded-2xl border border-[#ffd59a] py-3 text-[15px] font-medium text-[#c27b17]"
                >
                  지난달 수입 그대로 가져오기
                </button>
                <ErrorText>{error}</ErrorText>
              </div>
            ) : (
              <div className="space-y-4">
                {members.map((m) => {
                  const list = incomes.filter((i) => i.memberId === m.id);
                  if (list.length === 0) return null;
                  return (
                    <div key={m.id}>
                      <div className="mb-2 flex items-center justify-between text-[14px]">
                        <span className="flex items-center gap-2 font-semibold">
                          <span className="h-3 w-3 rounded-full" style={{ background: m.color }} />
                          {m.id === me.id ? `나 (${m.name})` : m.name}
                        </span>
                        <span className="font-semibold text-[#3a8ee6]">{formatWon(list.reduce((s, i) => s + i.amount, 0))}</span>
                      </div>
                      <ul className="space-y-1.5">
                        {list.map((i) => (
                          <li key={i.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setError("");
                                setIncome({ ...i, amount: String(i.amount) });
                              }}
                              className="flex w-full items-center justify-between rounded-2xl bg-[#f6f7f9] px-4 py-3 text-left text-[15px]"
                            >
                              <span>{i.label}</span>
                              <span className="font-semibold">+{formatWon(i.amount)}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      <Fab label="추가" onClick={openAdd} />

      <Sheet open={!!expense} title={expense?.id ? "지출 수정하기" : "지출 기록하기"} onClose={() => setExpense(null)}>
        {expense && (
          <>
            <Label>금액</Label>
            <MoneyInput value={expense.amount} onChange={(v) => setExpense({ ...expense, amount: v })} />
            <Label>누가 썼나요?</Label>
            <OwnerChips value={expense.ownerId} onChange={(v) => setExpense({ ...expense, ownerId: v })} members={members} meId={me.id} />
            <Label>카테고리</Label>
            <SelectChips options={EXPENSE_CATEGORIES} value={expense.category} onChange={(v) => setExpense({ ...expense, category: v })} />
            <Label>날짜</Label>
            <input type="date" className={inputCls} value={expense.spentOn} onChange={(e) => e.target.value && setExpense({ ...expense, spentOn: e.target.value })} />
            <Label>내용</Label>
            <input className={inputCls} placeholder="예: 스튜디오 계약금" value={expense.memo} maxLength={300} onChange={(e) => setExpense({ ...expense, memo: e.target.value })} />
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !Number(expense.amount)} onClick={saveExpense}>
                {expense.id ? "수정할게요" : "기록할게요"}
              </PrimaryButton>
              {expense.id && (
                <DeleteButton busy={busy} onClick={async () => (await run(() => api("DELETE", `/api/wedding/expenses?id=${expense.id}`))) && setExpense(null)} />
              )}
            </div>
          </>
        )}
      </Sheet>

      <Sheet open={!!fixedDraft} title={fixedDraft?.id ? "고정비 수정하기" : "고정비 등록하기"} onClose={() => setFixedDraft(null)}>
        {fixedDraft && (
          <>
            <Label>항목</Label>
            <input className={inputCls} placeholder="예: 휴대폰 요금" value={fixedDraft.name} maxLength={60} onChange={(e) => setFixedDraft({ ...fixedDraft, name: e.target.value })} />
            <Label>매달 금액</Label>
            <MoneyInput value={fixedDraft.amount} onChange={(v) => setFixedDraft({ ...fixedDraft, amount: v })} />
            <Label>누구의 고정비인가요?</Label>
            <OwnerChips value={fixedDraft.ownerId} onChange={(v) => setFixedDraft({ ...fixedDraft, ownerId: v })} members={members} meId={me.id} />
            <Label>카테고리</Label>
            <SelectChips options={FIXED_CATEGORIES} value={fixedDraft.category} onChange={(v) => setFixedDraft({ ...fixedDraft, category: v })} />
            <Label>결제일 (선택)</Label>
            <input
              inputMode="numeric"
              className={inputCls}
              placeholder="예: 25"
              value={fixedDraft.payDay}
              onChange={(e) => setFixedDraft({ ...fixedDraft, payDay: e.target.value.replace(/[^\d]/g, "").slice(0, 2) })}
            />
            <div className="mt-3">
              <Row icon="✅" label="사용 중 (매달 반영)">
                <Toggle label="사용 중" checked={fixedDraft.active} onChange={(v) => setFixedDraft({ ...fixedDraft, active: v })} />
              </Row>
            </div>
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !fixedDraft.name.trim() || !fixedDraft.amount} onClick={saveFixed}>
                {fixedDraft.id ? "수정할게요" : "등록할게요"}
              </PrimaryButton>
              {fixedDraft.id && (
                <DeleteButton busy={busy} onClick={async () => (await run(() => api("DELETE", `/api/wedding/fixed?id=${fixedDraft.id}`))) && setFixedDraft(null)} />
              )}
            </div>
          </>
        )}
      </Sheet>

      <Sheet open={!!income} title={income?.id ? "수입 수정하기" : `${Number(month.slice(5))}월 수입 등록하기`} onClose={() => setIncome(null)}>
        {income && (
          <>
            <Label>누구의 수입인가요?</Label>
            <OwnerChips
              value={income.memberId}
              onChange={(v) => v !== null && setIncome({ ...income, memberId: v })}
              members={members}
              meId={me.id}
              allowUs={false}
            />
            <Label>종류</Label>
            <SelectChips options={["월급", "상여금", "부수입", "용돈", "기타"]} value={income.label} onChange={(v) => setIncome({ ...income, label: v })} />
            <Label>금액 (실수령액)</Label>
            <MoneyInput value={income.amount} onChange={(v) => setIncome({ ...income, amount: v })} />
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !income.amount} onClick={saveIncome}>
                {income.id ? "수정할게요" : "등록할게요"}
              </PrimaryButton>
              {income.id && (
                <DeleteButton busy={busy} onClick={async () => (await run(() => api("DELETE", `/api/wedding/incomes?id=${income.id}`))) && setIncome(null)} />
              )}
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}

function OwnerBadge({ ownerId, members, meId }: { ownerId: number | null; members: WeddingMember[]; meId: number }) {
  return (
    <span
      className="grid h-9 min-w-9 shrink-0 place-items-center rounded-full px-1.5 text-[12px] font-semibold text-white"
      style={{ background: ownerColor(ownerId, members) }}
    >
      {ownerLabel(ownerId, members, meId).slice(0, 3)}
    </span>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-2xl bg-[#f6f7f9] px-4 py-8 text-center text-[14px] leading-relaxed text-[#999]">{text}</p>;
}
